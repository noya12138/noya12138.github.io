import {initResidentNeeds,validNeeds,stepResidentNeeds} from "./island-behavior.js?v=0.1.11.1";
import {islandCalendar} from "./island-calendar.js?v=0.1.11.1";
import {WORLD,VELOCITY_TO_MS,CALENDAR_RATE} from "./island-core.js?v=0.1.11.1";
// Residents advance along actual paths. The civil integrator maps both time
// modes to the same SI duration; fast playback is a time lapse, not running.
// The low-level integrator also supports the original local-motion callers.
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=C(x);return x*x*(3-2*x);};
const len=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
export const EXIT_Z=-.43,EXIT_LENGTH=.66,EXIT_INSET=.58;
// Comfortable SI walking pace; geometrical stride is a fixed fraction of
// adult stature so footfalls and pose use the same travelled distance.
export const RESIDENT_WALK_MS=1.42,RESIDENT_STEP_HEIGHT=.36;
export const residentStepLength=p=>p.height*RESIDENT_STEP_HEIGHT;
const nominalPace=p=>RESIDENT_WALK_MS*Math.sqrt(p.height*WORLD.lengthMeters/1.72);
export function residentPaceMS(plan,conditions={}){
 const {rain=0,snow=0,ice=0,water=0,wind=0,warmth=.5,fatigue=0,slipRisk=0,health=1,slope=0}=conditions;
 return nominalPace(plan)*(1-.24*C(rain)-.38*C(snow)-.22*C(ice)-.14*C(water)-.10*C(wind))*(.82+.18*C(warmth*1.6))*(1-.11*C(fatigue)-.10*C(slipRisk)-.16*(1-C(health)))*(1-.22*C(slope));
}
// Minimum observable off-island dwell (30 calendar minutes), never an extra
// movement. The actual work schedule may be missed due to weather or the
// unavoidable difference between the independent clock domains.
const MIN_AWAY_DAYS=1/48;
const residentSpeeds=new WeakMap(); // last accepted displacement / dt, view-only

