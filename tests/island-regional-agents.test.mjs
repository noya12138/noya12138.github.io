import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {initialRegionalAgents,createRegionalAgents} from "../js/island-regional-agents.js";
const width=12,height=12,count=width*height,graph=faceGraph(width,height),terrain={count,width,height,graph,cellGrid:Int32Array.from({length:count},(_,i)=>i),x:Float64Array.from({length:count},(_,i)=>i%width),z:Float64Array.from({length:count},(_,i)=>Math.floor(i/width)),elevation:new Float64Array(count).fill(4),habitat:new Uint8Array(count),slope:new Float64Array(count),poolCover:new Uint8Array(count),garden:new Uint8Array(count),porosity:new Float64Array(count).fill(.43),buildings:[{cell:77}],route:[77,78,79,80,81,82,83]};terrain.poolCover[26]=1;terrain.garden[83]=1;terrain.habitat[77]=7;
function fixture(){const a=initialRegionalAgents(terrain),c=makeColumns({count,initialTemp:18,humidity:.6,waterDepths:{surface:.02,root:.15},biology:{plantC:.15,litterC:.1,mineralN:.02,mineralP:.002},mechanics:true,terrainGeometry:{elevation:terrain.elevation},builtInitial:a.initial}),agents=createRegionalAgents({terrain,columns:c,schema:COLUMN_SCHEMA,initial:a});return {c,agents};}
function check(w){for(const [k,a] of Object.entries(w.c.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-6,Math.abs(a.initial)*1e-12),k+JSON.stringify(a));const a=w.agents.audit();assert(a.maxRecordError<1e-5&&a.gravityError<1e-7,JSON.stringify(a));assert(w.c.gravity.maxError()<1e-5);}
test("actual residents remain on island, eat local crop stock and never receive fabricated boundary supplies",()=>{
 const w=fixture(),before=w.agents.views();w.agents.step(60,{calendar:{phase:.4},name:"clear"});check(w);assert.equal(w.agents.audit().residentsOnIsland,2);assert(w.agents.views().filter(x=>x.kind==="resident").every(x=>x.cell===83));const crop=w.c.ledger.fields.plantC[83];w.agents.step(60,{calendar:{phase:.5},name:"clear"});check(w);assert(w.c.ledger.fields.plantC[83]<crop);assert(w.agents.views().filter(x=>x.kind==="resident").every(x=>x.cell>=0&&x.cell<count));
 w.agents.step(60,{calendar:{phase:.8},name:"clear"});check(w);assert(w.agents.views().filter(x=>x.kind==="resident").every(x=>x.cell===77));assert.equal(Object.keys(w.c.ledger.audit().ports).filter(x=>x.startsWith("resident-")).length,0);
});
test("agent and physical ledger save restore and deterministic replays are exact",()=>{
 const a=fixture(),b=fixture(),weather={calendar:{phase:.25},name:"rain"};a.agents.step(60,weather);b.c.ledger.restore(a.c.ledger.save({typed:true}));b.agents.restore(a.agents.save());a.agents.step(60,weather);b.agents.step(60,weather);check(a);check(b);assert.deepEqual(a.agents.save(),b.agents.save());assert.deepEqual(a.c.ledger.save({typed:true}),b.c.ledger.save({typed:true}));
});

test("resident night lantern spends its finite electrical store and conserves energy",()=>{
 const w=fixture();w.agents.step(60,{calendar:{phase:.5},name:"clear",solar:{altitudeDeg:50}});const f=w.c.ledger.fields,before=f.animalLampEnergy.reduce((a,b)=>a+b,0);
 w.agents.step(2,{calendar:{phase:.9},name:"clear",solar:{altitudeDeg:-10}});const after=f.animalLampEnergy.reduce((a,b)=>a+b,0);assert(before-after>0&&before-after<=8.0000001);assert(w.agents.views().some(a=>a.kind==="resident"&&a.lanternPowerW>0));check(w);
});
