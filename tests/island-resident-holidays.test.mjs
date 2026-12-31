import test from "node:test";import assert from "node:assert/strict";
import {makeResidents,advanceResidents,advanceResidentsCivil,residentViews,residentPosition,checkResidents} from "../js/island-residents.js";
import {WORLD,VELOCITY_TO_MS,CALENDAR_RATE} from "../js/island-core.js";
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
test("holiday has at most one optional random daily outing, longer varied stays, and genuine changes of destination",()=>{
 const people=makeResidents(plans,7/24,"spring",0,{isWorkday:false,civilMotion:true});
 const kinds=new Set(),outdoor=Array(20).fill(0),departures=Array(20).fill(0),maxStop=Array(20).fill(0);let observed=0;
 for(let t=7*3600;t<20.5*3600;t+=4){
  const old=people.map(r=>r.distance);step(people,t,4,{holiday:"Founding Day"});
  for(const r of residentViews(people,plans)){assert(r.distance<plans[r.id].length-.001);assert(r.trips===0&&r.returns===0);assert(r.leisureOutings<=1);assert(Math.abs(r.distance-old[r.id])*WORLD.lengthMeters/4<=1.51);if(old[r.id]<=1e-6&&r.distance>1e-6)departures[r.id]++;if(r.visible){assert(onIsland(r.p));outdoor[r.id]+=4;kinds.add(r.leisureKind);maxStop[r.id]=Math.max(maxStop[r.id],r.leisureStopIndex);}if(r.mode==="observing")observed+=4;}
 }
 const active=outdoor.filter(n=>n>0);
 assert(active.length>=10&&active.length<20);assert(departures.every(n=>n<=1));
 assert(active.filter(n=>n>=3600).length>=8);assert(Math.max(...active)-Math.min(...active)>1800);assert(maxStop.filter(n=>n>=1).length>=8);assert(kinds.size>=4);assert(observed>0);assert(people.every(r=>r.distance===0));assert(checkResidents(people,plans));
 const saved=JSON.parse(JSON.stringify(people));for(let t=7*3600;t<7*3600+1200;t+=5){step(people,t,5,{day:1});step(saved,t,5,{day:1});assert.deepEqual(saved,people);}
 console.log("holiday outdoor minutes",outdoor.map(n=>Math.round(n/60)),"actual stop indices",maxStop);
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
 assert(a.filter(r=>r.needs.health>.60&&r.needs.thirst<.75&&r.leisureOutings>=1).length>=14);
 assert(a.some(r=>r.leisureOutings>=3));
 const c=structuredClone(b);
 for(let t=7.4*3600;t<9.7*3600;t+=5){step(b,t,5,{seed:43});step(c,t,5,{seed:44});}
 assert.notDeepEqual(b.map(r=>[r.leisureTarget,r.leisureKind,r.leisureStaySeconds]),c.map(r=>[r.leisureTarget,r.leisureKind,r.leisureStaySeconds]));
});


test("1x, 8x, 60x, 1800x and 3600x clocks preserve the same optional departures and SI movement bounds",()=>{
 const results=[];
 for(const rate of [1,8,60,1800,3600]){
  const people=makeResidents(plans,.34,"spring",0,{isWorkday:false,civilMotion:true,seed:43});
  let t=0;while(t<60-1e-8){const dt=Math.min(60-t,rate/30),old=people.map(r=>r.distance);advanceResidentsCivil(people,plans,t/CALENDAR_RATE,(t+dt)/CALENDAR_RATE,0,{seed:43,weather:calm,airTemperature:20,night:0,localEnv:ground,pondPos,duckPos:pondPos});for(const r of people)assert(Math.abs(r.distance-old[r.id])*WORLD.lengthMeters<=1.51*dt+1e-8);t+=dt;}
  assert(people.every(r=>r.trips===0&&r.leisureOutings<=1));results.push(people.map(r=>r.leisureOutings));
 }
 for(const result of results)assert.deepEqual(result,results[0]);assert(results[0].some(x=>x===1)&&results[0].some(x=>x===0));
});
test("civil work departure timing varies by seed, all healthy residents still work",()=>{
 const departures=[];
 for(const seed of [43,44]){
  const people=makeResidents(plans,0,"spring",2,{isWorkday:true,civilMotion:true,seed}),times=Array(20).fill(-1);
  for(let t=6*3600;t<22*3600;t+=8){const old=people.map(r=>r.distance);step(people,t,8,{seed,day:2,isWorkday:true});for(const r of people)if(times[r.id]<0&&old[r.id]===0&&r.purpose==="work")times[r.id]=t;}
  assert(times.every(x=>x>=0));assert(people.every(r=>r.trips===1&&r.returns===1));departures.push(times);
 }
 assert.notDeepEqual(...departures);for(let i=0;i<20;i++)assert(Math.abs(departures[0][i]-departures[1][i])<=1210);
});

test("an older inbound leisure resident without itinerary metadata continues home",()=>{
 const people=makeResidents(plans,.5,"spring",0,{isWorkday:false,civilMotion:true}),r=people[0];
 r.distance=plans[0].length*.5;r.direction=-1;r.purpose="leisure";r.mode="returning";r.lastLeisureDay=0;r.leisureTarget=plans[0].length*.75;
 for(const k of ["leisureReturning","leisureStops","leisureStopIndex","leisureUntil"])delete r[k];
 const before=r.distance;assert(checkResidents(people,plans));step(people,12*3600,1);
 assert(r.leisureReturning&&r.direction===-1&&r.distance<before&&r.mode==="returning");
});
