import test from "node:test";import assert from "node:assert/strict";
import {createIslandWorld,islandResidents,onIsland,letters,buildingZones,pondFactor,trailZ,outline,bw,gap,startX} from "../js/island-world.js";
import {makeResidents,advanceResidents,residentPosition,residentViews,checkResidents,legacyResidentLayout,residentPaceMS,residentStepLength} from "../js/island-residents.js";
import {WORLD,VELOCITY_TO_MS} from "../js/island-core.js";
import {residentGaitPose} from "../js/island-people-render.js";
import {initResidentNeeds,stepResidentNeeds} from "../js/island-behavior.js";
const {plans,exits}=islandResidents,calm={rain:0,snow:0,wind:.12,storm:0},ground=()=>({temp:17,rain:0,snowRate:0,wind:.1,water:0,ice:0});
function simulate(people,hours,{season="spring",weather=calm,airTemperature=17,localEnv=ground,start=.0}={}){
 let seen=new Set(),impact=0,clothing=[];
 for(let i=0;i<hours*30;i++){const phase=(start+i/900)%1,day=Math.floor(start+i/900);advanceResidents(people,plans,1/30,{phase,season,day,weather,airTemperature,night:phase<.24||phase>.77?1:0,localEnv,duckPos:null,impact:()=>impact++});for(const r of residentViews(people,plans)){seen.add(r.mode);if(r.visible)clothing.push({umbrella:r.umbrella,coat:r.coat,hat:r.hat,shortSleeves:r.shortSleeves,lantern:r.lantern});}}
 return {seen,impact,clothing};
}
test("all residents fit doors, follow front dirt road to the island edge, never walk on imaginary bridges",()=>{
 assert.equal(plans.length,20);assert.equal(exits.length,2);
 for(const p of plans){assert(letters[p.building].at(-1)[p.door]==="1"&&(p.door+p.building)%4===0);assert(p.height<.39&&p.height>.30);
 const e=exits[p.exit===-1?0:1],end=residentPosition(p,p.length).p;assert(onIsland(end));assert(Math.abs(end[0]-e.x)<.25);assert(Math.abs(end[1]-trailZ(end[0]))<.4);assert(!onIsland([end[0]+e.dir*.22,end[1]]));
 for(let k=1;k<=100;k++){const q=residentPosition(p,p.length*k/100).p;assert(onIsland(q));assert(pondFactor(q)>1.05);if(p.length*k/100>=p.roadStart)assert(Math.abs(q[1]-trailZ(q[0]))<.42);if(k>10)assert(!buildingZones.some(b=>q[0]>b.x1&&q[0]<b.x2&&q[1]>b.z1&&q[1]<b.z2));}
 }
});
test("every resident completes repeated real commutes, with no clock-forced reversal or teleport across accelerated days",()=>{
 const people=makeResidents(plans,0),arrivals=[],departures=[],returns=[],modes=new Set();let impacts=0,maxSpeed=0,normalMin=Infinity,normalMax=0;
 for(let tick=0;tick<90*30;tick++){
  const phase=(tick/900)%1,day=Math.floor(tick/900),old=people.map(r=>({distance:r.distance,trips:r.trips,returns:r.returns,direction:r.direction,mode:r.mode,day:r.journeyDay}));
  advanceResidents(people,plans,1/30,{phase,season:"spring",day,weather:calm,airTemperature:17,night:phase<.24||phase>.77?1:0,localEnv:ground,duckPos:null,impact:()=>impacts++});
  for(const r of residentViews(people,plans)){
   const a=old[r.id],speed=Math.abs(r.distance-a.distance)*30*VELOCITY_TO_MS;maxSpeed=Math.max(maxSpeed,speed);modes.add(r.mode);
   assert(Math.abs(speed-r.speedMS)<1e-10);assert(speed<=1.51,"no unrealistic sprint or teleport");
   if(r.walking&&r.mode!=="yielding"){normalMin=Math.min(normalMin,speed);normalMax=Math.max(normalMax,speed);}
   if(a.distance>1e-6&&a.distance<plans[r.id].length-1e-6)assert.equal(r.direction,a.direction,"healthy residents never turn simply to catch clock");
   if(a.distance<=1e-6&&r.distance>1e-6)departures.push([r.id,tick/30,r.journeyDay]);
   if(r.trips>a.trips)arrivals.push([r.id,tick/30,r.journeyDay]);
   if(r.returns>a.returns)returns.push([r.id,tick/30,r.journeyDay]);
  }
 }
 assert(modes.has("outbound")&&modes.has("away")&&modes.has("inbound")&&modes.has("home"));
 assert(people.every((r,i)=>r.trips>=2&&r.returns>=2&&r.trips<=3&&r.returns<=r.trips&&r.trips-r.returns<=1&&r.needs.health>.9&&r.needs.thirst<.5&&Math.abs(r.stepPhase-r.gait/residentStepLength(plans[i]))<1e-8&&r.steps===Math.floor(r.stepPhase)));
 assert(normalMin>1.15&&normalMax<1.51);assert.equal(new Set(departures.map(d=>d[0]+":"+d[2])).size,departures.length);assert(returns.some(r=>r[1]>(r[2]+1)*30),"long trips lawfully cross the compressed day");
 for(const [id,at,journey] of arrivals){const depart=departures.find(d=>d[0]===id&&d[2]===journey);assert(depart);assert((at-depart[1]+1/30)*1.51/VELOCITY_TO_MS>=plans[id].length-1e-8);const back=returns.find(r=>r[0]===id&&r[2]===journey);if(back)assert(back[1]>at);}
 assert(impacts>100&&checkResidents(people,plans));console.log("Commutes",people.map(x=>[x.trips,x.returns,x.steps]),"footfalls",impacts,{normalMin,normalMax,maxSpeed,departures:departures.filter(x=>[0,3].includes(x[0])),arrivals:arrivals.filter(x=>[0,3].includes(x[0])),returns:returns.filter(x=>[0,3].includes(x[0]))});
});
test("weather causes umbrellas, clothing, slowed walking and storm sheltering",()=>{
 const rainy=makeResidents(plans,0),sunny=makeResidents(plans,0),snowy=makeResidents(plans,0),stormy=makeResidents(plans,0);
 const rain=simulate(rainy,30,{weather:{...calm,rain:.8,wind:.28},localEnv:()=>({...ground(),rain:.8,wind:.28,temp:14})});
 const summer=simulate(sunny,30,{season:"summer",localEnv:()=>({...ground(),temp:29})});
 const winter=simulate(snowy,30,{season:"winter",weather:{...calm,snow:.7},localEnv:()=>({...ground(),temp:-5,snowRate:.7,ice:.25})});
 const storm=simulate(stormy,30,{weather:{...calm,rain:.95,wind:.94,storm:.95},localEnv:()=>({...ground(),rain:.95,wind:.94})});
 assert(rain.clothing.some(c=>c.umbrella));assert(summer.clothing.some(c=>c.shortSleeves));assert(winter.clothing.some(c=>c.coat&&c.hat));assert(storm.seen.has("sheltering")&&stormy.every(x=>x.trips===0));
});
test("resident state is persisted deterministically; old checkpoints migrate, budgets stay conservative",()=>{
 const w=createIslandWorld({seed:43});w.configure({season:"spring",weather:"clear",intensity:"light",time:"auto"},{immediate:true});for(let i=0;i<1200;i++)w.advance(1/30);const v=w.snapshot(),cp=w.saveState();assert.equal(cp.version,19);assert(v.residents.some(x=>x.leisureOutings>0||x.trips>0));assert(Math.abs(v.ecology.waterError)<1e-8&&Math.abs(v.ecology.nError)<1e-8&&Math.abs(v.ecology.carbon.error)<1e-8);
 const copy=createIslandWorld({seed:cp.seed,checkpoint:cp});for(let i=0;i<120;i++){w.advance(1/30);copy.advance(1/30);}assert.deepEqual(w.saveState(),copy.saveState());
 const old=structuredClone(cp);old.version=7;delete old.state.residents;const migrated=createIslandWorld({seed:cp.seed,checkpoint:old});assert.equal(migrated.snapshot().residents.length,20);assert(migrated.snapshot().residents.every(r=>r.distance===0||r.distance===plans[r.id].length));assert(Math.abs(migrated.snapshot().ecology.nError)<1e-8);console.log(v.residents.map(r=>[r.mode,r.trips,r.returns]));w.dispose();copy.dispose();migrated.dispose();
});

