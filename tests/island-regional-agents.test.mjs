import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {initialRegionalAgents,createRegionalAgents} from "../js/island-regional-agents.js";
const width=12,height=12,count=width*height,graph=faceGraph(width,height),terrain={count,width,height,graph,cellGrid:Int32Array.from({length:count},(_,i)=>i),x:Float64Array.from({length:count},(_,i)=>i%width),z:Float64Array.from({length:count},(_,i)=>Math.floor(i/width)),elevation:new Float64Array(count).fill(4),habitat:new Uint8Array(count),slope:new Float64Array(count),poolCover:new Uint8Array(count),buildings:[{cell:77}],route:[77,78,79,80,81,82,83]};terrain.poolCover[26]=1;terrain.habitat[77]=7;
function fixture(){const a=initialRegionalAgents(terrain),c=makeColumns({count,initialTemp:18,humidity:.6,waterDepths:{surface:.02,root:.15},biology:{plantC:.15,litterC:.1,mineralN:.02,mineralP:.002},mechanics:true,terrainGeometry:{elevation:terrain.elevation},builtInitial:a.initial}),agents=createRegionalAgents({terrain,columns:c,schema:COLUMN_SCHEMA,initial:a});return {c,agents};}
function check(w){for(const [k,a] of Object.entries(w.c.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-6,Math.abs(a.initial)*1e-12),k+JSON.stringify(a));const a=w.agents.audit();assert(a.maxRecordError<1e-5&&a.gravityError<1e-7,JSON.stringify(a));assert(w.c.gravity.maxError()<1e-5);}
test("actual duck and people move with finite metabolism and boundary departure and return",()=>{
 const w=fixture(),before=w.agents.views(),duck=before.find(a=>a.kind==="duck");w.agents.step(60,{calendar:{phase:.4},name:"clear"});check(w);assert.equal(w.agents.audit().away,2);assert(w.agents.views().find(a=>a.kind==="duck").energy<duck.energy||w.c.ledger.fields.animalReserveC.some(x=>x>0));assert(w.c.ledger.audit().ports["resident-departure"].animalBodyC<0);
 w.agents.step(60,{calendar:{phase:.8},name:"clear"});check(w);assert.equal(w.agents.audit().away,0);assert(w.agents.views().filter(a=>a.kind==="resident").every(a=>a.cell===77));w.agents.step(60,{calendar:{phase:.85},name:"clear"});check(w);assert(w.c.ledger.audit().ports["resident-provisions"].pantryC>0);
});
test("agent and physical ledger save restore and deterministic replays are exact",()=>{
 const a=fixture(),b=fixture(),weather={calendar:{phase:.25},name:"rain"};a.agents.step(60,weather);b.c.ledger.restore(a.c.ledger.save({typed:true}));b.agents.restore(a.agents.save());a.agents.step(60,weather);b.agents.step(60,weather);check(a);check(b);assert.deepEqual(a.agents.save(),b.agents.save());assert.deepEqual(a.c.ledger.save({typed:true}),b.c.ledger.save({typed:true}));
});
