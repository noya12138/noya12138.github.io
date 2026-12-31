import test from "node:test";import assert from "node:assert/strict";
import {makeResidents,advanceResidents,residentViews,residentPosition,checkResidents} from "../js/island-residents.js";
import {WORLD,VELOCITY_TO_MS} from "../js/island-core.js";
import {islandResidents,onIsland} from "../js/island-world.js";
const plans=islandResidents.plans,calm={rain:0,snow:0,wind:.1,storm:0},ground=()=>({temp:20,rain:0,wind:.1,ice:0,water:0});
function step(people,tick,{workday=false,weather=calm,localEnv=ground,pondPos=null,duckPos=null}={}){
 const phase=(tick/900)%1,day=Math.floor(tick/900);
 advanceResidents(people,plans,1/30,{phase,day,season:"spring",isWorkday:workday,weather,airTemperature:20,night:phase<.20||phase>.80?1:0,localEnv,pondPos,duckPos});
}
test("weekend and holiday local outings never count as commuting and preserve natural walking",()=>{
 const people=makeResidents(plans,.5,"spring",0,{isWorkday:false});assert(people.every(r=>r.distance===0));let observed=0,greet=0,rest=0,moving=0;
 for(let tick=0;tick<900*2;tick++){
  const before=people.map(r=>r.distance);step(people,tick);
  for(const r of residentViews(people,plans)){assert(r.distance<plans[r.id].length-.001);assert(r.trips===0&&r.returns===0);if(r.visible)assert(onIsland(r.p));assert(Math.abs(r.distance-before[r.id])*30*VELOCITY_TO_MS<=1.51);if(r.mode==="socializing"){greet++;const partner=people[r.interactionWith];if(partner){const p=residentPosition(plans[partner.id],partner.distance).p;assert(Math.hypot(p[0]-r.p[0],p[1]-r.p[1])<.4);}}if(r.mode==="resting")rest++;if(r.activity==="stroll")moving++;if(r.activity==="observe")observed++;}
 }
 assert(moving>0&&rest>0&&greet>0);assert(people.some(r=>r.leisureOutings>=1));assert(checkResidents(people,plans));
});
test("accepted commute finishes on non-workday; no new holiday trip",()=>{
 const people=makeResidents(plans,0);
 for(let tick=0;tick<900*2;tick++)step(people,tick,{workday:tick<900});
 assert(people.some(r=>r.trips>0&&r.returns>0));assert(people.every(r=>r.journeyDay<=0&&r.trips<=1&&r.returns<=r.trips));
});
test("leisure state persists exactly, including real duck/pond observation and storm return",()=>{
 const people=makeResidents(plans,0),plan=plans[0],target=residentPosition(plan,plan.roadStart+.15).p;
 for(let tick=0;tick<420;tick++)step(people,tick,{pondPos:target,duckPos:target});
 const restored=JSON.parse(JSON.stringify(people));assert(checkResidents(restored,plans));let observed=false;
 for(let tick=420;tick<800;tick++){const opts={pondPos:target,duckPos:target};step(people,tick,opts);step(restored,tick,opts);assert.deepEqual(people,restored);observed||=people.some(r=>r.duckObservations+r.pondObservations>0);}
 assert(observed);
 const severe={rain:.98,snow:0,wind:.95,storm:.98},f=()=>({...ground(),rain:.98,wind:.95});
 for(let tick=800;tick<1600;tick++)step(people,tick,{weather:severe,localEnv:f});
 assert(people.every(r=>r.distance===0&&r.trips===0&&r.interactionKind===null));
});
