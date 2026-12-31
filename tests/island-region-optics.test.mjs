import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {initialResidentApparel,stepResidentApparel,apparelConductance,validResidentApparel} from "../js/island-regional-apparel.js";
import {createRegionalResidentVisual} from "../js/island-region-people-detail.js";
import {cloudOpticalDepth,meanCloudTransmission,aggregateAtmosphericTiles,precipitationParticle,verifiedWaterDisturbances,roofDrainSchedules,roofDrainParticles,waterOptics,beerLambert,fresnelSchlick,lunarGeometry,lightingOptics} from "../js/island-region-optics.js";
import {regionWeather,REGION_DEFAULTS} from "../js/island-region-weather.js";
const arr=a=>Float32Array.from(a);
test("clothing hysteresis, thermal conductance, finite exposure and drying",()=>{
 const warm=stepResidentApparel(initialResidentApparel(),0,{airTemp:27,exposed:false});assert(warm.shortSleeves&&warm.hat&&!warm.coat);
 const cold=stepResidentApparel(initialResidentApparel(),0,{airTemp:2,exposed:false,rainMMH:3});assert(cold.coat&&cold.scarf&&cold.hat&&cold.umbrellaPacked);
 const p=stepResidentApparel(cold,3600,{airTemp:2,exposed:true,rainMMH:5,windSpeed:5,solarAltitude:-20}),q=stepResidentApparel({...cold,umbrellaPacked:false},3600,{airTemp:2,exposed:true,rainMMH:5,windSpeed:5,solarAltitude:-20});
 assert(p.umbrella&&p.lantern&&p.wetness>0&&p.wetness<q.wetness);assert(validResidentApparel(p));
 const wind=stepResidentApparel(p,20,{airTemp:22,exposed:true,rainMMH:5,windSpeed:14});assert(!wind.umbrella&&wind.coat); // no magically changed coat while outdoors
 assert(apparelConductance(cold,{exposed:true,windSpeed:2})<apparelConductance(warm,{exposed:true,windSpeed:2}));
 assert(apparelConductance(q,{exposed:true,windSpeed:5})>apparelConductance(cold,{exposed:true,windSpeed:5}));
 const dry=stepResidentApparel(q,7200,{airTemp:23,exposed:false,rainMMH:5});assert(dry.wetness<q.wetness);
});
test("articulated residents vanish only within actual building footprint and retain apparel state",()=>{
 const scene=new THREE.Scene(),agent={id:"resident-2",kind:"resident",cell:0,home:0,energy:1,apparel:initialResidentApparel()},terrain={buildings:[{cell:0,x:0,z:0,width:6,depth:7}]};
 const v=createRegionalResidentVisual(scene,agent,terrain),weather={regionalTemp:15,solar:{altitudeDeg:10},windSpeed:2},s={weather,intervalSeconds:60,temp:arr([15,15]),precipLiquid:arr([0,0]),precipIce:arr([0,0])};
 v.pose({x:0,y:4,z:0,alive:true,yaw:0,walking:true,distance:1},agent,s);assert(!v.group.visible);
 v.pose({x:3.1,y:4,z:0,alive:true,yaw:0,walking:true,distance:1},{...agent,cell:1},s);assert(v.group.visible);assert(v.group.children.length>0);
 v.pose({x:4,y:4,z:0,alive:false,yaw:0,walking:false},agent,s);assert(!v.group.visible);v.dispose();assert(!scene.children.includes(v.group));
});
test("visible cloud optical thickness responds to liquid and ice water path",()=>{
 assert.equal(cloudOpticalDepth(0),0);assert(cloudOpticalDepth(.1)>cloudOpticalDepth(.01));assert(cloudOpticalDepth(.1,1)<cloudOpticalDepth(.1,0));
 assert.equal(meanCloudTransmission({cloud:arr([0,0,0])}),1);assert(meanCloudTransmission({cloud:arr([.03,.08])})<.05);
});
test("precipitation animation originates from measured columns, lands in actual receiving cell",()=>{
 const t={count:4,width:2,height:2,cellGrid:Int32Array.from([0,1,2,3])};
 const s={cloud:arr([.1,0,0,.02]),cloudIce:arr([0,0,0,.02]),precipLiquid:arr([.05,0,0,0]),precipIce:arr([0,0,0,.03]),weather:{windX:3,windZ:2},cloudBaseM:arr([800,800,800,800])};
 const tile=[...aggregateAtmosphericTiles(t,s).values()][0];assert.equal(tile.rainCells.length,1);assert.equal(tile.snowCells.length,1);assert.equal(tile.n,4);
 const p=precipitationParticle(tile,false,5,63,60,()=>10),q=precipitationParticle(tile,true,6,63,60,()=>10);
 assert(p.landingX<0&&p.landingZ<0&&q.landingX>0&&q.landingZ>0);assert(p.y>=10&&p.y<=70);assert.deepEqual(p,precipitationParticle(tile,false,5,63,60,()=>10));assert.notDeepEqual(p,precipitationParticle(tile,false,5,263,60,()=>10));
 const dry={...tile,snowCells:[],rainCells:[]};assert.equal(precipitationParticle(dry,true,0,0,60,()=>0),null);
});
test("partitioned extinction, Fresnel and ice damping respond to optical stocks",()=>{
 const plain=waterOptics(),murky=waterOptics({turbidity:1,algae:.02,doc:.03,wind:6}),frozen=waterOptics({wind:8,ice:1});
 assert(beerLambert(plain.extinction,3)[1]<beerLambert(plain.extinction,.3)[1]);
 assert(beerLambert(murky.extinction,.3)[1]<beerLambert(plain.extinction,.3)[1]);
 assert(fresnelSchlick(.1)>fresnelSchlick(1)&&Math.abs(fresnelSchlick(1)-.02037)<1e-4);
 assert.equal(frozen.waveSlope,0);assert(murky.waveSlope>plain.waveSlope);
});
test("directional lighting respects solar horizon, cloud attenuation and lunar phase",()=>{
 const day=regionWeather(0,{...REGION_DEFAULTS,time:"day",weather:"clear"}),night=regionWeather(0,{...REGION_DEFAULTS,time:"night",weather:"clear"});
 const lit=lightingOptics(day,{transmission:1}),overcast=lightingOptics(day,{transmission:.1}),dark=lightingOptics(night,{transmission:1});
 assert(lit.direct>0&&overcast.direct<lit.direct&&dark.direct===0&&lit.diffuse>dark.diffuse);
 const m=lunarGeometry(day.calendar,day.calendar.phase,day.solar);assert(m.illumination>=0&&m.illumination<=1&&Math.abs(Math.hypot(...m.vector)-1)<1e-12);
});


