import test from "node:test";import assert from "node:assert/strict";
import {makeResidents,advanceResidents,residentViews,residentPosition,checkResidents} from "../js/island-residents.js";
import {WORLD,VELOCITY_TO_MS} from "../js/island-core.js";
import {islandResidents,onIsland} from "../js/island-world.js";
const plans=islandResidents.plans,calm={rain:0,snow:0,wind:.1,storm:0},ground=()=>({temp:20,rain:0,wind:.1,ice:0,water:0});
const pondPos=residentPosition(plans[0],plans[0].roadStart+.15).p;
function step(people,seconds,siDt,{seed=43,day=0,holiday=null,isWorkday=false,weather=calm,localEnv=ground,season="spring"}={}){
 const phase=seconds/86400;advanceResidents(people,plans,siDt/WORLD.mechanicalSecondsPerActiveSecond,{phase,day,season,isWorkday,calendar:{holiday},weather,airTemperature:20,night:phase<.24||phase>.84?1:0,localEnv,duckPos:pondPos,pondPos,civilMotion:true,seed});
}
test("fresh Saturday at 08:09 produces visible real motion in fair weather without fake people",()=>{
 const people=makeResidents(plans,8.15/24,"spring",0,{isWorkday:false,civilMotion:true});
 for(let t=8.15*3600;t<8.15*3600+60;t+=.5){
  const old=people.map(r=>r.distance);step(people,t,.5);
  for(const r of residentViews(people,plans)){assert(Math.abs(r.distance-old[r.id])*WORLD.lengthMeters/.5<=1.51);if(r.visible)assert(onIsland(r.p));assert.equal(r.trips,0);}
 }
 assert(people.some(r=>r.leisureOutings===1));assert(residentViews(people,plans).some(r=>r.visible));assert(checkResidents(people,plans));
});
test("holiday has multiple distinct deterministic daily opportunities and authentic long dwell",()=>{
 const people=makeResidents(plans,7/24,"spring",0,{isWorkday:false,civilMotion:true});
 const kinds=new Set();let occupiedSeconds=0,observed=0;
 for(const [a,b] of [[7,11.8],[13,17.1],[17.2,20.0]])for(let t=a*3600;t<b*3600;t+=2){
  const old=people.map(r=>r.distance);step(people,t,2,{holiday:"Founding Day"});
  for(const r of residentViews(people,plans)){assert(r.distance<plans[r.id].length-.001);assert(r.trips===0&&r.returns===0);assert(Math.abs(r.distance-old[r.id])*WORLD.lengthMeters/2<=1.51);if(r.visible){assert(onIsland(r.p));occupiedSeconds+=2;kinds.add(r.leisureKind);}if(r.mode==="observing")observed+=2;}
 }
 assert(people.filter(r=>r.leisureOutings>=2).length>=8);assert(people.some(r=>r.leisureOutings===3));assert(kinds.size>=4);assert(occupiedSeconds>8000);assert(observed>0);assert(checkResidents(people,plans));
 const saved=JSON.parse(JSON.stringify(people));for(let t=7*3600;t<7*3600+1200;t+=5){step(people,t,5,{day:1});step(saved,t,5,{day:1});assert.deepEqual(saved,people);}
});
test("outings react to weather instead of forcing appearance",()=>{
 const a=makeResidents(plans,8.15/24,"spring",0,{isWorkday:false,civilMotion:true}),b=structuredClone(a),storm={...calm,rain:.96,wind:.94,storm:.96};
 for(let t=8.15*3600;t<8.15*3600+600;t+=1){step(a,t,1);step(b,t,1,{weather:storm,localEnv:()=>({...ground(),rain:.96,wind:.94})});}
 assert(a.some(r=>r.leisureOutings>0));assert(b.every(r=>r.distance===0&&r.leisureOutings===0));
});
test("exhausted residents recover at home and rejoin later weekends; different island seeds vary plans",()=>{
 const a=makeResidents(plans,0,"spring",0,{isWorkday:false,civilMotion:true}),b=structuredClone(a);
 for(const r of a){r.needs.health=.57;r.needs.thirst=.98;r.needs.sleepPressure=.97;r.needs.fatigue=.98;}
 for(let day=0;day<3;day++)for(let t=0;t<86400;t+=8)step(a,t,8,{day});
 assert(a.filter(r=>r.needs.health>.60&&r.needs.thirst<.75&&r.leisureOutings>=1).length>=16);
 assert(a.some(r=>r.leisureOutings>=3));
 const c=structuredClone(b);
 for(let t=7.4*3600;t<9.7*3600;t+=5){step(b,t,5,{seed:43});step(c,t,5,{seed:44});}
 assert.notDeepEqual(b.map(r=>[r.leisureTarget,r.leisureKind,r.leisureStaySeconds]),c.map(r=>[r.leisureTarget,r.leisureKind,r.leisureStaySeconds]));
});
