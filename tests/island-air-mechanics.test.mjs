import test from "node:test";
import assert from "node:assert/strict";
import {makeColumns} from "../js/island-column.js";
import {beamProperties} from "../js/island-mechanics.js";
import {faceGraph} from "../js/island-control-volume.js";
const opts={count:12,mechanics:true,initialTemp:18,humidity:.4,waterDepths:{surface:.004,root:.12},biology:{plantC:.3,litterC:.1,mineralN:.015,mineralP:.002}};
const check=w=>{for(const a of Object.values(w.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-7,Math.abs(a.initial)*1e-12),JSON.stringify(a));assert(w.airMechanics.maxKineticError()<1e-7);w.domainCheck();};
test("mechanical air boundary work and local mass exchanges keep kinetic state physical",()=>{
 const w=makeColumns(opts),f=w.ledger.fields;for(let i=0;i<20;i++){w.advanceBatch(300,{windX:5,windZ:-2,windSpeed:Math.sqrt(29),regionalTemp:19,regionalRH:.45,shortwave:300,longwave:-55});check(w);}
 assert(w.airMechanics.velocity(0)[0]>4);assert(f.airK[0]>0);assert(f.groundPx[0]>0);assert(w.ledger.audit().ports["regional-wind-work"].airK!==0);
});
test("mean wind remap transports actual mass momentum and energy, fills only open upstream",()=>{
 const w=makeColumns(opts),g=faceGraph(4,3);w.airMechanics.regionalWind(60,{windX:2,windZ:.8,renewalSeconds:20});w.airMechanics.advectUniform(g,{dt:.65,windX:1.2,windZ:.4,regionalTemp:8,regionalRH:.9});check(w);const a=w.ledger.audit();assert(a.ports["mean-flow-in"].dryAir>0);assert(a.ports["mean-flow-out"].dryAir<0);assert(w.airTemp(0)<18);
 w.airMechanics.advectUniform(g,{dt:10,windX:6,windZ:0,regionalTemp:4,regionalRH:.8});check(w);for(let i=0;i<12;i++)assert(Math.abs(w.airTemp(i)-4)<1e-8);
});
test("mechanical column checkpoint replay exact with alive vegetation and wind",()=>{
 const w=makeColumns(opts),b=makeColumns(opts),g=faceGraph(4,3),forcing={regionalTemp:19,regionalRH:.5,shortwave:200,longwave:-50,windX:1,windZ:2,windSpeed:Math.sqrt(5)};w.advanceBatch(180,forcing);b.ledger.restore(w.ledger.save());for(const x of [w,b]){x.airMechanics.advectUniform(g,{dt:1,windX:1,windZ:2});x.advanceBatch(180,forcing);check(x);}assert.deepEqual(w.ledger.save(),b.ledger.save());
});

test("tree elastic energy, air momentum and dissipated thermal energy are in one live ledger",()=>{
 const w=makeColumns(opts),b=makeColumns(opts),p=beamProperties({length:4,radius:.08,youngModulus:8e9,density:550,crownMass:3,dragArea:2,dampingRatio:.12}),specs=[{cell:3,properties:p}];w.airMechanics.registerBeams(specs);b.airMechanics.registerBeams(specs);
 w.airMechanics.regionalWind(300,{windX:8,windZ:2});const before=w.ledger.fields.airH[3],result=w.airMechanics.stepBeams(4);assert(result.maxDeflection>0&&result.maxStress>0);assert.equal(result.invalidSmallDeflectionSteps,0);assert(w.ledger.fields.airH[3]>before);assert(w.ledger.fields.beamElastic[3]>0);check(w);
 b.ledger.restore(w.ledger.save());b.airMechanics.restoreBeams(w.airMechanics.beamState());for(const x of [w,b]){x.airMechanics.regionalWind(2,{windX:4,windZ:-1});x.airMechanics.stepBeams(.5);check(x);}assert.deepEqual(w.airMechanics.beamState(),b.airMechanics.beamState());assert.deepEqual(w.ledger.save(),b.ledger.save());
});

test("tree growth and irreversible mechanical removal conserve energy and impulse",()=>{
 const w=makeColumns(opts),a=beamProperties({length:4,radius:.08,youngModulus:8e9,density:550,crownMass:3,dragArea:2}),b=beamProperties({length:4.2,radius:.085,youngModulus:8e9,density:550,crownMass:3.3,dragArea:2.4});
 w.airMechanics.registerBeams([{cell:3,properties:a}]);w.airMechanics.regionalWind(100,{windX:8,windZ:2});w.airMechanics.stepBeams(2);assert(w.ledger.fields.beamK[3]+w.ledger.fields.beamElastic[3]>0);
 w.airMechanics.reconfigureBeams([{cell:3,properties:b}]);check(w);w.airMechanics.stepBeams(.5);check(w);
 w.airMechanics.reconfigureBeams([]);check(w);assert.equal(w.ledger.fields.beamK[3],0);assert.equal(w.ledger.fields.beamElastic[3],0);assert.equal(w.ledger.fields.beamPx[3],0);assert.deepEqual(w.airMechanics.beamState(),{x:[],z:[]});
});
