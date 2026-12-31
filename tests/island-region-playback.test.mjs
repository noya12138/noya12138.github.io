import test from "node:test";
import assert from "node:assert/strict";
import {createMotionPlayback,pathPose} from "../js/island-region-playback.js";
const actor=(x,trail=[[x,0,0]],motionSeconds=0,distanceMeters=x)=>({id:"a",kind:"resident",x,y:0,z:0,trail,motionSeconds,distanceMeters,yaw:0,alive:true});
const frame=(time,a)=>({time,agents:[a],items:[],bendX:[0],bendZ:[0]});
const snap=(time,revision,frames)=>({time,revision,agents:frames.at(-1).agents,items:[],bendX:[0],bendZ:[0],motionFrames:frames,performance:{totalMs:1000}});
test("confirmed playback stays chronological, duplicate snapshots cannot restart movement",()=>{
 let wall=0;const p=createMotionPlayback({now:()=>wall});const f0=frame(0,actor(0)),f1=frame(5,actor(5,[[0,0,0],[5,0,0]],5)),f2=frame(10,actor(10,[[5,0,0],[10,0,0]],5));
 p.ingest(snap(0,0,[f0]));wall=1000;p.ingest(snap(10,1,[f0,f1,f2]));wall=1250;const a=p.sample();assert(a.time>0&&a.time<10);
 p.ingest(snap(10,1,[f0,f1,f2]));wall=1500;assert(p.sample().time>a.time);
 wall=2250;const end=p.sample();assert.equal(end.time,10);assert.equal(end.playing,false);wall=5000;assert.equal(p.sample().time,10);
 const f3=frame(20,actor(20,[[10,0,0],[20,0,0]],10));p.ingest(snap(20,2,[f2,f3]));wall=5500;assert(p.sample().time>=10);assert(p.sample().time<=20);p.setPaused(true);assert.equal(p.sample().time,20);assert.equal(p.sample().playing,false);
});
test("walk follows actual nonstraight trajectory and correctly rests after physical journey",()=>{
 const a=actor(0),b={...actor(3,[[0,0,0],[0,0,4],[3,0,4]],7,7),z:4};const m=pathPose(a,b,.2,10);assert.equal(m.x,0);assert.equal(m.z,2);assert(m.walking);
 const end=pathPose(a,b,.95,10);assert.equal(end.x,3);assert.equal(end.z,4);assert(!end.walking);assert.equal(end.distance,7);
 assert.equal(pathPose(b,b,1,0).distance,7);
});
