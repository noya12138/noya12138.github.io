import test from "node:test";import assert from "node:assert/strict";
import {canopyRadiationBudget,radiationBudget,solarPosition,ENV,evaporationLimit,createAirHeat} from "../js/island-environment.js";
import {WORLD} from "../js/island-core.js";
import {createLandHeat,VAPORIZATION} from "../js/island-transport.js";
import {createIslandWorld} from "../js/island-world.js";
const near=(a,b,e=1e-8)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`);
test("one shortwave budget and opposing internal longwave exchange",()=>{
 const sun=solarPosition({year:2026,month:6,day:21,phase:.5}),r=radiationBudget(sun,{airTemp:20,surfaceTemp:25,humidity:.5}),incident=r.direct+r.diffuse;
 for(const cover of [0,.2,.8,1]){const x=canopyRadiationBudget({incident,intercepted:incident*cover,cover,albedo:.2,skyEmissivity:r.skyEmissivity,airTemp:20,surfaceTemp:25,groundSkyLongwave:r.longwave});near(x.groundSW+x.canopySW+x.reflected,incident);near(x.groundLW+x.canopyLW,x.skyLW);assert(x.reflected>=0&&x.groundSW>=0&&x.canopySW>=0);}
 const bare=canopyRadiationBudget({incident,intercepted:0,cover:0,albedo:.2,skyEmissivity:r.skyEmissivity,airTemp:20,surfaceTemp:25,groundSkyLongwave:r.longwave});near(bare.groundSW,r.shortwave);near(bare.groundLW,r.longwave);near(bare.canopySW,0);near(bare.canopyLW,0);
 const env={airTemp:20,surfaceTemp:20,humidity:.5,wind:2,netRadiation:0};near(evaporationLimit({...env,aeroFraction:0},WORLD.fieldArea,1).volume,0);assert(evaporationLimit({...env,aeroFraction:1},WORLD.fieldArea,1).volume>0);
});
test("leaf latent and radiation balance through paired air exchange, not through root or surface heat",()=>{
 const c={pondCell:false,neighbors:[],soilV:.02,surfaceV:0,snowV:0,iceV:0,groundV:0,vadoseV:0,moisture:.5,wind:0,airTemp:13,temp:13,shortwaveWm2:0,longwaveWm2:0,canopyShortwaveWm2:0,canopyLongwaveWm2:0,windX:0,windZ:0,buildingHeat:0,thermal:0},h=createLandHeat([c]),air=createAirHeat([c]),e=h.stats().energy;
 c.canopySolarPending=12000;c.canopyLongwavePending=-2000;c.canopyLatentPending=4000;h.step(.2);air.step();
 near(h.stats().energy,e,.001);near(h.stats().canopy.sensible,6000);near(air.stats(h.stats().exchange.air).landPairError,0,.001);near(h.stats().canopy.error,0,.001);
 assert(c.airTemp>13);near(c.surfaceTemp,13);near(c.soilTemp,13);
});
test("world canopy evaporation is exactly the plant transpiration latent debit and survives checkpoint replay",()=>{
 const w=createIslandWorld({seed:2711});let r;try{w.configure({season:"summer",weather:"clear",time:"day"},{immediate:true});for(let i=0;i<180;i++)w.advance(1/30);
 const s=w.snapshot(),e=s.ecology,c=e.landHeat.canopy,fields=w.saveState().field;assert(e.plantTranspired>0&&c.latent>0&&c.solar>0);
 near(c.latent+c.pendingLatent,e.plantTranspired*VAPORIZATION,.02);near(c.error,0,.02);assert(s.core.audit.ok&&"canopyEnergy" in s.core.audit.accounts);
 for(const q of fields.filter(q=>!q.pondCell&&q.canopyIncident>0))near(q.shortwaveWm2+q.canopyShortwaveWm2+q.canopyReflectedWm2,q.canopyIncident,1e-7);
 const cp=w.saveState();r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());assert(w.snapshot().core.audit.ok);
 }finally{w.dispose();r?.dispose();}
});
