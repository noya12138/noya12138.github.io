import test from "node:test";
import assert from "node:assert/strict";
import {makeColumns} from "../js/island-column.js";
test("subfreezing moisture condenses to ice, snowfall carries its signed enthalpy",()=>{
 const w=makeColumns({count:1,initialTemp:-15,humidity:1,waterDepths:{surface:.01}}),f=w.ledger.fields;w.vaporBoundary(0,.01,-15);assert(w.condense(0)>0);assert(f.cloudIce[0]>0);const ice=f.surfaceIce[0],cloudIce=f.cloudIce[0];assert(w.rain(0,"surface",100)>0);assert(f.surfaceIce[0]>ice);assert(f.cloudIce[0]<1e-12);assert(Math.abs(f.surfaceIce[0]-ice-cloudIce)<1e-9);for(const a of Object.values(w.ledger.audit().conserved))assert(Math.abs(a.residual)<1e-6);
});
test("warm condensation makes liquid, not summer snow",()=>{
 const w=makeColumns({count:1,initialTemp:22,humidity:1,waterDepths:{surface:.02}}),f=w.ledger.fields;w.vaporBoundary(0,.05,22);assert(w.condense(0)>0);assert(f.cloud[0]>0);assert.equal(f.cloudIce[0],0);w.rain(0,"surface",100);assert.equal(f.surfaceIce[0],0);w.domainCheck();
});