test("contact ripples are tied to accepted liquid crossing and autonomous duck paths",()=>{
 const t={width:2,height:2,count:4,elevation:arr([0,0,0,0]),ids:Int32Array.from([0,1,2,3])},q={water:arr([.5,.5,.5,0]),ice:arr([0,0,0,0])};
 const a={id:"duck-1",kind:"duck",alive:true,swimming:true,x:-.5,y:.5,z:-.5,distanceMeters:0},b={...a,x:.5,distanceMeters:1,motionSeconds:2,trail:[[-.5,.5,-.5],[.5,.5,-.5]]};
 const sample={playing:true,seconds:2,f:.7,from:{time:10,agents:[a]},to:{time:12,agents:[b],items:[{id:2,radius:.02,held:false,trace:[[.3,-.5,.9,.5],[.7,-.5,.3,.5]]}]}};
 const ripples=verifiedWaterDisturbances(t,q,sample,11.4);
 assert(ripples.some(r=>r[1]>.1));assert(ripples.some(r=>r[1]<-.1));assert.equal(verifiedWaterDisturbances(t,{...q,water:arr([0,0,0,0])},sample,11.4).length,0);assert.equal(verifiedWaterDisturbances(t,q,{...sample,playing:false},11.4).length,0);
});


test("roof discharge is finite and local to actual accepted outlet; tiny flow cannot hang",()=>{
 const t={width:10,height:10,count:1,cellGrid:Int32Array.from([94]),elevation:arr([0]),buildings:[{cell:0,x:0,z:0,width:6,depth:7,height:5}]};
 const q={time:60,intervalSeconds:60,water:arr([0]),ice:arr([0]),buildingStates:[{id:0,cell:0,baseElevation:0,tiltX:0,tiltZ:0,drainFlows:[{cell:0,kg:2}]}]};
 const {schedules}=roofDrainSchedules(t,q);assert.equal(schedules.length,1);assert(roofDrainParticles(schedules[0],58).length>0);assert.equal(roofDrainParticles(schedules[0],65).length,0);
 const tiny=roofDrainSchedules(t,{...q,buildingStates:[{...q.buildingStates[0],drainFlows:[{cell:0,kg:.00000001}]}]});assert.equal(roofDrainParticles(tiny.schedules[0],58).length,0);
 assert.equal(roofDrainSchedules(t,{...q,buildingStates:[{...q.buildingStates[0],drainFlows:[],drainKg:7}]}).schedules.length,0); // no fake allocation to candidate exits
});

import {cloudPuffOpacity} from "../js/island-region-optics.js";
test("one physical cloud column does not duplicate opacity across its eight geometric puffs",()=>{for(const tau of [.01,.1,1,3,10]){const alpha=cloudPuffOpacity(tau,8);const total=1-(1-alpha)**8;assert(Math.abs(total-(-Math.expm1(-tau)*.55))<1e-12);assert(alpha<=.10);}});
