import test from "node:test";import assert from "node:assert/strict";
import {createGroundwater,createVaporField,createPondColumn} from "../js/island-water-cycle.js";
import {createIslandWorld,pond} from "../js/island-world.js";
const nodes=()=>{const c=Array.from({length:3},(_,i)=>({i,j:0,p:[i*.6,0],height:.5-i*.12,soilV:.05,nMass:.01,surfaceV:0,pondCell:i===2,soilTemp:15,airTemp:13,windX:2,windZ:0,compaction:0,neighbors:[]}));for(let i=0;i<3;i++)c[i].neighbors=c.filter((_,j)=>Math.abs(i-j)===1);return c;};
test("groundwater recharge, delayed capillary rise and pond seepage conserve water and dissolved nitrogen",()=>{
 const c=nodes();c[2].height=-.50; // the low pond stage in this fixture must not be below the basin floor
 const gw=createGroundwater(c,{area:.36,soilCap:.054,edgeDistance:()=>5});let pond=1,pn=.03,external=0,en=0,pondLevel=.4;
 const total=()=>pond+c.reduce((s,c)=>s+c.soilV+c.surfaceV+c.groundV+c.vadoseV,0)+external;
 const nitrogen=()=>pn+c.reduce((s,c)=>s+c.nMass+c.groundN+c.vadoseN,0)+en;
 const w0=total(),n0=nitrogen(),step=()=>gw.step(.2,{pondLevel,pondIn:(q,n)=>{pond+=q;pn+=n;},pondOut:req=>{const q=Math.min(pond,req),n=pn*q/pond;pond-=q;pn-=n;return {q,n};},exportOut:(q,n)=>{external+=q;en+=n;}});
 for(let i=0;i<150;i++)step();const early=gw.stats();assert(early.vadose.rootIn>0&&early.recharge===0&&early.leakage>0);
 // Explicit irrigation in this controlled fixture draws from the existing pond.
 // Sustained wetting must fill the unsaturated pore space before table recharge.
 for(let i=0;i<5000;i++){for(const a of c.slice(0,2)){const q=Math.min(pond,Math.max(0,.05-a.soilV));pond-=q;a.soilV+=q;}step();}const peak=gw.stats();assert(peak.recharge>0&&peak.leakage>0&&peak.volume>0&&peak.nitrogen>0&&peak.vadose.surfaceSeepage>0);
 external+=c[0].soilV-.012;c[0].soilV=.012;pondLevel=-.50;for(let i=0;i<250;i++)step();
 const end=gw.stats();assert(end.capillary>0&&end.baseflow>0&&end.vadose.rootReturn>0&&c[0].soilV>.012);assert(Math.abs(total()-w0)<1e-10);assert(Math.abs(nitrogen()-n0)<1e-10);assert(Math.abs(end.vadose.budget.error)<1e-10);gw.validate();
});
test("vapor advection, redistribution, condensation and local uptake conserve the same inventory",()=>{
 const c=nodes(),air=createVaporField(c,.03,.015);let v=.015,dew=0;air.add(.004,c[0]);v+=.004;air.take(.001,v,c[1]);v-=.001;
 const before=c[2].airWater;for(let i=0;i<40;i++)air.step(.1,(_c,q)=>{v-=q;dew+=q;});assert(c[2].airWater>before);
 c[2].airTemp=-15;c[2].surfaceTemp=-20;air.add(.015,c[2]);v+=.015;for(let i=0;i<50;i++)air.step(.1,(_c,q)=>{v-=q;dew+=q;});
 const e=air.stats(v);assert(dew>0&&e.transported>0&&Math.abs(e.error)<1e-12);assert(c.every(c=>c.airWater>=0&&c.airHumidity>=0&&c.airHumidity<=1));air.validate(v);
});
test("pond layers exchange heat and oxygen without losing matter; wind changes mixing",()=>{
 const p=createPondColumn(1,12,8);p.add(.2,26,7);p.remove(.07);const warm=p.stats();assert(warm.surfaceTemp>warm.deepTemp);
 const opts={airTemp:28,light:1,wind:.05,ice:0,bedTemp:10};for(let i=0;i<100;i++){p.heat(.2,opts);p.oxygenStep(.2,{light:.5,wind:.05,ice:0,production:.02,respiration:.08,aeration:.02,saturation:8});}
 let a=p.stats();assert(a.surfaceTemp>a.deepTemp&&a.deepOxygen<a.surfaceOxygen);assert(Math.abs(a.heatError)<1e-5&&Math.abs(a.oxygenError)<1e-10);
 const cool=p.coolSurface(1e9);assert(cool>0&&p.stats().surfaceTemp<1e-12);p.remove(.1);p.add(.1,0,0);a=p.stats();assert(Math.abs(a.heatError)<1e-5&&Math.abs(a.oxygenError)<1e-10);
 const calm=createPondColumn(1,12,8),windy=createPondColumn(1,12,8);calm.add(.2,26);windy.add(.2,26);for(let i=0;i<20;i++){calm.heat(.2,{...opts,wind:0});windy.heat(.2,{...opts,wind:1});}assert(windy.stats().mixed>calm.stats().mixed);
});
test("seasonal water cycle conserves linked water, nitrogen, sediment, vapor and pond ledgers",()=>{
 const w=createIslandWorld({seed:8212});let peakGround=0,peakDew=0,maxWater=0,maxN=0,maxSed=0,maxVapor=0,maxHeat=0,maxO2=0,maxIce=0,peakLayer=0;
 for(let i=0;i<105;i++){
  if(i===0)w.configure({season:"summer",weather:"rain",intensity:"strong",time:"day"},{immediate:true});
  if(i===25)w.configure({weather:"clear",time:"day"},{immediate:true});
  if(i===51)w.configure({season:"winter",weather:"snow",time:"night"},{immediate:true});
  if(i===83)w.configure({season:"spring",weather:"rain",time:"day"},{immediate:true});
  for(let j=0;j<30;j++)w.advance(1/30);
  const e=w.snapshot().ecology,q=e.waterQuality;peakGround=Math.max(peakGround,e.groundwater.volume);peakDew=Math.max(peakDew,e.vaporField.dew);maxWater=Math.max(maxWater,Math.abs(e.waterError));maxN=Math.max(maxN,Math.abs(e.nError));maxSed=Math.max(maxSed,Math.abs(e.sedimentError));maxVapor=Math.max(maxVapor,Math.abs(e.vaporField.error));maxHeat=Math.max(maxHeat,Math.abs(q.heatError));maxO2=Math.max(maxO2,Math.abs(q.oxygenError));maxIce=Math.max(maxIce,e.iceCover);peakLayer=Math.max(peakLayer,Math.abs(q.surfaceTemp-q.deepTemp));
  assert(q.surfaceTemp>=-1e-8&&q.deepTemp>=-1e-8&&q.surfaceOxygen>=-1e-8&&q.deepOxygen>=-1e-8);assert(Math.abs(q.volume-e.pondLiquid)<1e-8);
 }
 const e=w.snapshot().ecology;assert(peakGround>0&&peakDew>0&&e.groundwater.vadose.rootIn>0&&e.groundwater.vadose.volume>0&&e.vaporField.transported>0&&Math.abs(e.groundwater.vadose.budget.error)<1e-8);// The short winter follows warm water. Sublimation, direct snowfall and latent heat constrain the frozen fraction; do not prescribe 10% ice.
 assert(maxIce>0&&maxIce<=1&&peakLayer>.1);
 assert(maxWater<1e-8&&maxN<1e-8&&maxSed<1e-8&&maxVapor<1e-8&&maxHeat<.02&&maxO2<1e-8);
 console.log("Water cycle",{peakGround,peakDew,maxWater,maxN,maxSed,maxVapor,maxHeat,maxO2,maxIce,peakLayer,baseflow:e.groundwater.baseflow,leakage:e.groundwater.leakage,capillary:e.groundwater.capillary});
 const cp=w.saveState(),resume=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.equal(cp.version,19);for(let i=0;i<90;i++){w.advance(1/30);resume.advance(1/30);}assert.deepEqual(resume.saveState().hydrology,w.saveState().hydrology);
});
test("storm water enters vadose storage and drains after surface drying, without forced aquifer recharge",()=>{
 const w=createIslandWorld({seed:100});let wetVolume=0,peak=0,wetVadose=0,wetSurface=0;
 for(let t=0;t<240;t++){if(t===0)w.configure({season:"summer",weather:"storm",intensity:"strong",time:"day"},{immediate:true});if(t===75)w.configure({weather:"clear",intensity:"strong"},{immediate:true});if(t>75&&t%10===0)w.intervene("heat",[pond.x,pond.z],1);for(let i=0;i<30;i++)w.advance(1/30);const e=w.snapshot().ecology;peak=Math.max(peak,e.groundwater.volume);if(t===74){wetVolume=e.groundwater.volume;wetVadose=e.groundwater.vadose.volume;wetSurface=e.wetland.inundatedAreaM2;}}
 const e=w.snapshot().ecology;const g=e.groundwater;
 // In this initially empty vadose profile a short storm need not recharge
 // the water table. Water keeps entering unsaturated pores after the visible
 // surface dries. The independently sustained-wetting fixture above requires
 // table recharge, root return, seepage and baseflow at known wet conditions.
 console.log("Storm aquifer",{wetVolume,peak,final:g.volume,wetVadose,finalVadose:g.vadose.volume,wetSurface,drySurface:e.wetland.inundatedAreaM2,recharge:g.recharge,capillary:g.capillary,discharge:g.discharge,leakage:g.leakage});
 assert(wetVadose>wetVolume&&wetSurface>0&&g.vadose.volume>wetVadose&&e.wetland.inundatedAreaM2<wetSurface&&g.vadose.rootIn>0&&g.discharge>0&&g.capillary>0&&g.leakage>0);assert(Math.abs(g.vadose.budget.error)<1e-8);assert(Math.abs(g.budget.error)<1e-8);assert(e.waterQuality.carbon.baseflow===0||e.groundwater.baseflow>0);assert(e.landWaterCarbon>0&&Math.abs(e.waterQuality.carbon.error)<1e-8&&Math.abs(e.carbon.error)<1e-8);console.log("Baseflow carbon",e.waterQuality.carbon.baseflow);assert(Math.abs(e.waterError)<1e-8&&Math.abs(e.nError)<1e-8);const broken=w.saveState();delete broken.hydrology.column;assert.throws(()=>createIslandWorld({seed:broken.seed,checkpoint:broken}),/water cycle ledgers/);
});