export function legacyResidentLayout({outline,letters,bw,gap,startX,buildingZones}){
 const xs=[];
 for(let i=0;i<outline.length;i++){const a=outline[i],b=outline[(i+1)%outline.length];if((a[1]<=EXIT_Z&&b[1]>EXIT_Z)||(b[1]<=EXIT_Z&&a[1]>EXIT_Z))xs.push(a[0]+(b[0]-a[0])*(EXIT_Z-a[1])/(b[1]-a[1]));}
 const exits=[{x:Math.min(...xs),dir:-1,z:EXIT_Z},{x:Math.max(...xs),dir:1,z:EXIT_Z}];
 const plans=[];for(let i=0;i<letters.length;i++){
  const b=buildingZones[i],z=(b.z1+b.z2)/2,grid=letters[i],row=grid.at(-1);
  for(let c=0;c<5;c++)if(row[c]==="1"&&(c+i)%4===0){
   const id=plans.length,x=startX+i*(5*bw+gap)+(c+.5)*bw,exit=exits[x<0?0:1],dir=exit.dir,lane=EXIT_Z+[-.13,.09,.20,-.09,.04][id%5],edge=exit.x;
   const pts=[[x,z+.55],[x,z+.80],[x+dir*.22,lane],[edge-dir*.82,lane],[edge-dir*.48,EXIT_Z+(id%2?.08:-.08)],[edge+dir*EXIT_LENGTH,EXIT_Z+(id%2?.08:-.08)]],dist=[0];for(let k=1;k<pts.length;k++)dist.push(dist[k-1]+len(pts[k-1],pts[k]));
   plans.push({id,building:i,door:c,home:[x,z+.55],exit:dir,pts,dist,length:dist.at(-1),height:[.345,.325,.365,.335,.352][id%5],offset:[0,.030,.016,.043,.023][id%5]});
  }
 }
 return {plans,exits};
}
export function residentPosition(plan,distance){
 const d=C(distance,0,plan.length);let k=1;while(k<plan.dist.length-1&&plan.dist[k]<d)k++;
 const a=plan.pts[k-1],b=plan.pts[k],f=C((d-plan.dist[k-1])/Math.max(.001,plan.dist[k]-plan.dist[k-1]));
 return {p:[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f],yaw:Math.atan2(b[0]-a[0],b[1]-a[1])};
}
function schedule(plan,season,day,civil=false,seed=0){
 const winter=season==="winter",summer=season==="summer",variation=.009*Math.sin(day*1.7+plan.id*2.1);
 if(civil){const depart=(winter?.325:summer?.302:.315)+plan.offset+(dayNoise(seed,plan.id,day,9,1)*2-1)/144;return {depart,returnAt:depart+9/24};}
 return {depart:(winter?.285:summer?.247:.260)+plan.offset+variation,returnAt:(winter?.675:summer?.735:.706)+plan.offset*.65+variation};
}
// Real shared entrances can serve multiple adult households. Household
// membership is deterministic and never combines different doorways.
const householdCache=new WeakMap();
export function residentHouseholds(plans){
 let cached=householdCache.get(plans);if(cached)return cached;
 const doors=new Map(),assignments=[],households=[];
 for(const p of plans){const key=p.building+":"+p.door;if(!doors.has(key))doors.set(key,[]);doors.get(key).push(p.id);}
 for(const [door,ids] of doors){const groups=[];
  if(ids.length===4){if(households.length%3===0)groups.push({ids:ids.slice(0,3),kind:"extended"},{ids:ids.slice(3),kind:"single"});else groups.push({ids:ids.slice(0,2),kind:"couple"},{ids:ids.slice(2),kind:"siblings"});}
  else for(let i=0;i<ids.length;i+=2){const members=ids.slice(i,i+2);groups.push({ids:members,kind:members.length===1?"single":"couple"});}
  for(const g of groups){const householdId=g.ids[0],householdSize=g.ids.length;households.push({id:householdId,door,kind:g.kind,members:g.ids.slice()});
   for(let k=0;k<g.ids.length;k++){const id=g.ids[k],householdRole=g.kind==="single"?"solo":g.kind==="siblings"?"sibling":k<2?"partner":"sibling";
    const householdRelations=g.ids.filter(x=>x!==id).map(x=>{const j=g.ids.indexOf(x);return {id:x,relation:g.kind==="siblings"||g.kind==="extended"&&(j===2&&k===0||j===0&&k===2)?"sibling":j<2&&k<2?"partner":"relative"};});
    assignments[id]={householdId,householdSize,householdRole,householdKind:g.kind,householdMembers:g.ids.slice(),householdRelations};
   }
  }
 }
 cached={assignments,households};householdCache.set(plans,cached);return cached;
}
function familyDefaults(h){return {...h,householdMembers:h.householdMembers.slice(),householdRelations:h.householdRelations.map(q=>({...q})),householdMeal:false,householdRest:false,sharedMealSeconds:0,sharedRestSeconds:0,sharedOutdoorSeconds:0,familyOuting:false,familyOutings:0,lastSharedOutingDay:-1};}
function initializeFamily(r,h){if(r.householdId!==undefined&&r.sharedMealSeconds!==undefined)return;const d=familyDefaults(h);for(const k of Object.keys(d))if(r[k]===undefined)r[k]=d[k];}
function validFamily(r,h){return ["householdId","householdSize","householdRole","householdKind"].every(k=>r[k]===undefined||r[k]===h[k])&&(r.householdMembers===undefined||Array.isArray(r.householdMembers)&&r.householdMembers.length===h.householdMembers.length&&r.householdMembers.every((id,i)=>id===h.householdMembers[i]))&&(r.householdRelations===undefined||Array.isArray(r.householdRelations)&&r.householdRelations.length===h.householdRelations.length&&r.householdRelations.every((q,i)=>q?.id===h.householdRelations[i].id&&q.relation===h.householdRelations[i].relation))&&["householdMeal","householdRest","familyOuting"].every(k=>r[k]===undefined||typeof r[k]==="boolean")&&["sharedMealSeconds","sharedRestSeconds","sharedOutdoorSeconds"].every(k=>r[k]===undefined||Number.isFinite(r[k])&&r[k]>=0)&&(r.familyOutings===undefined||Number.isSafeInteger(r.familyOutings)&&r.familyOutings>=0)&&(r.lastSharedOutingDay===undefined||Number.isSafeInteger(r.lastSharedOutingDay));}
export function makeResidents(plans,phase=.34,season="spring",day=0,{isWorkday=true,civilMotion=false,seed=0}={}){
 const {assignments}=residentHouseholds(plans);return plans.map(p=>{const s=schedule(p,season,day,civilMotion,seed),away=isWorkday&&phase>s.depart+.17&&phase<s.returnAt,home=!away;
  return {id:p.id,distance:away?p.length:0,direction:1,yaw:residentPosition(p,0).yaw,mode:home?"home":"away",walking:false,gait:0,stepPhase:0,journeyDay:away?day:day-1,lastWorkDay:away?day:day-1,awaySince:away?day+phase-MIN_AWAY_DAYS:-1,wet:0,warmth:.5,coat:false,umbrella:false,hat:false,scarf:false,shortSleeves:false,lantern:false,steps:0,trips:0,returns:0,needs:initResidentNeeds(),...residentLifeDefaults(away?"work":"none"),...familyDefaults(assignments[p.id])};});
}
const LIFE_MODES=["home","outbound","away","inbound","sheltering","yielding","leisure","returning","observing","socializing","resting"];
const ACTIVITIES=["home","sleep","meal","rest","shelter","commute","work","stroll","return","observe","socialize","relax","exercise","sit","rise","wait"];
const INTERACTIONS=["greet","observeDuck","observePond","observeNature"];
function residentLifeDefaults(purpose="none"){return {purpose,activity:purpose==="work"?"work":"home",lastLeisureDay:-1,leisureTarget:0,leisureDwell:0,leisureKind:"relax",interactionWith:-1,interactionKind:null,interactionProgress:0,interactionLeft:0,interactionDuration:0,interactionCooldown:0,greetings:0,duckObservations:0,pondObservations:0,leisureOutings:0,lastLeisureSlot:-1,leisureStaySeconds:0,greetedMask:0,duckSeen:false,leisureStops:[],leisureStopIndex:0,leisureReturning:false,leisureUntil:-1,postureProgress:0,exerciseStarted:false,exerciseTarget:0,interactionTarget:null,natureObservations:0};}
const LIFE_FIELD_KEYS=Object.keys(residentLifeDefaults());
function initializeLife(r){if(LIFE_FIELD_KEYS.every(k=>r[k]!==undefined))return;const d=residentLifeDefaults(r.distance>1e-6?"work":"none");d.leisureReturning=r.purpose==="leisure"&&r.direction===-1;for(const k of LIFE_FIELD_KEYS)if(r[k]===undefined)r[k]=d[k];}
function validLife(r,p){return (r.purpose===undefined||["none","work","leisure"].includes(r.purpose))&&(r.activity===undefined||ACTIVITIES.includes(r.activity))&&(r.leisureKind===undefined||["relax","pond","walk","nature","social"].includes(r.leisureKind))&&(r.interactionKind===undefined||r.interactionKind===null||INTERACTIONS.includes(r.interactionKind))&&["leisureTarget","leisureDwell","interactionProgress","interactionLeft","interactionDuration","interactionCooldown"].every(k=>r[k]===undefined||Number.isFinite(r[k])&&r[k]>=0)&&(r.interactionProgress===undefined||r.interactionProgress<=1)&&(r.leisureTarget===undefined||r.leisureTarget<=p.length)&&["greetings","duckObservations","pondObservations","leisureOutings"].every(k=>r[k]===undefined||Number.isSafeInteger(r[k])&&r[k]>=0)&&(r.leisureStaySeconds===undefined||Number.isFinite(r.leisureStaySeconds)&&r.leisureStaySeconds>=0&&r.leisureStaySeconds<=18000)&&(r.greetedMask===undefined||Number.isSafeInteger(r.greetedMask)&&r.greetedMask>=0&&r.greetedMask<0x40000000)&&(r.duckSeen===undefined||typeof r.duckSeen==="boolean")&&(r.leisureReturning===undefined||typeof r.leisureReturning==="boolean")&&(r.leisureUntil===undefined||Number.isFinite(r.leisureUntil))&&(r.leisureStopIndex===undefined||Number.isSafeInteger(r.leisureStopIndex)&&r.leisureStopIndex>=0&&r.leisureStopIndex<=6)&&(r.leisureStops===undefined||Array.isArray(r.leisureStops)&&r.leisureStops.length<=6&&r.leisureStops.every(q=>q&&Number.isFinite(q.d)&&q.d>.001&&q.d<p.length&&Number.isFinite(q.seconds)&&q.seconds>0&&q.seconds<=5400&&(q.target===undefined||q.target===null||Array.isArray(q.target)&&q.target.length===2&&q.target.every(Number.isFinite))&&["relax","pond","walk","nature","social"].includes(q.kind)))&&(r.postureProgress===undefined||Number.isFinite(r.postureProgress)&&r.postureProgress>=0&&r.postureProgress<=1)&&(r.exerciseStarted===undefined||typeof r.exerciseStarted==="boolean")&&(r.exerciseTarget===undefined||Number.isFinite(r.exerciseTarget)&&r.exerciseTarget>=0&&r.exerciseTarget<=p.length)&&(r.interactionTarget===undefined||r.interactionTarget===null||Array.isArray(r.interactionTarget)&&r.interactionTarget.length===2&&r.interactionTarget.every(Number.isFinite))&&(r.natureObservations===undefined||Number.isSafeInteger(r.natureObservations)&&r.natureObservations>=0)&&["lastLeisureDay","interactionWith","lastLeisureSlot"].every(k=>r[k]===undefined||Number.isSafeInteger(r[k])&&r[k]>=-1);}
function endInteraction(r){r.interactionKind=null;r.interactionWith=-1;r.interactionProgress=0;r.interactionLeft=0;r.interactionDuration=0;r.interactionTarget=null;}
function beginInteraction(r,kind,other,duration){r.interactionKind=kind;r.interactionWith=other;r.interactionDuration=r.interactionLeft=duration;r.interactionProgress=0;r.interactionCooldown=duration+3;}
// An outing follows the actual existing dirt road; its turnaround is
// always safely inside the island and its purpose depends on proximity.
function selectLeisure(plan,day,pondPos){
 const max=Math.max(.01,plan.length-.48),road=Math.min(max,plan.roadStart??plan.length*.45),fraction=.34+.50*((Math.sin(day*2.31+plan.id*1.72)+1)/2);
 let d=road+(max-road)*fraction,kind="relax";
 if(pondPos&&Array.isArray(pondPos)&&(plan.id+day)%3!==1){
  let best=Infinity,nearest=d;for(let x=road;x<=max;x+=.08){const q=len(residentPosition(plan,x).p,pondPos);if(q<best){best=q;nearest=x;}}
  if(best<1.65){kind="pond";d=nearest;}
 }
 return {d:C(d,.01,max),kind};
}
// Each resident has a reproducible opportunity within morning, afternoon
// and evening windows. Windows are chances, not mandatory scripted outings.
// Bad weather/needs can delay or prevent a visit, rather than teleporting.
function dayNoise(seed,id,day,slot,salt=0){let x=(Math.imul((seed|0)^0x61c88647,1597334677)^Math.imul(id+1,374761393)^Math.imul(day+1,668265263)^Math.imul(slot+salt*13+1,2246822519))>>>0;x=Math.imul(x^(x>>>13),1274126177)>>>0;return ((x^(x>>>16))>>>0)/4294967296;}
// One optional daily outing per resident. The decision, departure time and
// itinerary use independent seeded samples so people need not synchronize.
// A missed opportunity may be retried within the same window, not duplicated.
function civilOpportunity(r,p,{day,phase,season,isWorkday,holiday=null,seed=0}){
 if(r.lastLeisureDay>=day)return null;
 const h=phase*24,U=salt=>dayNoise(seed,p.id,day,0,salt);
 const winter=season==="winter",summer=season==="summer";
 const end=winter?17.2:summer?20.1:19.2;
 const chance=isWorkday?.26:holiday?.86:.78;
 if(U(1)>=chance||isWorkday&&r.lastWorkDay!==day)return null;
 const family=!isWorkday&&r.householdSize>1&&dayNoise(seed,r.householdId,day,0,40)<.78&&U(41)<.82;const F=salt=>family?dayNoise(seed,r.householdId,day,0,salt):U(salt);
 const start=isWorkday?Math.max(17.5, schedule(p,season,day,true,seed).returnAt*24+.15)+.65*U(2):(winter?8.0:summer?7.0:7.1)+(winter?5.2:6.4)*F(2)+(family?U(42)*.015:0);
 const required=isWorkday?.45:1.0,latest=Math.min(start+(isWorkday?.8:2.0),end-required);
 if(h<start||h>latest)return null;
 return {key:day*4,slot:0,seed,day,family,householdId:r.householdId,until:day+end/24,seconds:Math.min((end-h)*3600-120,isWorkday?1800+3000*U(5):4300+9000*F(5))};
}
function selectCivilLeisure(plan,opportunity,pondPos,natureTargets=[]){
 const {seed,day,slot}=opportunity,U=salt=>dayNoise(seed,opportunity.family?opportunity.householdId:plan.id,day,slot,salt),max=Math.max(.01,plan.length-.48),road=Math.min(max,plan.roadStart??plan.length*.45),min=Math.max(.05,Math.min(road,max*.58));
 let pondD=null,best=Infinity;
 if(Array.isArray(pondPos))for(let x=min;x<=max+1e-9;x+=.08){const q=len(residentPosition(plan,x).p,pondPos);if(q<best){best=q;pondD=x;}}
 if(best>=1.65)pondD=null;
 const count=Math.max(2,Math.min(6,Math.ceil(opportunity.seconds/2400))),kinds=["walk","relax","pond","nature","social"],weights=Array.from({length:count},(_,i)=>.72+.56*U(30+i)),sum=weights.reduce((a,b)=>a+b,0),stops=[];
 for(let i=0;i<count;i++){
  let kind=kinds[Math.floor(U(10+i)*kinds.length)],d=min+(max-min)*(.12+.85*U(20+i));
  if(kind==="walk")d=min+(max-min)*(.72+.25*U(20+i));
  if(kind==="social")d=min+(max-min)*.39;
  if(kind==="pond"){if(pondD!==null)d=pondD;else kind="nature";}
  let natureTarget=null;if(kind==="nature"){let score=Infinity;for(const target of natureTargets){if(!Array.isArray(target))continue;for(let x=min;x<=max+1e-9;x+=.12){const q=len(residentPosition(plan,x).p,target);if(q<score&&q<2.5){score=q;d=x;natureTarget=target.slice(0,2);}}}}
  // A changed stop must have a measurable path between it and the preceding
  // stop; do not manufacture an activity by relabelling a stationary person.
  if(i&&Math.abs(d-stops[i-1].d)<.12){const old=stops[i-1].d;d=Math.abs(max-old)>Math.abs(min-old)?max:min;kind=kind==="pond"?"nature":kind;natureTarget=null;}
  if(opportunity.family)d+=.09*(dayNoise(seed,plan.id,day,i,43)-.5);stops.push({d:C(d,.01,max),kind,seconds:opportunity.seconds*weights[i]/sum,target:natureTarget});
 }
  // Exercise takes finite actual walking time; redirect surplus discretionary time.
 if(stops.every(q=>q.kind==="walk"))stops[stops.length-1].kind="relax";
 let spare=0;for(const q of stops)if(q.kind==="walk"){const cap=240+240*U(50+stops.indexOf(q));spare+=Math.max(0,q.seconds-cap);q.seconds=Math.min(q.seconds,cap);}
 const still=stops.filter(q=>q.kind!=="walk");for(const q of still)q.seconds=Math.min(5300,q.seconds+spare/still.length);
 return {d:stops[0].d,kind:stops[0].kind,seconds:stops.reduce((n,q)=>n+q.seconds,0),stops,until:opportunity.until};
}
function turnToward(r,from,to,dt){const angle=Math.atan2(to[0]-from[0],to[1]-from[1]),delta=((angle-r.yaw+3*Math.PI)%(2*Math.PI))-Math.PI;r.yaw+=delta*(1-Math.exp(-dt*12));}
export function checkResidents(residents,plans){
 const modes=LIFE_MODES,{assignments}=residentHouseholds(plans);
 return Array.isArray(residents)&&residents.length===plans.length&&residents.every((p,i)=>p&&p.id===i&&(p.needs===undefined||validNeeds(p.needs))&&modes.includes(p.mode)&&validLife(p,plans[i])&&validFamily(p,assignments[i])&&[p.distance,p.yaw,p.gait,p.wet,p.warmth,p.steps,p.trips,p.returns].every(Number.isFinite)&&p.distance>=0&&p.distance<=plans[i].length+1e-8&&p.wet>=0&&p.wet<=1&&p.warmth>=0&&p.warmth<=1&&[p.direction===1||p.direction===-1,p.walking,p.coat,p.umbrella,p.hat,p.scarf,p.shortSleeves,p.lantern].slice(1).every(v=>typeof v==="boolean")&&[1,-1].includes(p.direction)&&[p.steps,p.trips,p.returns].every(n=>Number.isSafeInteger(n)&&n>=0)&&(p.stepPhase===undefined||Number.isFinite(p.stepPhase)&&p.stepPhase>=0)&&(p.journeyDay===undefined||Number.isSafeInteger(p.journeyDay))&&(p.lastWorkDay===undefined||Number.isSafeInteger(p.lastWorkDay))&&(p.awaySince===undefined||Number.isFinite(p.awaySince)));
}
export function advanceResidents(people,plans,dt,{phase,season,day,weather,airTemperature,night,localEnv,duckPos,pondPos=null,isWorkday=true,impact=()=>{},rooms=null,heightAt=null,civilMotion=false,calendar=null,seed=0,natureTargets=[]}){
 const previous=people.map((p,i)=>residentPosition(plans[i],p.distance).p),atHomeBefore=people.map(r=>r.distance<=1e-6),familyOutdoorBefore=people.map(r=>r.purpose==="leisure"&&r.distance>1e-6&&r.familyOuting),{assignments,households}=residentHouseholds(plans);
 // Match greeting pairs from the same physical positions, not from update
 // order. One matched pair pauses and faces one another; no teleportation.
 for(const r of people){initializeLife(r);initializeFamily(r,assignments[r.id]);r.householdMeal=r.householdRest=false;r.interactionCooldown=Math.max(0,r.interactionCooldown-dt);}
 const hour=phase*24,mealTime=civilMotion?((hour>=6&&hour<8)||(hour>=11.5&&hour<13.5)||(hour>=18&&hour<20)):phase<.30||phase>.72,awake=civilMotion?hour>=6&&hour<22:phase>=.23&&phase<=.91;
 const familyAtHome=people.map((r,i)=>atHomeBefore[i]&&awake&&assignments[i].householdMembers.some(j=>j!==i&&atHomeBefore[j]));
 const eligible=i=>{const r=people[i];return r.purpose==="leisure"&&(civilMotion?!r.leisureReturning:r.direction===1)&&r.distance>1e-6&&r.distance<plans[i].length-1e-6&&!r.interactionKind&&r.interactionCooldown<=0&&r.needs?.health>.6&&r.needs?.thirst<.9;};
 if(weather.storm<.5&&weather.rain<.55&&night<.65){
  for(let i=0;i<people.length;i++){if(!eligible(i))continue;for(let j=i+1;j<people.length;j++){if(!eligible(j)||civilMotion&&((people[i].greetedMask&(1<<j))||(people[j].greetedMask&(1<<i))))continue;const separation=len(previous[i],previous[j]);if(separation<.30&&separation>.07){const seconds=(people[i].leisureKind==="social"&&people[j].leisureKind==="social"?180:45)+100*dayNoise(seed,i,day,j,7),duration=civilMotion?seconds/WORLD.mechanicalSecondsPerActiveSecond:.76;beginInteraction(people[i],"greet",j,duration);beginInteraction(people[j],"greet",i,duration);if(civilMotion){people[i].greetedMask|=1<<j;people[j].greetedMask|=1<<i;}people[i].greetings++;people[j].greetings++;break;}}}
 }
 const peerBefore=people.map(r=>({kind:r.interactionKind,with:r.interactionWith}));
 for(let i=0;i<people.length;i++){
  const r=people[i],p=plans[i],pos=previous[i],c=localEnv(pos)||{},s=schedule(p,season,day,civilMotion,seed),rain=C(Math.max(c.rain||0,weather.rain*.55)),snow=C(Math.max(c.snowRate||0,weather.snow*.55)),wind=C(Math.max(c.wind||0,weather.wind*.45)),temp=c.temp??airTemperature;
  const danger=weather.storm>.68&&rain>.48||wind>.90&&snow>.65,wantAway=isWorkday&&phase>=s.depart&&phase<s.returnAt,now=day+phase;
  const atHome=r.distance<=1e-6,atExit=r.distance>=p.length-1e-6,outside=!atHome&&!atExit,room=rooms?.[p.building],n=r.needs??=initResidentNeeds(),sick=n.health<.60||n.sleepPressure>.94||n.thirst>.96;
  // Checkpoint v19 residents originally stored path distance rather than gait
  // phase or journey day. Initialize these on first advance without changing
  // existing location, steps, trips or returns.
  if(r.stepPhase===undefined)r.stepPhase=r.steps+(r.gait/.19-Math.floor(r.gait/.19));
  if(r.journeyDay===undefined)r.journeyDay=atHome?day-1:(phase<s.depart?day-1:day);
  if(r.lastWorkDay===undefined)r.lastWorkDay=atExit||r.direction===-1&&r.trips>r.returns?r.journeyDay:day-1;
  if(r.awaySince===undefined)r.awaySince=atExit?now-MIN_AWAY_DAYS:-1;
  r.walking=false;residentSpeeds.set(r,0);
    let direction=0,travelDt=0,limit=p.length,minimum=0,exercise=false,wantsSeat=false;
  const opportunity=civilMotion?civilOpportunity(r,p,{day,phase,season,isWorkday,holiday:calendar?.holiday,seed}):null;
  const severe=weather.storm>.60||rain>.72||snow>.76||wind>.85||(c.ice||0)>.65||temp>37||temp<-12;
  if(r.interactionKind){
   const target=r.interactionKind==="greet"?previous[r.interactionWith]:r.interactionKind==="observeDuck"?duckPos:r.interactionKind==="observeNature"?r.interactionTarget:pondPos;
   if(danger||sick||severe||r.interactionKind==="greet"&&(peerBefore[r.interactionWith]?.kind!=="greet"||peerBefore[r.interactionWith]?.with!==i)||!target||len(pos,target)>(r.interactionKind==="greet"?.38:r.interactionKind==="observeNature"?2.5:1.7))endInteraction(r);
  }
  if(atHome){
   const work=wantAway&&r.lastWorkDay<day&&r.journeyDay<day&&!danger&&!sick;
   if(work){r.journeyDay=day;r.awaySince=-1;r.purpose="work";direction=1;}
   else if((civilMotion?opportunity:!isWorkday&&phase>.31+p.offset&&phase<.70&&r.lastLeisureDay<day)&&night<.65&&!danger&&!sick&&!severe&&n.hunger<.78&&n.fatigue<.8&&(civilMotion?n.thirst<.72:true)){
    const choice=civilMotion?selectCivilLeisure(p,opportunity,pondPos,natureTargets):selectLeisure(p,day,pondPos);if(civilMotion){r.lastLeisureSlot=opportunity.key;r.leisureStaySeconds=choice.seconds;r.greetedMask=0;r.duckSeen=false;r.leisureStops=choice.stops;r.leisureStopIndex=0;r.exerciseStarted=false;r.exerciseTarget=0;r.leisureReturning=false;r.leisureUntil=choice.until;r.familyOuting=Boolean(opportunity.family);}
    r.purpose="leisure";r.lastLeisureDay=day;r.leisureTarget=choice.d;r.leisureKind=choice.kind;r.leisureDwell=0;r.leisureOutings++;direction=1;limit=r.leisureTarget;r.activity="stroll";
   }
   else {r.mode=wantAway&&r.lastWorkDay<day&&(danger||sick)?"sheltering":"home";if(r.mode==="sheltering"){n.workDelay+=dt;if(n.lastMissedDay!==day&&phase>s.depart+.10){n.lastMissedDay=day;n.missedTrips++;}}r.purpose="none";const hour=phase*24;r.activity=r.mode==="sheltering"?"shelter":(civilMotion?(hour<6||hour>=22):(phase<.23||phase>.91))?"sleep":(civilMotion?((hour>=6&&hour<8)||(hour>=11.5&&hour<13.5)||(hour>=18&&hour<20)||n.hunger>.72):(phase<.30||phase>.72))?"meal":"rest";}
  }else if(atExit){
   const returnDue=Math.max(r.journeyDay+schedule(p,season,r.journeyDay,civilMotion,seed).returnAt,r.awaySince+MIN_AWAY_DAYS);
   if(now>=returnDue)direction=-1;else {r.mode="away";r.activity="work";}
  }else{
   // An accepted outward journey completes even when the calendar's return
   // hour passes. Real danger may abort it; once inbound, finish at home.
      if(r.purpose==="leisure"){
    if((civilMotion?r.leisureReturning:r.direction===-1)||danger||sick||severe||night>.80||civilMotion&&(n.thirst>.84||n.hunger>.89||n.fatigue>.90||r.leisureUntil>=0&&now>=r.leisureUntil)){direction=-1;r.leisureReturning=true;endInteraction(r);}
    else {
     const nearDuck=duckPos&&len(pos,duckPos)<.65&&len(pos,duckPos)>.24;
     if(!r.interactionKind&&r.interactionCooldown<=0&&nearDuck&&(!civilMotion||!r.duckSeen)&&!r.exerciseStarted){beginInteraction(r,"observeDuck",-1,civilMotion?(60+180*dayNoise(seed,i,day,r.lastLeisureSlot,8))/WORLD.mechanicalSecondsPerActiveSecond:1.2);r.duckSeen=true;r.duckObservations++;}
     const stop=civilMotion?r.leisureStops[r.leisureStopIndex]:null,stopTime=civilMotion?(stop?.seconds||r.leisureStaySeconds||270)/WORLD.mechanicalSecondsPerActiveSecond:2.4;
     const reached=civilMotion?Math.abs(r.distance-r.leisureTarget)<=1e-6:r.distance>=r.leisureTarget-1e-6;
     const advanceStop=()=>{const next=civilMotion?r.leisureStops[r.leisureStopIndex+1]:null;endInteraction(r);r.exerciseStarted=false;r.exerciseTarget=0;if(next){r.leisureStopIndex++;r.leisureTarget=next.d;r.leisureKind=next.kind;r.leisureDwell=0;r.duckSeen=false;direction=next.d>r.distance?1:-1;if(direction===1)limit=next.d;else minimum=next.d;}else{direction=-1;r.leisureReturning=true;}};
     if(r.interactionKind){
      const target=r.interactionKind==="greet"?previous[r.interactionWith]:r.interactionKind==="observeDuck"?duckPos:r.interactionKind==="observeNature"?r.interactionTarget:pondPos;
      if(target){turnToward(r,pos,target,dt);r.activity=r.interactionKind==="greet"?"socialize":"observe";r.mode=r.interactionKind==="greet"?"socializing":"observing";r.interactionLeft=Math.max(0,r.interactionLeft-dt);r.interactionProgress=1-r.interactionLeft/r.interactionDuration;if(r.interactionLeft<=1e-9)endInteraction(r);}
     }else if(civilMotion&&stop?.kind==="walk"&&(reached||r.exerciseStarted)){
      const hi=p.length-.48,lo=Math.max(.05,Math.min(p.roadStart??p.length*.45,hi-.15));
      if(r.leisureDwell>=stopTime||n.fatigue>.74){advanceStop();}
      else {if(!r.exerciseStarted){r.exerciseStarted=true;r.exerciseTarget=Math.abs(hi-r.distance)>Math.abs(lo-r.distance)?hi:lo;}
       if(Math.abs(r.distance-r.exerciseTarget)<1e-6)r.exerciseTarget=r.exerciseTarget===hi?lo:hi;
       direction=r.exerciseTarget>r.distance?1:-1;if(direction===1)limit=r.exerciseTarget;else minimum=r.exerciseTarget;exercise=true;}
     }else if(reached){
      if(r.leisureDwell===0&&r.leisureKind==="pond"&&pondPos&&len(pos,pondPos)<1.7){beginInteraction(r,"observePond",-1,civilMotion?(180+300*dayNoise(seed,i,day,r.lastLeisureSlot,9))/WORLD.mechanicalSecondsPerActiveSecond:1.4);r.pondObservations++;}
      else if(civilMotion&&r.leisureDwell===0&&r.leisureKind==="nature"&&Array.isArray(stop?.target)&&len(pos,stop.target)<2.5&&natureTargets.some(q=>len(q,stop.target)<.08)){beginInteraction(r,"observeNature",-1,(120+180*dayNoise(seed,i,day,r.leisureStopIndex,55))/WORLD.mechanicalSecondsPerActiveSecond);r.interactionTarget=stop.target.slice();r.natureObservations++;}
      r.leisureDwell+=dt;
      const localSlope=heightAt?Math.max(...[[.08,0],[-.08,0],[0,.08],[0,-.08]].map(([x,z])=>Math.abs(heightAt([pos[0]+x,pos[1]+z])-heightAt(pos))/.08)):0;
      const dry=rain<.10&&snow<.08&&(c.water||0)<.06&&(c.ice||0)<.04&&(c.snow||0)<.06&&r.wet<.30&&temp>=7&&temp<34&&localSlope<.18&&!previous.some((q,j)=>i!==j&&people[j].distance>1e-6&&people[j].distance<plans[j].length-1e-6&&len(pos,q)<.08);
      const waiting=civilMotion&&r.leisureKind==="social"&&r.leisureDwell<90/WORLD.mechanicalSecondsPerActiveSecond&&!r.interactionKind;
      if(r.leisureDwell>=stopTime||civilMotion&&!dry&&!waiting&&!r.interactionKind&&r.leisureDwell>150/WORLD.mechanicalSecondsPerActiveSecond){advanceStop();}
      else if(r.interactionKind){r.mode="observing";r.activity="observe";}
      else {r.mode="resting";wantsSeat=civilMotion&&dry&&!waiting;r.activity=wantsSeat?"sit":waiting?"wait":"relax";}
     }else{direction=r.leisureTarget>r.distance?1:-1;if(direction===1)limit=r.leisureTarget;else minimum=r.leisureTarget;}
    }
   }else direction=r.direction===1&&!danger&&!sick?1:-1;
  }
  if(civilMotion){const change=dt*WORLD.mechanicalSecondsPerActiveSecond/1.15;r.postureProgress=C(r.postureProgress+(wantsSeat?change:-change));if(direction&&r.postureProgress>1e-6){direction=0;r.mode="resting";r.activity="rise";}}
  if(direction){
   r.direction=direction;
   const probe=residentPosition(p,C(r.distance+.18*direction,0,p.length)).p,slope=heightAt?Math.min(1,Math.abs(heightAt(probe)-heightAt(pos))/.18):0;
   const speedMS=residentPaceMS(p,{rain,snow,ice:c.ice||0,water:c.water||0,wind,warmth:r.warmth,fatigue:n.fatigue,slipRisk:n.slipRisk,health:n.health,slope});
   let yieldFactor=1;
   if(duckPos&&len(pos,duckPos)<.40&&outside)yieldFactor=.30;
   for(let j=0;j<people.length;j++)if(j!==i&&people[j].distance>0&&people[j].distance<plans[j].length&&len(pos,previous[j])<.24&&j<i)yieldFactor=Math.min(yieldFactor,.35);
   const old=r.distance,modelSpeed=speedMS/VELOCITY_TO_MS*yieldFactor;r.distance=C(old+dt*modelSpeed*direction,minimum,limit);const move=Math.abs(r.distance-old);travelDt=modelSpeed>0?Math.min(dt,move/modelSpeed):0;r.walking=move>1e-6;residentSpeeds.set(r,dt>0?move*VELOCITY_TO_MS/dt:0);r.gait+=move;
   const step=residentStepLength(p),oldPhase=r.stepPhase;r.stepPhase+=move/step;
   const angle=residentPosition(p,r.distance).yaw+(direction===1?0:Math.PI),delta=((angle-r.yaw+3*Math.PI)%(2*Math.PI))-Math.PI;r.yaw+=delta*(1-Math.exp(-dt*12));
   r.mode=yieldFactor<.5?"yielding":r.purpose==="leisure"?((civilMotion?!r.leisureReturning:direction===1)?"leisure":"returning"):direction===1?"outbound":"inbound";r.activity=r.purpose==="leisure"?((civilMotion?!r.leisureReturning:direction===1)?exercise?"exercise":"stroll":"return"):"commute";if(exercise)r.leisureDwell+=travelDt;
   // Stamp each actual footfall at its path distance, including any steps
   // crossed within a larger legal integration interval.
   const steps=Math.floor(r.stepPhase);for(let k=r.steps+1;k<=steps;k++){const moved=C((k-oldPhase)*step,0,move);impact(residentPosition(p,old+direction*moved).p,.0017*(.65+.35*r.wet));}r.steps=Math.max(r.steps,steps);
   if(r.distance>=p.length-1e-6){r.mode="away";r.activity="work";r.walking=false;if(old<p.length-1e-6){r.trips++;r.lastWorkDay=r.journeyDay;r.awaySince=now-(dt-travelDt)*(civilMotion?WORLD.mechanicalSecondsPerActiveSecond/WORLD.calendarSecondsPerDay:1/WORLD.activeSecondsPerDay);}}
   if(r.distance<=1e-6){r.mode="home";r.walking=false;if(old>1e-6&&r.purpose==="work"){if(r.lastWorkDay===r.journeyDay)r.returns++;else if(n.lastMissedDay!==r.journeyDay){n.lastMissedDay=r.journeyDay;n.missedTrips++;}}r.purpose="none";r.activity="home";r.familyOuting=false;r.postureProgress=0;r.exerciseStarted=false;endInteraction(r);}
  }
  const exposed=r.distance>1e-6&&r.distance<p.length-1e-6;
  if(atHome||atExit){r.coat=temp<(r.coat?15:13)||rain>.36&&wind>.66||snow>.10;r.shortSleeves=temp>(r.shortSleeves?21:23)&&!r.coat&&rain<.24;r.hat=temp<(r.hat?10:8)||temp>26||snow>.18;r.scarf=temp<(r.scarf?7:5);}r.umbrella=exposed&&rain>(r.umbrella?.22:.32)&&wind<(r.umbrella?.68:.62)&&weather.storm<.65;r.lantern=exposed&&night>(r.lantern?.55:.70);
  const wetDt=exposed?dt:travelDt,wetRate=civilMotion?.018:1,dryRate=civilMotion?.003:1;
  // Last partial local step and remaining indoor/off-island fraction retain
  // their own actual exposure; no wetness/needs resets at the endpoints.
  if(wetDt>0)r.wet=C(r.wet+wetDt*(rain*(r.umbrella?.08:r.coat?.18:.42)*wetRate-(.035+Math.max(0,temp)*.002)*r.wet*dryRate));if(dt>wetDt)r.wet=C(r.wet-(dt-wetDt)*.18*r.wet*dryRate);
  const warmGoal=C(.50+(temp-17)*.025+(r.coat?.23:0)+(r.scarf?.04:0)-r.wet*.18-wind*.09);r.warmth+=(warmGoal-r.warmth)*(1-Math.exp(-dt*(civilMotion?.008:.5)));const inside=r.distance<=1e-6,away=r.distance>=p.length-1e-6,near=residentPosition(p,C(r.distance+.18*r.direction,0,p.length)).p,position=residentPosition(p,r.distance).p,grade=heightAt?Math.min(1,Math.abs(heightAt(near)-heightAt(position))/.18):0;const needsEnv={phase,temp,wet:r.wet,wind,room,socializing:r.mode==="socializing"||inside&&familyAtHome[i],leisure:r.purpose==="leisure",yielding:r.mode==="yielding",ice:C(c.ice||0),water:C(c.water||0),slope:grade,elapsed:(day+phase)*(civilMotion?WORLD.calendarSecondsPerDay:WORLD.activeSecondsPerDay),calendarRate:civilMotion?WORLD.mechanicalSecondsPerActiveSecond:CALENDAR_RATE};
  if(travelDt>0)stepResidentNeeds(n,travelDt,{...needsEnv,atHome:false,atExit:false,walking:true});
  const remain=Math.max(0,dt-travelDt);if(remain>1e-12)stepResidentNeeds(n,remain,{...needsEnv,atHome:inside,atExit:away,walking:false,temp:inside?(room?.temp??temp):temp,wind:inside?0:wind});
 }
 // Shared time is earned only by real co-presence during the interval.
 // Indoor status refers to adults sharing a unit, not every resident in
 // the building. Outdoor time requires matching family outing and actual
 // proximity both before and after the accepted physical movement.
 const homeTime=dt*(civilMotion?WORLD.mechanicalSecondsPerActiveSecond:CALENDAR_RATE),outTime=dt*WORLD.mechanicalSecondsPerActiveSecond,positions=people.map((r,i)=>residentPosition(plans[i],r.distance).p);
 for(const h of households){
  const home=h.members.filter(i=>atHomeBefore[i]&&people[i].distance<=1e-6);
  if(awake&&home.length>=2)for(const i of home){const r=people[i];r.householdMeal=mealTime;r.householdRest=!mealTime;if(mealTime)r.sharedMealSeconds+=homeTime;else r.sharedRestSeconds+=homeTime;}
  const outdoor=h.members.filter(i=>familyOutdoorBefore[i]&&people[i].familyOuting&&people[i].purpose==="leisure"&&people[i].distance>1e-6&&people[i].distance<plans[i].length-1e-6);
  for(const i of outdoor){if(outdoor.some(j=>j!==i&&len(previous[i],previous[j])<.50&&len(positions[i],positions[j])<.50)){const r=people[i];r.sharedOutdoorSeconds+=outTime;if(r.lastSharedOutingDay!==day){r.lastSharedOutingDay=day;r.familyOutings++;}}}
 }
}
// Integrate the real civil duration rather than tying a work shift to local
// display frames. Short steps while moving preserve actual contact, footfalls
// and interactions; home/work can advance in larger intervals.
export function advanceResidentsCivil(people,plans,from,to,offset,environment){
 const total=Math.max(0,(to-from)*CALENDAR_RATE);let elapsed=0;const {assignments}=residentHouseholds(plans);for(const r of people){initializeLife(r);initializeFamily(r,assignments[r.id]);}
 while(elapsed<total-1e-8){
  const cal=islandCalendar(from+elapsed/CALENDAR_RATE,offset);
  const moving=people.some((r,i)=>{
   const p=plans[i],sch=schedule(p,cal.season,cal.dayIndex,true,environment.seed??0);
   if(r.distance>1e-6&&r.distance<p.length-1e-6)return true;
   if(r.distance>=p.length-1e-6)return cal.dayIndex+cal.phase>=Math.max(r.journeyDay+schedule(p,cal.season,r.journeyDay,true,environment.seed??0).returnAt,r.awaySince+MIN_AWAY_DAYS);
   const sick=r.needs.health<.60||r.needs.sleepPressure>.94||r.needs.thirst>.96;
   const work=cal.isWorkday&&cal.phase>=sch.depart&&cal.phase<sch.returnAt&&r.lastWorkDay<cal.dayIndex&&r.journeyDay<cal.dayIndex;
   const outing=civilOpportunity(r,p,{...cal,day:cal.dayIndex,seed:environment.seed??0})&&environment.night<.65&&r.needs.hunger<.78&&r.needs.fatigue<.8&&r.needs.thirst<.72;
   return !sick&&environment.weather.storm<.6&&(work||outing);
  });
  const dt=Math.min(total-elapsed,moving?.5:8);
  advanceResidents(people,plans,dt/WORLD.mechanicalSecondsPerActiveSecond,{...environment,phase:cal.phase,day:cal.dayIndex,season:cal.season,isWorkday:cal.isWorkday,calendar:cal,civilMotion:true,night:environment.night});
  elapsed+=dt;
 }
}
export function residentViews(people,plans){
 const {assignments}=residentHouseholds(plans);return people.map((r,i)=>{const p=plans[i],q=residentPosition(p,r.distance),visible=r.distance>.001&&r.distance<p.length-.001;
  return {...(r.householdId===undefined?familyDefaults(assignments[i]):{}),...r,p:q.p,height:p.height,speedMS:residentSpeeds.get(r)??0,stepLength:residentStepLength(p),stepPhase:r.stepPhase??r.gait/.19,building:p.building,door:p.door,exit:p.exit,visible,arrival:smooth(Math.min(r.distance/.18,(p.length-r.distance)/.65))};
 });
}

