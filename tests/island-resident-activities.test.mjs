import test from "node:test";import assert from "node:assert/strict";
import {makeResidents,advanceResidents,residentViews,checkResidents,residentPosition} from "../js/island-residents.js";
import {residentSeatedPose,createPeople} from "../js/island-people-render.js";
import {residentActivityLabel} from "../js/island-station.js";
import {WORLD} from "../js/island-core.js";
import {islandResidents,onIsland,treeSpecs,pond} from "../js/island-world.js";
import * as THREE from "../vendor/three/three.module.js";
const plans=islandResidents.plans,weather={rain:0,snow:0,wind:.1,storm:0},ground=()=>({temp:20,rain:0,wind:.1,water:0,ice:0,snow:0}),trees=treeSpecs.map(([x,z])=>[x,z]);
const people=()=>makeResidents(plans,.34,"spring",0,{civilMotion:true,isWorkday:false,seed:43});
function advance(a,t,dt=2,extra={}){advanceResidents(a,plans,dt/WORLD.mechanicalSecondsPerActiveSecond,{phase:t/86400,day:0,season:"spring",civilMotion:true,isWorkday:false,calendar:{holiday:"Festival"},seed:43,weather,airTemperature:20,night:0,localEnv:ground,heightAt:()=>0,pondPos:[pond.x,pond.z],natureTargets:trees,duckPos:null,...extra});}
test("real resident outing has moving exercise, grounded rest, actual tree observation and truthful social states",()=>{
 const a=people();let exercise=0,seated=0,observed=0,wait=0,chat=0,maxExercise=0;let fixture;
 for(let t=7.5*3600;t<17*3600;t+=2){const before=a.map(r=>r.distance);advance(a,t);
  for(const r of residentViews(a,plans)){const delta=Math.abs(r.distance-before[r.id])*WORLD.lengthMeters;assert(delta<=3.02+1e-8);if(r.visible)assert(onIsland(r.p));assert(r.leisureOutings<=1);
   if(r.activity==="exercise"){assert(r.walking&&delta>0);exercise+=delta;maxExercise=Math.max(maxExercise,r.leisureStops[r.leisureStopIndex].seconds);assert.equal(residentActivityLabel(r),"Walking for exercise");}
   if(r.postureProgress>.99){assert(!r.walking);assert.equal(r.activity,"sit");seated++;}
   if(r.interactionKind==="observeNature"){assert(trees.some(q=>Math.hypot(q[0]-r.interactionTarget[0],q[1]-r.interactionTarget[1])<.08));assert(Math.hypot(r.p[0]-r.interactionTarget[0],r.p[1]-r.interactionTarget[1])<2.5);observed++;}
   if(r.activity==="wait"){assert.equal(r.interactionKind,null);assert.equal(residentActivityLabel(r),"Waiting outdoors");wait++;}
   if(r.activity==="socialize"&&r.interactionKind==="greet"){assert(r.interactionWith>=0);chat++;}
  }
  if(!fixture&&a.some(r=>r.activity==="exercise")&&a.some(r=>r.postureProgress>.99)&&a.some(r=>r.interactionKind==="observeNature"))fixture=structuredClone(a);
 }
 assert(exercise>100&&seated>100&&observed>10&&wait>0&&chat>0&&maxExercise<=480);assert(fixture&&checkResidents(fixture,plans));console.log({exerciseMeters:exercise,seatSeconds:seated*2,natureSeconds:observed*2,waitSeconds:wait*2,chatSeconds:chat*2,maxExerciseSeconds:maxExercise});
});
test("dry ground seating never appears on wet or icy ground; grounded leg geometry matches anatomical endpoints",()=>{
 for(let i=0;i<=10;i++){const pose=residentSeatedPose(i/10);for(const leg of pose.legs){const y=.435+pose.bodyY-.20*Math.cos(leg.hip)-.184*Math.cos(leg.hip+leg.knee),z=-.20*Math.sin(leg.hip)-.184*Math.sin(leg.hip+leg.knee);assert(Math.abs(y-leg.y)<1e-8);assert(Math.abs(z-leg.z)<1e-8);assert(Math.abs(leg.ankle+leg.hip+leg.knee)<1e-8);}}
 const a=people(),p=plans[0],r=a[0],d=p.roadStart+.1;r.distance=d;r.purpose="leisure";r.leisureKind="relax";r.leisureTarget=d;r.leisureStops=[{d,kind:"relax",seconds:1800}];r.leisureUntil=.8;
 advance(a,12*3600,2);assert.equal(r.postureProgress,1);assert.equal(r.activity,"sit");
 const wet=structuredClone(a);advance(wet,12*3600+2,2,{localEnv:()=>({...ground(),water:.4,ice:.3})});assert.equal(wet[0].postureProgress,0);assert.notEqual(wet[0].activity,"sit");
 const scene=new THREE.Scene(),render=createPeople(scene,islandResidents);render.update({residents:residentViews(a,plans),seconds:0,atmosphere:{}},()=>0,[],true);const m=render.models[0];assert(m.body.position.y<-.39);assert(m.root.position.y<.002);assert(m.legs.every(l=>l.knee.rotation.x>.8));
});
