import test from "node:test";
import assert from "node:assert/strict";
import {makeColumns} from "../js/island-column.js";
test("batched regional atmosphere and columns preserve water and heat across seasons and strong forcing",()=>{
 const n=20,w=makeColumns({count:n,initialTemp:12,waterDepths:{surface:.004,root:.15,vadose:.15,aquifer:.25,pool:.08}}),cover=new Uint8Array(n);cover[9]=1;
 const scenarios=[{regionalTemp:25,regionalRH:.9,shortwave:650,longwave:-65,windSpeed:6},{regionalTemp:32,regionalRH:.2,shortwave:800,longwave:-100,windSpeed:10},{regionalTemp:-16,regionalRH:.98,shortwave:0,longwave:-90,windSpeed:4},{regionalTemp:12,regionalRH:.7,shortwave:200,longwave:-50,windSpeed:2}];
 for(const forcing of scenarios)for(let i=0;i<40;i++){w.advanceBatch(300,forcing,{poolCover:cover});w.domainCheck();const a=w.ledger.audit().conserved;assert(Math.abs(a.energy.residual)<1e-5);assert(Math.abs(a.water.residual)<1e-8);for(let j=0;j<n;j++){assert(w.airTemp(j)>-45&&w.airTemp(j)<65);for(const p of ["surface","root","vadose","aquifer","pool"]){const c=w.local(p,j);assert(c.T>-45&&c.T<95&&c.liquid>=0&&c.ice>=0);}}}
 const b=makeColumns({count:n,waterDepths:{surface:.004,root:.15,vadose:.15,aquifer:.25,pool:.08}});b.ledger.restore(w.ledger.save());b.advanceBatch(300,scenarios[0],{poolCover:cover});w.advanceBatch(300,scenarios[0],{poolCover:cover});assert.deepEqual(b.ledger.save(),w.ledger.save());
});
test("full-size thermal/moist-column interval is sparse and auditable",()=>{
 const n=110000,w=makeColumns({count:n,initialTemp:13,waterDepths:{surface:.002,root:.15,vadose:.15,aquifer:.3}}),t=performance.now();
 w.advanceBatch(300,{regionalTemp:18,regionalRH:.75,shortwave:240,longwave:-50,windSpeed:3});
 const dt=performance.now()-t,a=w.ledger.audit().conserved;console.log("Full 110k multicompartment column interval",{ms:+dt.toFixed(2),energyResidualJ:a.energy.residual,waterResidualKg:a.water.residual});
 assert(Math.abs(a.energy.residual)<.1);assert(Math.abs(a.water.residual)<1e-6);w.domainCheck();
});
