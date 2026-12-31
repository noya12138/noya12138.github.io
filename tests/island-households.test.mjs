import test from "node:test";import assert from "node:assert/strict";
import {residentHouseholds,makeResidents,advanceResidents,residentViews,checkResidents} from "../js/island-residents.js";
import {WORLD} from "../js/island-core.js";
import {islandResidents,onIsland} from "../js/island-world.js";
const plans=islandResidents.plans,calm={rain:0,snow:0,wind:.1,storm:0},ground=()=>({temp:20,rain:0,wind:.1,ice:0,water:0});
const {assignments,households}=residentHouseholds(plans);
function step(people,t,dt,seed=43,{workday=false,weather=calm}={}){const phase=t/86400;advanceResidents(people,plans,dt/WORLD.mechanicalSecondsPerActiveSecond,{day:0,phase,season:"spring",civilMotion:true,isWorkday:workday,weather,localEnv:ground,airTemperature:20,night:phase<.24||phase>.84?1:0,seed});}
test("twenty adults form stable households sharing real doors, reciprocal relations and distinct solo units",()=>{
 assert.equal(households.length,10);assert.equal(households.flatMap(h=>h.members).length,20);assert.equal(new Set(households.flatMap(h=>h.members)).size,20);assert(households.some(h=>h.kind==="single")&&households.some(h=>h.kind==="extended"));
 for(const h of households){const first=plans[h.members[0]];for(const id of h.members){const p=plans[id],a=assignments[id];assert.equal(first.building,p.building);assert.equal(first.door,p.door);assert.equal(a.householdId,h.id);for(const q of a.householdRelations){assert.equal(assignments[q.id].householdRelations.find(x=>x.id===id).relation,q.relation);}}}
 const people=makeResidents(plans,.34,"spring",0,{civilMotion:true,isWorkday:false});assert(checkResidents(people,plans));assert.deepEqual(people.map(r=>r.householdId),assignments.map(r=>r.householdId));
});
test("family meal, rest and stress effects require actual home co-presence; old checkpoints initialize safely",()=>{
 const people=makeResidents(plans,7/24,"spring",0,{civilMotion:true,isWorkday:false}),family=households.find(h=>h.kind==="extended"),solo=households.find(h=>h.kind==="single").members[0];
 for(const r of people)r.needs.stress=.71;
 const old=JSON.parse(JSON.stringify(people));for(const r of old)for(const k of Object.keys(r).filter(k=>k.startsWith("household")||k.startsWith("shared")||k.startsWith("family")||k==="lastSharedOutingDay"))delete r[k];
 assert(checkResidents(old,plans));assert.deepEqual(residentViews(old,plans).map(r=>r.householdId),people.map(r=>r.householdId));step(people,7*3600,300);step(old,7*3600,300);assert.deepEqual(people,old);
 for(const i of family.members){assert(people[i].householdMeal);assert.equal(people[i].sharedMealSeconds,300);assert(people[i].needs.stress<people[solo].needs.stress);}
 assert.equal(people[solo].sharedMealSeconds,0);assert(!people[solo].householdMeal);step(people,10*3600,60,43,{weather:{...calm,storm:.95}});for(const i of family.members){assert(people[i].householdRest);assert(Math.abs(people[i].sharedRestSeconds-60)<1e-8);assert(!people[i].householdMeal);}assert.equal(people[solo].sharedRestSeconds,0);
 const resident=people[family.members[0]];for(const i of family.members.slice(1)){people[i].distance=plans[i].length;people[i].mode="away";people[i].purpose="work";people[i].awaySince=.4;}
 step(people,12*3600,60);assert.equal(resident.sharedMealSeconds,300);assert(!resident.householdMeal);
});
test("optional family outing co-presence is real, individualized, single-per-day and persists",()=>{
 const people=makeResidents(plans,7/24,"spring",0,{civilMotion:true,isWorkday:false});let sameFamily=0;
 for(let t=7*3600;t<20*3600;t+=4){step(people,t,4);for(const r of residentViews(people,plans)){assert(r.leisureOutings<=1&&r.trips===0);if(r.visible)assert(onIsland(r.p));if(r.familyOutings>0)sameFamily++;}}
 assert(sameFamily>0);assert(people.some(r=>r.sharedOutdoorSeconds>=60&&r.familyOutings===1));assert(people.some(r=>!r.familyOuting&&r.leisureOutings===0));assert(people.some(r=>r.leisureOutings===1&&r.familyOutings===0));
 for(const r of people.filter(r=>r.householdSize===1))assert(r.sharedOutdoorSeconds===0&&r.familyOutings===0);
 const restored=JSON.parse(JSON.stringify(people));for(let t=20*3600;t<20*3600+120;t+=2){step(people,t,2);step(restored,t,2);}assert.deepEqual(people,restored);assert(checkResidents(people,plans));
 console.log("family outings",people.map(r=>[r.householdId,r.leisureOutings,r.familyOutings,Math.round(r.sharedOutdoorSeconds/60)]));
});
