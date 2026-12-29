import test from "node:test";import assert from "node:assert/strict";
import {createIslandWorld,islandResidents,onIsland,letters,buildingZones,pondFactor,trailZ,outline,bw,gap,startX} from "../js/island-world.js";
import {makeResidents,advanceResidents,residentPosition,residentViews,checkResidents,legacyResidentLayout} from "../js/island-residents.js";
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
test("every resident commutes out and back on consecutive accelerated days",()=>{
 const p=makeResidents(plans,0);const r=simulate(p,90);assert(r.seen.has("outbound")&&r.seen.has("away")&&r.seen.has("inbound")&&r.seen.has("home"));assert(p.every(x=>x.trips===3&&x.returns===3&&x.mode==="home"));assert(r.impact>100);assert(checkResidents(p,plans));console.log("Commutes",p.map(x=>[x.trips,x.returns,x.steps]),"footfalls",r.impact);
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
 const w=createIslandWorld({seed:43});w.configure({season:"spring",weather:"clear",intensity:"light",time:"auto"},{immediate:true});for(let i=0;i<1200;i++)w.advance(1/30);const v=w.snapshot(),cp=w.saveState();assert.equal(cp.version,19);assert(v.residents.some(x=>x.trips>0));assert(Math.abs(v.ecology.waterError)<1e-8&&Math.abs(v.ecology.nError)<1e-8&&Math.abs(v.ecology.carbon.error)<1e-8);
 const copy=createIslandWorld({seed:cp.seed,checkpoint:cp});for(let i=0;i<120;i++){w.advance(1/30);copy.advance(1/30);}assert.deepEqual(w.saveState(),copy.saveState());
 const old=structuredClone(cp);old.version=7;delete old.state.residents;const migrated=createIslandWorld({seed:cp.seed,checkpoint:old});assert.equal(migrated.snapshot().residents.length,20);assert(migrated.snapshot().residents.every(r=>r.distance===0||r.distance===plans[r.id].length));assert(Math.abs(migrated.snapshot().ecology.nError)<1e-8);console.log(v.residents.map(r=>[r.mode,r.trips,r.returns]));w.dispose();copy.dispose();migrated.dispose();
});

test("v9 commute progress migrates to the curved path without changing resident identity or daily counters",()=>{
 const w=createIslandWorld({seed:31}),cp=w.saveState(),old=legacyResidentLayout({outline,letters,bw,gap,startX,buildingZones});cp.version=9;cp.state.residents=cp.state.residents.slice(0,5);delete cp.state.residentRouteVersion;
 cp.state.residents.forEach((r,i)=>{r.mode=i===0?"home":i===1?"away":"outbound";r.distance=i===0?0:i===1?old.plans[i].length:old.plans[i].length*.42;r.trips=7;r.returns=6;});
 const v=createIslandWorld({seed:31,checkpoint:cp}),d=v.saveState().state.residents;assert.equal(d[0].distance,0);assert.equal(d[1].distance,plans[1].length);assert(Math.abs(d[2].distance-plans[2].length*.42)<1e-9);assert(d.slice(0,5).every(x=>x.trips===7&&x.returns===6));assert(d.slice(5).every(x=>x.trips===0&&x.returns===0));assert.equal(v.saveState().version,19);w.dispose();v.dispose();
});