test("v9 commute progress migrates to the curved path without changing resident identity or daily counters",()=>{
 const w=createIslandWorld({seed:31}),cp=w.saveState(),old=legacyResidentLayout({outline,letters,bw,gap,startX,buildingZones});cp.version=9;cp.state.residents=cp.state.residents.slice(0,5);delete cp.state.residentRouteVersion;
 cp.state.residents.forEach((r,i)=>{for(const k of Object.keys(r).filter(k=>k.startsWith("household")||k.startsWith("shared")||k.startsWith("family")||k==="lastSharedOutingDay"))delete r[k];r.mode=i===0?"home":i===1?"away":"outbound";r.distance=i===0?0:i===1?old.plans[i].length:old.plans[i].length*.42;r.trips=7;r.returns=6;});
 const v=createIslandWorld({seed:31,checkpoint:cp}),d=v.saveState().state.residents;assert.equal(d[0].distance,0);assert.equal(d[1].distance,plans[1].length);assert(Math.abs(d[2].distance-plans[2].length*.42)<1e-9);assert(d.slice(0,5).every(x=>x.trips===7&&x.returns===6));assert(d.slice(5).every(x=>x.trips===0&&x.returns===0));assert.equal(new Set(v.snapshot().residents.map(r=>r.householdId)).size,10);assert.equal(v.saveState().version,19);w.dispose();v.dispose();
});

