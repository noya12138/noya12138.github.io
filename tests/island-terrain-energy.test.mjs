import test from "node:test";
import assert from "node:assert/strict";
import {makeColumns} from "../js/island-column.js";
import {faceGraph} from "../js/island-control-volume.js";
const opts={count:6,mechanics:true,initialTemp:15,humidity:.6,terrainGeometry:{elevation:[2,5,9,3,7,12],cloudHeight:800},waterDepths:{surface:.005,root:.14,vadose:.12,aquifer:.2},biology:{plantC:.2,litterC:.1,mineralN:.02,mineralP:.003}};
const check=w=>{assert(w.gravity.maxError()<1e-7);for(const a of Object.values(w.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-6,Math.abs(a.initial)*1e-12),JSON.stringify(a));w.domainCheck();};
test("actual elevation transfer, phase lifting, precipitation and gravity are integrated",()=>{
 const w=makeColumns(opts),f=w.ledger.fields;check(w);const h=f.rootH[0],g=f.rootG[0];w.moveWater(0,"root","vadose",1);assert(f.rootG[0]<g);check(w);const cloud=f.cloudG[0];w.vaporBoundary(0,.5,15);assert(w.condense(0)>0);assert(f.cloudG[0]>cloud);check(w);w.rain(0,"surface",100);assert(f.cloudG[0]<1e-8);check(w);assert(f.rootH[0]!==h);
});
test("open advective mass carries gravitational energy; local phase/chemistry restores exact geometry",()=>{
 const w=makeColumns(opts),g=faceGraph(3,2),forcing={regionalTemp:17,regionalRH:.55,windX:2,windZ:1,windSpeed:Math.sqrt(5),shortwave:260,longwave:-45};for(let i=0;i<10;i++){w.advanceBatch(300,forcing);check(w);w.airMechanics.advectUniform(g,{dt:.6,windX:2,windZ:1,regionalTemp:16,regionalRH:.7});check(w);}const b=makeColumns(opts);b.ledger.restore(w.ledger.save());for(const o of [w,b]){o.advanceBatch(300,forcing);check(o);}assert.deepEqual(b.ledger.save(),w.ledger.save());
});

test("prebound independent gravity audit exactly equals original scalar evaluation for all media",()=>{
 const w=makeColumns({...opts,foodWeb:true}),f=w.ledger.fields,g=w.gravity.geometry;
 const checkExact=()=>{const a=g.bindAudit(f);let max=0;for(let i=0;i<opts.count;i++){for(const p of g.medium){const direct=g.value(f,i,p);assert(Object.is(a[p](i),direct),p+" "+i);max=Math.max(max,Math.abs(direct-f[p+"G"][i]));}}assert(Object.is(w.gravity.maxError(),max));};
 checkExact();w.advanceBatch(120,{regionalTemp:17,regionalRH:.7,windSpeed:2,shortwave:260,longwave:-45});checkExact();
 // Deliberately vary each stock, including signed reference quantities,
 // to exercise grouping without a balancing correction.
 for(const [name,stock] of Object.entries(f))if(!name.endsWith("G"))for(let i=0;i<stock.length;i++)stock[i]=((i+name.length)%7+1)*Math.pow(10,(i*7+name.length)%20-10);
 checkExact();
});
