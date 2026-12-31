import {WORLD} from "./island-core.js?v=layout-34";
const C=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const days=dt=>Math.max(0,dt)/WORLD.activeSecondsPerDay;
const accrue=(v,bad,d)=>bad?v+d:Math.max(0,v-2*d);
// Sustained critical-condition rules, not measured species mortality curves.
// Recovery is possible before irreversible death; no revival or health reset.
export function initDuckLifecycle(){return {phase:"alive",daysAlive:0,dryDays:0,starveDays:0,thermalDays:0,deathAt:-1,cause:"",initialC:0,returnedC:0,returnedN:0,returnedWater:0,returnedP:0};}
export function validDuckLifecycle(v){return !!v&&["alive","carcass","decomposed"].includes(v.phase)&&typeof v.cause==="string"&&Number.isFinite(v.deathAt)&&["daysAlive","dryDays","starveDays","thermalDays","initialC","returnedC","returnedN","returnedWater","returnedP"].every(k=>Number.isFinite(v[k])&&v[k]>=0)&&(v.phase==="alive"?v.deathAt===-1:v.deathAt>=0)&&v.returnedC<=v.initialC+1e-10;}
export function updateDuckLifecycle(v,dt,{health,hydration,adequacy,body,reserve,coreTemp},at,stockC){
 if(v.phase!=="alive")return false;
 const d=days(dt);v.daysAlive+=d;
 v.dryDays=accrue(v.dryDays,hydration<.05&&health<.15,d);
 v.starveDays=accrue(v.starveDays,adequacy<.30&&body<=.151&&reserve<.002&&health<.20,d);
 v.thermalDays=accrue(v.thermalDays,(coreTemp<35.7||coreTemp>43.5)&&health<.20,d);
 const cause=v.thermalDays>=.5?"thermal stress":v.dryDays>=2?"dehydration":v.starveDays>=5?"energy depletion":"";
 if(!cause)return false;
 v.phase="carcass";v.deathAt=at;v.cause=cause;v.initialC=stockC;return true;
}
export function decayFraction(dt,temp,moisture,rate=.10){
 const fit=C(2**((temp-20)/10),.02,3)*C(.15+.85*moisture,0,1);
 return -Math.expm1(-days(dt)*rate*fit);
}
export function initTreeLifecycle(initialC){return {phase:"alive",daysAlive:0,exhaustedDays:0,hypoxicDays:0,deathAt:-1,initialC,returnedC:0,returnedN:0};}
export function validTreeLifecycle(v){return !!v&&["alive","standingDead"].includes(v.phase)&&Number.isFinite(v.deathAt)&&["daysAlive","exhaustedDays","initialC","returnedC","returnedN"].every(k=>Number.isFinite(v[k])&&v[k]>=0)&&(v.phase==="alive"?v.deathAt===-1:v.deathAt>=0)&&(v.hypoxicDays===undefined||Number.isFinite(v.hypoxicDays)&&v.hypoxicDays>=0)&&(v.snagLoad===undefined||Number.isFinite(v.snagLoad)&&v.snagLoad>=0)&&(v.snagBroken!==true||v.phase==="standingDead"&&Number.isFinite(v.breakAt)&&Number.isFinite(v.breakAngle));}
export function updateTreeLifecycle(v,dt,b,at,{hypoxic=false,toleranceDays=10}={}){
 if(v.phase!=="alive")return false;
 const d=days(dt);v.daysAlive+=d;
 // Do not equate winter leaflessness with death. Root and reserve depletion
 // must persist, while a still-viable dormant tree can recover.
 v.exhaustedDays=accrue(v.exhaustedDays,b.root<v.initialC*.04&&b.reserve<v.initialC*.005,d);
 v.hypoxicDays=accrue(v.hypoxicDays??0,hypoxic,d);
 if(v.exhaustedDays<7&&v.hypoxicDays<toleranceDays)return false;
 v.phase="standingDead";v.deathAt=at;return true;
}
