import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {ENV,solarPosition,solarIrradiance,solarShadowOffset,radiationBudget} from "../js/island-environment.js";
import {lightingOptics,directionalShadowFit} from "../js/island-optics.js";
import {createIslandWorld} from "../js/island-world.js";
const cal=(month,day,phase)=>({year:0,month,day,phase});
const close=(a,b,eps=1e-9)=>assert(Math.abs(a-b)<=eps,`${a} != ${b}`);
test("same civil noon has actual solstice altitude, day length, irradiance and shadow lengths",()=>{
 const summer=solarPosition(cal(6,21,.5)),winter=solarPosition(cal(12,21,.5));
 assert(summer.altitudeDeg>71&&summer.altitudeDeg<73);assert(winter.altitudeDeg>23&&winter.altitudeDeg<26);
 assert(summer.dayLength*24>15&&summer.dayLength*24<15.5);assert(winter.dayLength*24>8.9&&winter.dayLength*24<9.4);
 close(Math.hypot(...summer.vector),1);close(Math.hypot(...winter.vector),1);
 const ds=solarShadowOffset(summer),dw=solarShadowOffset(winter);assert(ds[1]<0&&dw[1]<0);assert(Math.hypot(...dw)>5*Math.hypot(...ds));
 const s=solarIrradiance(summer),w=solarIrradiance(winter);assert(s.horizontal>2.3*w.horizontal&&s.directNormal>w.directNormal);
 assert(summer.geometricDayLength<summer.dayLength&&winter.geometricDayLength<winter.dayLength);
 console.log("solstice geometry",{summerAltitude:summer.altitudeDeg,winterAltitude:winter.altitudeDeg,summerHours:summer.dayLength*24,winterHours:winter.dayLength*24,summerShadowM:Math.hypot(...ds),winterShadowM:Math.hypot(...dw),summerWm2:s.horizontal,winterWm2:w.horizontal});
});
test("morning east, afternoon west, seasonal sunrise and geometric darkness are physically distinct",()=>{
 for(const [m,d] of [[6,21],[12,21]]){
  const morning=solarPosition(cal(m,d,.375)),noon=solarPosition(cal(m,d,.5)),afternoon=solarPosition(cal(m,d,.625)),night=solarPosition(cal(m,d,.05));
  assert(morning.vector[0]>0&&afternoon.vector[0]<0&&morning.altitudeDeg<noon.altitudeDeg&&afternoon.altitudeDeg<noon.altitudeDeg);
  assert(solarShadowOffset(morning)[0]<0&&solarShadowOffset(afternoon)[0]>0);
  close(morning.dayLength,noon.dayLength);close(afternoon.dayLength,noon.dayLength);
  assert(night.vector[1]<0&&solarShadowOffset(night)===null);assert.equal(solarIrradiance(night).directNormal,0);
  const rising=solarPosition(cal(m,d,noon.sunrisePhase));assert(rising.altitudeDeg>-1.3&&rising.altitudeDeg<-.3);
 }
 const summer=solarPosition(cal(6,21,.25)),winter=solarPosition(cal(12,21,.25));assert(summer.altitudeDeg>0&&winter.altitudeDeg<0);
});
test("thermal radiation and scene directional/diffuse inputs use the same measured sky and incidence",()=>{
 const s=solarPosition(cal(12,21,.5)),mu=s.vector[1],cloud=.38,beam=solarIrradiance(s,{cloud}),lit=lightingOptics({solar:s,cloud,daylight:1}),r=radiationBudget(s,{cloud,albedo:0,normal:[0,1,0]});
 close(lit.directNormalWm2,beam.directNormal);close(lit.diffuseHorizontalWm2,beam.diffuseHorizontal);close(lit.horizontalWm2,r.shortwave);close(r.direct,beam.directNormal*mu);close(r.diffuse,beam.diffuseHorizontal);
 close(lit.direct*ENV.solarConstant/2.7*mu,r.direct);
 const south=radiationBudget(s,{cloud,normal:[0,0,1],albedo:0}),north=radiationBudget(s,{cloud,normal:[0,0,-1],albedo:0});assert(south.direct>0&&north.direct===0);close(south.diffuse,beam.diffuseHorizontal*.5);
 const over=solarIrradiance(s,{cloud:1}),clear=solarIrradiance(s,{cloud:0});assert(over.directNormal<clear.directNormal*.15&&over.diffuseHorizontal>clear.diffuseHorizontal);
 const night=solarPosition(cal(6,21,.05)),dark=lightingOptics({solar:night,cloud:0,night:1});assert.equal(dark.direct,0);assert.equal(dark.horizontalWm2,0);assert(dark.diffuse>0&&dark.diffuse<.15);assert.equal(radiationBudget(night,{normal:[1,0,0]}).shortwave,0);
});
test("actual Three.js orthographic sun shadow camera encloses full island/casters at both solstices and low sun",()=>{
 const points=[];for(const x of [-8.4,8.4])for(const y of [-1.5,5.5])for(const z of [-5.2,5.2])points.push(new THREE.Vector3(x,y,z));
 for(const [m,d,phase] of [[6,21,.5],[12,21,.5],[6,21,.20],[12,21,.34],[6,21,.80],[12,21,.66]]){
  const solar=solarPosition(cal(m,d,phase));assert(solar.vector[1]>0);
  const fit=directionalShadowFit(solar.vector,points,{padding:.95,mapSize:2048}),light=new THREE.DirectionalLight();light.position.fromArray(fit.position);light.target.position.fromArray(fit.target);light.updateMatrixWorld(true);light.target.updateMatrixWorld(true);
  Object.assign(light.shadow.camera,{left:fit.left,right:fit.right,bottom:fit.bottom,top:fit.top,near:fit.near,far:fit.far});light.shadow.camera.updateProjectionMatrix();light.shadow.updateMatrices(light);
  const v=light.position.clone().sub(light.target.position).normalize();assert(v.distanceTo(new THREE.Vector3(...solar.vector))<1e-12);
  for(const p of points){const q=p.clone().project(light.shadow.camera);assert(Math.max(Math.abs(q.x),Math.abs(q.y),Math.abs(q.z))<1,`shadow frustum crop: ${q.toArray()}`);}
  assert(fit.texel>0&&fit.texel<.014);
 }
});
test("actual island calendar/season configuration updates the same solar vector at equal civil time; night removes beam",()=>{
 const w=createIslandWorld({seed:76});try{
  w.configure({season:"summer",time:"auto"},{immediate:true});const a=w.snapshot();w.configure({season:"winter",time:"auto"},{immediate:true});const b=w.snapshot();
  close(a.calendar.phase,b.calendar.phase);close(a.solarPhase,a.calendar.phase);close(b.solarPhase,b.calendar.phase);
  assert(a.solar.altitudeDeg>b.solar.altitudeDeg+25);assert(a.dayLengthNow>b.dayLengthNow+.15);
  for(const s of [a,b]){const expected=solarPosition(s.calendar,s.solarPhase);for(let j=0;j<3;j++)close(expected.vector[j],s.solar.vector[j]);}
  w.configure({time:"night"},{immediate:true});const n=w.snapshot();assert(n.solar.vector[1]<0&&solarShadowOffset(n.solar)===null&&solarIrradiance(n.solar).directNormal===0);
 }finally{w.dispose();}
});
