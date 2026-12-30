import test from "node:test";import assert from "node:assert/strict";
import {manualPrecipitationMmHr,precipitationVolumeRate,precipitationDepthMm,precipitationIntensityMmHr,RAIN_DEPTH_PER_ACTIVE_SECOND} from "../js/island-cloud-cycle.js";
import {WORLD} from "../js/island-core.js";
import {rootGasState,rootVentilation,rootFloodStress,faunaHabitat,faunaResourceFit} from "../js/island-stress.js";
import {createSoilChemistry} from "../js/island-chemistry.js";
import {herbEnvironment,initHerbViability,updateHerbViability} from "../js/island-habitat.js";
import {PLANTS} from "../js/island-systems.js";
const near=(a,b,e=1e-9)=>assert(Math.abs(a-b)<e,`${a} != ${b}`);
test("manual rain rates have calendar units, intensity classes and moving bands",()=>{
 const w={rain:.9,snow:0,cloud:.95,storm:0},snow={rain:0,snow:.9,cloud:.95,storm:0},clear={cloud:.05};
 assert(manualPrecipitationMmHr(w,1,"light")<2.53);
 assert(manualPrecipitationMmHr(w,1,"moderate")>2.5&&manualPrecipitationMmHr(w,1,"moderate")<7.6);
 assert(manualPrecipitationMmHr(w,1,"strong")>7.6&&manualPrecipitationMmHr(w,1,"strong")<13);
 assert(manualPrecipitationMmHr(snow,1,"strong")<3.3);
 assert.equal(manualPrecipitationMmHr(clear,1,"strong"),0);
 assert(manualPrecipitationMmHr(w,0,"strong")<1);
 assert(manualPrecipitationMmHr(clear,1,"strong",1)>7.6);
 const mean=Array.from({length:1000},(_,i)=>manualPrecipitationMmHr(w,.5+.5*Math.sin(i*Math.PI*2/1000),"strong")).reduce((a,b)=>a+b,0)/1000;
 assert(mean*24<100&&mean*24>10);
 near(precipitationDepthMm(precipitationVolumeRate(5)*WORLD.activeSecondsPerDay,1),120);
 near(precipitationIntensityMmHr(precipitationVolumeRate(5)/(WORLD.fieldArea*RAIN_DEPTH_PER_ACTIVE_SECOND)),5);
});
test("water-filled pore space limits oxygen exchange; draining restores availability without invented oxygen",()=>{
 const c={p:[0,0],pondCell:false,grassHabitat:1,grassRoot:.004,microbeC:.004,nMass:.02,soilTemp:18,moisture:.44,water:0,ice:0,compaction:.1,rootOxygen:.8,surfaceV:0,soilV:.05};
 const s=createSoilChemistry([c],{phosphorus:()=>({total:0}),addPhosphate:()=>{}});s.initialize();
 const a=rootGasState(c);c.moisture=c.soilSaturation=.99;c.water=1;
 const b=rootGasState(c);assert(b.capacity<a.capacity/10&&b.relativeDiffusion<a.relativeDiffusion/100);
 for(let i=0;i<150;i++)s.step(c,.2);const wetO=c.rootOxygen,wet=s.stats();assert(wetO<.15&&wet.oxygenOut>0);near(wet.oxygenError,0,1e-7);
 c.soilSaturation=c.moisture=.44;c.water=0;for(let i=0;i<150;i++)s.step(c,.2);assert(c.rootOxygen>wetO+.15);near(s.stats().oxygenError,0,1e-7);
});
test("wetland plant ventilation, waterlogging stress and recovery differ from dry-adapted plants without reviving dead stock",()=>{
 const marsh=PLANTS.marsh,dry=PLANTS.dryland,env={water:1,moisture:.99,oxygen:.04,light:.5,temp:20,compaction:.1,flood:.95,hydroperiod:.8};
 const a=herbEnvironment(marsh,env),b=herbEnvironment(dry,env);assert(a.rootAeration>b.rootAeration+.3&&a.soak<b.soak&&a.stress<b.stress);
 const drained=herbEnvironment(dry,{...env,moisture:.4,water:.6,oxygen:.8,flood:0,hydroperiod:.2});assert(drained.rootAeration>b.rootAeration&&drained.stress<b.stress);
 const d=herbEnvironment(dry,{...env,water:.12,moisture:.25,oxygen:.8,flood:0,hydroperiod:0}),m=herbEnvironment(marsh,{...env,water:.12,moisture:.25,oxygen:.8,flood:0,hydroperiod:0});assert(d.moistureFit>m.moistureFit&&m.dry>d.dry);
 const p={leaf:.02,root:.02,stem:.01,reserve:.005,fruit:0},v=initHerbViability(p);updateHerbViability(v,p,30,dry,b);const prior=v.criticalDays;updateHerbViability(v,p,30,dry,drained);assert(v.criticalDays<=prior);near(p.root,.02);
});
test("terrestrial prey avoid deep flooded cells; shoreline guild favors shallow wet refuge with finite food",()=>{
 const a={soilTemp:20,moisture:.67,rootOxygen:.8,surfaceDepth:0,agedLeafC:.02,fungalC:.005,detritivoreC:.002},flood={...a,moisture:.99,rootOxygen:.1,surfaceDepth:.04},shore={...a,moisture:.90,rootOxygen:.4,surfaceDepth:.006};
 assert(faunaHabitat(a,"detritivoreC")>faunaHabitat(flood,"detritivoreC"));assert(faunaHabitat(shore,"shoreC")>faunaHabitat(flood,"shoreC"));assert(faunaResourceFit(a,"detritivoreC")>faunaResourceFit({...a,agedLeafC:0,fungalC:0},"detritivoreC"));
});