test("natural SI walking speed scales with stature, weather, fatigue, slope and health; local needs use mechanical seconds",()=>{
 const p=plans[0],base=residentPaceMS(p,{warmth:.7}),wet=residentPaceMS(p,{warmth:.7,rain:.8}),snow=residentPaceMS(p,{warmth:.7,snow:.8,ice:.4}),tired=residentPaceMS(p,{warmth:.7,fatigue:.8,health:.7,slope:.4});
 assert(base>=1.2&&base<=1.5&&wet<base&&snow<wet&&tired<base&&snow>0);
 const n=initResidentNeeds(),start={...n},ctx={atHome:false,atExit:false,phase:.5,walking:true,temp:20,wet:0,wind:.1,room:null,yielding:false,ice:0,water:0,slope:0,elapsed:0};
 for(let i=0;i<450;i++)stepResidentNeeds(n,1/30,ctx);
 assert(n.thirst>start.thirst&&n.thirst-start.thirst<.002&&n.hunger-start.hunger<.002&&n.fatigue>start.fatigue&&n.fatigue-start.fatigue<.03);
 const away=initResidentNeeds();for(let i=0;i<450;i++)stepResidentNeeds(away,1/30,{...ctx,atExit:true,walking:false,phase:.36});assert(away.sleepPressure-n.sleepPressure>.1);
});

test("walking pose uses distance-derived steps, stance foot is planted and two-link IK reconstructs actual sole",()=>{
 const ratio=residentStepLength(plans[0])/plans[0].height,near=(a,b)=>assert(Math.abs(a-b)<1e-9,a+" != "+b),l1=.20,l2=.184;
 for(let phase=0;phase<=2;phase+=.01){const p=residentGaitPose(phase,ratio);for(const leg of p.legs){const y=.435+p.bodyY-l1*Math.cos(leg.hip)-l2*Math.cos(leg.hip+leg.knee),z=-l1*Math.sin(leg.hip)-l2*Math.sin(leg.hip+leg.knee);near(y,leg.y);near(z,leg.z);near(leg.ankle+leg.hip+leg.knee,0);if(leg.planted)near(leg.y,.051);else assert(leg.y>=.051);}}
 const a=residentGaitPose(.1,ratio),b=residentGaitPose(.8,ratio);
 assert(a.legs[0].planted&&b.legs[0].planted);near(.1*ratio+a.legs[0].z,.8*ratio+b.legs[0].z);
 assert(residentGaitPose(1.5,ratio).legs[0].y>.051);assert.equal(residentGaitPose(0,ratio).legs[0].planted,true);
});