// Residents approach the existing curving dirt path from each doorway and
// follow it to the island edge. The edge is a virtual off-island boundary,
// not a bridge or a physically unsupported walk through empty space.
export function residentLayout({outline,letters,bw,gap,startX,buildingZones,trailZ,onIsland,pondFactor},count=20){
 function road(x,lane=0){let z=trailZ(x)+lane;for(let i=0;i<8&&pondFactor([x,z])<1.18;i++)z-=.035;return z;}
 function shore(dir,lane=0){let inside=0,outside=9;for(let k=0;k<40;k++){const m=(inside+outside)/2,x=m*dir;if(onIsland([x,road(x,lane)]))inside=m;else outside=m;}return (inside-.075)*dir;}
 const exits=[-1,1].map(dir=>{const x=shore(dir);return {x,z:road(x),dir};});
 const plans=[];
 for(let i=0;i<letters.length;i++){
  const b=buildingZones[i],z=(b.z1+b.z2)/2,row=letters[i].at(-1);
  for(let c=0;c<5;c++)if(row[c]==="1"&&(c+i)%4===0){
   const id=plans.length,x=startX+i*(5*bw+gap)+(c+.5)*bw,dir=x<0?-1:1,lane=[-.13,-.04,-.20,-.09,-.16][id%5],join=id===1?x+.42:x,end=shore(dir,lane),home=[x,z+.55];
   const pts=[home,[x,z+.80],[x+(join-x)*.65,.20],[join,road(join,lane)-.25],[join,road(join,lane)]],roadStart=pts.length-1;
   const count=Math.max(1,Math.ceil(Math.abs(end-join)/.20));for(let j=1;j<=count;j++){const xx=join+(end-join)*j/count;pts.push([xx,road(xx,lane)]);}
   const dist=[0];for(let k=1;k<pts.length;k++)dist.push(dist[k-1]+len(pts[k-1],pts[k]));
   plans.push({id,building:i,door:c,home,exit:dir,pts,dist,length:dist.at(-1),roadStart:dist[roadStart],height:[.345,.325,.365,.335,.352][id%5],offset:[0,.030,.016,.043,.023][id%5]});
  }
 }
 // Cohabitants use the same real door and path, with staggered shifts.
 const basis=plans.slice();for(let i=basis.length;i<count;i++){const q=basis[i%basis.length];plans.push({...q,id:i,height:q.height*(.94+.035*(i%3)),offset:q.offset+(i<10?.036+.005*(i%3):.029*Math.floor(i/basis.length)+.004*(i%3))});}
 return {plans,exits};
}
export function migrateResidentRoutes(people,oldPlans,plans){
 return people.map((r,i)=>{const p=plans[i],old=oldPlans[i],ratio=C(r.distance/Math.max(.001,old.length)),distance=r.mode==="away"?p.length:["home","sheltering"].includes(r.mode)?0:p.length*ratio;const yaw=residentPosition(p,distance).yaw+(r.direction===-1?Math.PI:0);return {...r,distance,yaw};});
}
