import test from "node:test";
import assert from "node:assert/strict";
import {WORLD,CALENDAR_RATE} from "../js/island-core.js";
import {SOIL_THERMAL,landHeatCapacity,rootConductance,equilibrateSurfacePhase,createLandHeat,FUSION,landEnthalpy,changeLandWater,surfaceCapacity,rootCapacity,equilibratePorePhase,WATER_CP,ICE_CP,soilLiquid,groundLiquid} from "../js/island-transport.js";
const near=(a,b,t=1e-8)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
test("soil layers use SI volume, Fourier conduction and snow thermal resistance",()=>{
 const a=WORLD.fieldArea*WORLD.lengthMeters**2,cv=SOIL_THERMAL.volumetricHeatCapacity;
 near(landHeatCapacity.surface*WORLD.thermalJ,a*.15*cv);
 near(landHeatCapacity.root*WORLD.thermalJ,a*.60*cv);
 const q=rootConductance({moisture:1})*WORLD.thermalJ/CALENDAR_RATE/a;
 near(q,1.5/.375);
 assert(rootConductance({moisture:.1})<rootConductance({moisture:1}));
 assert(rootConductance({moisture:1,snowV:.005})<rootConductance({moisture:1}));
});
test("pure-water surface phase equivalence conserves mass and enthalpy at zero Celsius",()=>{

 for(const t of [-12,-.1,0,.1,12]){
  const c={surfaceTemp:t,surfaceV:.001,snowV:.001,iceV:.001};
  const enthalpy=()=>surfaceCapacity(c)*c.surfaceTemp-FUSION*(c.snowV+c.iceV);
  const before=enthalpy();const q=equilibrateSurfacePhase(c);
  near(c.surfaceV+c.snowV+c.iceV,.003);near(enthalpy(),before,1e-6);near(q,FUSION*(c.snowV+c.iceV-.002),1e-6);
  if(t!==0)near(c.surfaceTemp,0);assert(c.surfaceV>=0&&c.iceV>=0&&c.snowV>=0);
 }
});
test("insufficient ice or water leaves remaining sensible heat rather than invented mass",()=>{
 const c={surfaceTemp:20,surfaceV:0,snowV:.000001,iceV:0};
 const q=equilibrateSurfacePhase(c);
 near(q,-FUSION*.000001);assert(c.surfaceTemp>0);near(c.surfaceV,.000001);near(c.snowV,0);
 const d={surfaceTemp:-20,surfaceV:.000001,snowV:0,iceV:0};
 near(equilibrateSurfacePhase(d),FUSION*.000001);assert(d.surfaceTemp<0);near(d.iceV,.000001);near(d.surfaceV,0);
});
test("legacy thermal-state migration preserves temperatures and historical residual explicitly",()=>{
 const c={surfaceTemp:13,soilTemp:13,temp:13,pondCell:false,neighbors:[],airTemp:13,moisture:.5};
 const h=createLandHeat([c]);c.surfaceTemp=20;c.soilTemp=9;
 const old={initial:450000*20+900000*9-123,exchange:{air:100,solar:23,longwave:0,building:0,intervention:0,latent:0},peakError:0};
 h.restoreState(old);near(h.stats().error,0,1e-7);assert(h.stats().capacityRebase<0);assert.equal(c.surfaceTemp,20);assert.equal(c.soilTemp,9);
 const s=h.saveState();h.restoreState(s);assert.deepEqual(h.saveState(),s);
});

import {surfaceDeposition} from "../js/island-environment.js";
test("dew follows cold surface, not supersaturated air, and is rate/energy limited",()=>{
 const params={airTemp:17,surfaceTemp:65,humidity:1,wind:8,capacity:landHeatCapacity.surface};
 assert.equal(surfaceDeposition(params,.36,.2).volume,0);
 assert.equal(surfaceDeposition({...params,surfaceTemp:17},.36,.2).volume,0);
 const cold=surfaceDeposition({...params,surfaceTemp:10},.36,.2);
 assert(cold.volume>0&&cold.volume*2.45e9<=landHeatCapacity.surface*7);
 assert.equal(surfaceDeposition({...params,surfaceTemp:10,humidity:.1},.36,.2).volume,0);
 const frost=surfaceDeposition({...params,airTemp:-3,surfaceTemp:-6},.36,.2);
 assert(frost.frozen&&frost.volume>0);
});

test("sensible enthalpy travels with liquid, including simultaneous donor debits and mixed credits",()=>{
 const make=t=>({surfaceTemp:t,soilTemp:t,surfaceV:.002,soilV:.01,groundV:.001,snowV:0,iceV:0,soilIceV:0,groundIceV:0,advectivePending:0,pondCell:false});
 const a=make(10),b=make(30),c=make(20);
 const before=landEnthalpy(a)+landEnthalpy(b)+landEnthalpy(c),capacity=surfaceCapacity(b),old=b.surfaceTemp,q=.001;
 changeLandWater(a,"surfaceV",-q);changeLandWater(b,"surfaceV",q,10);
 near(a.surfaceTemp,10);near(b.surfaceTemp,(capacity*old+WATER_CP*q*10)/(capacity+WATER_CP*q));
 const t=b.surfaceTemp;changeLandWater(b,"surfaceV",-q);changeLandWater(c,"soilV",q,t);
 near(landEnthalpy(a)+landEnthalpy(b)+landEnthalpy(c),before,1e-6);
 near(a.advectivePending+b.advectivePending+c.advectivePending,0,1e-9);
 assert(c.soilTemp>=20&&c.soilTemp<=t);assert.throws(()=>changeLandWater(a,"surfaceV",-.1),/Invalid water transfer/);
});
test("pore ice conserves total soil/groundwater and enthalpy while limiting liquid availability",()=>{
 const c={surfaceTemp:0,soilTemp:-8,surfaceV:0,soilV:.01,groundV:.01,soilIceV:0,groundIceV:0,snowV:0,iceV:0};
 const h=landEnthalpy(c);equilibratePorePhase(c);near(landEnthalpy(c),h,1e-6);
 assert(c.soilIceV>0&&c.groundIceV>0);near(c.soilTemp,SOIL_THERMAL.poreFreezingC);
 near(soilLiquid(c)+c.soilIceV,.01);near(groundLiquid(c)+c.groundIceV,.01);
 c.soilTemp=25;const warm=landEnthalpy(c);equilibratePorePhase(c);near(landEnthalpy(c),warm,1e-6);assert(c.soilIceV+c.groundIceV===0);assert(c.soilTemp>0);
});
test("snow transfer preserves sensible and latent energy with a negative enthalpy input",()=>{
 const c={surfaceTemp:10,soilTemp:10,surfaceV:0,soilV:0,groundV:0,snowV:0,iceV:0,advectivePending:0};
 const h=landEnthalpy(c),q=.001;near(changeLandWater(c,"snowV",q,-5),q*(-5*ICE_CP-FUSION),1e-6);
 near(landEnthalpy(c)-h,c.advectivePending,1e-6);
 const before=landEnthalpy(c);equilibrateSurfacePhase(c);near(landEnthalpy(c),before,1e-6);assert(c.surfaceV>0);
});
