import test from "node:test";
import assert from "node:assert/strict";
import {beamProperties,beamAirStep,mechanicalEnergy} from "../js/island-mechanics.js";
const beam=beamProperties({length:5,radius:.12,youngModulus:8e9,density:520,crownMass:10,dragArea:6,dampingRatio:.12});
const check=(a,b,t=1e-8)=>assert(Math.abs(a-b)<=t,JSON.stringify({a,b,t}));
test("cantilever stiffness follows EI/L³, natural frequency varies with geometry",()=>{
 const b=beamProperties({length:5,radius:.24,youngModulus:8e9,density:520,crownMass:10,dragArea:6,dampingRatio:.12});check(b.stiffness/beam.stiffness,16);assert(b.frequencyHz>beam.frequencyHz);assert(beam.stiffness>0);
});
test("closed air-beam system converts drag and material losses into heat",()=>{
 let s={x:[0,0],v:[0,0],wind:[6,3]},heat=0,ground=[0,0],M=90;const initial=mechanicalEnergy(s,beam,M),mom=s.wind.map(v=>v*M);
 for(let i=0;i<6000;i++){const q=beamAirStep(s,beam,{airMass:M,dt:1/60});assert(q.dragHeat>=0&&q.materialHeat>=0);check(q.residual,0,1e-9);s=q;heat+=q.heat;ground=ground.map((v,j)=>v+q.groundImpulse[j]);}
 check(mechanicalEnergy(s,beam,M)+heat,initial,1e-7);for(let j=0;j<2;j++)check(beam.mass*s.v[j]+M*s.wind[j]+ground[j],mom[j],1e-8);assert(heat>0);
});
test("unforced undamped oscillator preserves mechanical energy and does not need a visual sine",()=>{
 const b={...beam,damping:0,dragArea:0};let s={x:[.02,0],v:[0,.01],wind:[0,0]},M=90;const initial=mechanicalEnergy(s,b,M);for(let i=0;i<3000;i++)s=beamAirStep(s,b,{airMass:M,dt:1/60});check(mechanicalEnergy(s,b,M),initial,1e-9);check(s.heat,0);
});
test("constant wind work is bounded by actual parcel kinetic energy and stiffness yields displacement",()=>{
 const state={x:[0,0],v:[0,0],wind:[10,0]},M=1000;
 const q=beamAirStep(state,beam,{airMass:M,dt:.1});assert(q.x[0]>0&&q.wind[0]<10);assert(q.rootStressPa>0);assert(q.smallDeflection);check(q.after+q.heat,q.before,1e-8);
 const calm=beamAirStep({x:[0,0],v:[0,0],wind:[0,0]},beam,{airMass:M,dt:.1});check(calm.heat,0);check(calm.after,0);
});
