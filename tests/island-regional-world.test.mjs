import test from "node:test";
import assert from "node:assert/strict";
import {createRegionalWorld} from "../js/island-regional-world.js";
import {createRegionalTerrain,REGION_AREA} from "../js/island-region-terrain.js";
test("the actual full regional terrain and living column engine advance through a true physical interval",()=>{
 const start=performance.now(),terrain=createRegionalTerrain(),w=createRegionalWorld({terrain}),init=performance.now()-start,t=performance.now(),duck=w.agents.views().find(a=>a.kind==="duck"),dropped=w.items.drop(duck.cell,"stone",.4),r=w.advance(10,{regionalTemp:17,regionalRH:.65,shortwave:210,longwave:-40,windX:2,windZ:.6}),elapsed=performance.now()-t,a=w.audit();console.log("Integrated regional",{cells:terrain.count,initMs:Math.round(init),stepMs:Math.round(elapsed),time:a.time,physical:a.physical,flow:r.flow,mechanics:r.mechanics,profile:r.performance,residuals:Object.fromEntries(Object.entries(a.conserved).map(([k,v])=>[k,v.residual]))});
 assert.equal(terrain.count,REGION_AREA);assert.equal(w.time,10);assert(dropped);assert.equal(a.physical.agents.active,19);assert(a.physical.items.maxRecordError<1e-7&&a.physical.items.mechanicalError<1e-7);assert(r.flow.surface.transferredKg>0);assert(r.mechanics.maxDeflection>0);for(const x of Object.values(a.conserved))assert(Math.abs(x.residual)<Math.max(.00001,Math.abs(x.initial)*1e-12),JSON.stringify(x));assert(a.physical.gravityError<1e-5&&a.physical.kineticError<1e-5);w.columns.domainCheck();
});
