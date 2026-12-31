import test from "node:test";
import assert from "node:assert/strict";
import {createVolumeLedger,createFluxBatch,faceGraph,pairFlux,BOUNDARY} from "../js/island-control-volume.js";
const schema=[{name:"mass",group:"water"},{name:"heat",group:"energy",nonnegative:false},{name:"chemical",group:"energy"},{name:"kinetic",group:"energy"},{name:"px",nonnegative:false}];
const initial={mass:[10,0,0],heat:[-20,0,0],chemical:[100,0,0],kinetic:[0,0,0],px:[2,0,0]};
const close=(a,b,t=1e-12)=>assert(Math.abs(a-b)<=t,Math.abs(a-b)+" residual");
test("shared-face graph visits each interior face once and identifies open boundaries",()=>{
 const g=faceGraph(3,2,new Uint8Array([1,1,0,1,1,1]));assert.equal(g.count,5);assert.equal(g.from.length,5);assert.equal(g.boundaryCells.length,10);assert.equal(new Set([...g.from].map((v,i)=>v+":"+g.to[i])).size,5);
 const d=new Float64Array(3);pairFlux(d,0,1,4);pairFlux(d,1,2,-2);assert.deepEqual([...d],[-4,6,-2]);
});
test("simultaneous donor limit preserves packet composition and disallows spending incoming water",()=>{
 const w=createVolumeLedger(3,schema,initial);
 const out=[{from:0,to:1,q:[8,-16,80,0,1.6]},{from:0,to:2,q:[8,-16,80,0,1.6]},{from:1,to:2,q:[10,0,0,0,0]}];
 const f=w.step(out);assert.equal(f[0],.625);assert.equal(f[1],0);assert.deepEqual([...w.fields.mass],[0,5,5]);assert.deepEqual([...w.fields.heat],[0,-10,-10]);assert.deepEqual([...w.fields.chemical],[0,50,50]);assert.deepEqual([...w.fields.px],[0,1,1]);
 for(const a of Object.values(w.audit().conserved))close(a.residual,0);
 const b=createVolumeLedger(3,schema,initial);b.step([...out].reverse());assert.deepEqual(b.save(),w.save());
});
test("chemical / kinetic energy dissipates to heat without external fictitious energy",()=>{
 const w=createVolumeLedger(3,schema,initial);
 w.step([], [{cell:0,q:[0,0,-70,70,0]}]);
 w.step([], [{cell:0,q:[0,90,0,-90,0]}]);assert.equal(w.fields.kinetic[0],0);close(w.fields.heat[0],50);close(w.fields.chemical[0],30);close(w.audit().conserved.energy.residual,0);
 const before=w.save();assert.throws(()=>w.step([],[{cell:0,q:[0,70,0,0,0]}]),/Unbalanced/);assert.deepEqual(w.save(),before);
});
test("open boundaries, signed enthalpy, and save/restore ledger remain independent",()=>{
 const w=createVolumeLedger(3,schema,initial);w.step([{from:BOUNDARY,to:2,port:"rain",q:[2,-1,0,0,0]},{from:BOUNDARY,to:1,port:"solar",q:[0,33,0,0,0]}]);w.step([{from:2,to:BOUNDARY,port:"drain",q:[1,-.5,0,0,0]}]);
 const a=w.audit();close(a.conserved.water.boundary,1);close(a.conserved.energy.boundary,32.5);for(const x of Object.values(a.accounts))close(x.residual,0);
 const b=createVolumeLedger(3,schema);b.restore(w.save());assert.deepEqual(b.save(),w.save());const p=[{from:0,to:2,q:[1,-2,10,0,.2]}];w.step(p);b.step(p);assert.deepEqual(w.save(),b.save());
});
test("110,000 active 1m cells and 219,000 faces fit compact typed-array topology",()=>{
 const start=performance.now(),g=faceGraph(440,250);assert.equal(g.count,110000);assert.equal(g.from.length,219310);assert.equal(g.boundaryCells.length,1380);
 console.log("Grid initialization ms",Math.round(performance.now()-start),"typed bytes",[g.ids,g.from,g.to,g.axis,g.boundaryCells,g.boundarySides].reduce((s,a)=>s+a.byteLength,0));
});

test("sparse and dense paths produce identical checkpoints with boundary and reaction",()=>{
 const a=createVolumeLedger(3,schema,initial),b=createVolumeLedger(3,schema,initial),batch=createFluxBatch(schema.length,1,1);
 const packets=[{from:0,to:1,q:[3,-6,30,0,.6]},{from:BOUNDARY,to:2,port:"sun",q:[0,8,0,0,0]}],reactions=[{cell:0,q:[0,50,-50,0,0]}];
 batch.add(0,1,[0,1,2,4],[3,-6,30,.6]);batch.add(BOUNDARY,2,[1],[8],"sun");batch.add(0,0,[1,2],[50,-50]);
 a.step(packets,reactions);b.stepBatch(batch);assert.deepEqual(a.save(),b.save());
 batch.reset();batch.add(1,1,[1],[10]);const before=b.save();assert.throws(()=>b.stepBatch(batch),/Unbalanced/);assert.deepEqual(b.save(),before);
});
test("full regional grid processes one real conservative packet per internal face",()=>{
 const g=faceGraph(440,250),count=g.count,water=new Float64Array(count).fill(1),heat=new Float64Array(count).fill(41860);
 const w=createVolumeLedger(count,[{name:"water"},{name:"heat",group:"energy",nonnegative:false}],{water,heat}),batch=createFluxBatch(2,g.from.length,2*g.from.length);
 const fields=[0,1],amount=[.1,4186],start=performance.now();for(let j=0;j<g.from.length;j++)batch.add(g.from[j],g.to[j],fields,amount);
 const build=performance.now()-start,t=performance.now();w.stepBatch(batch);const elapsed=performance.now()-t,a=w.audit();
 close(a.conserved.water.residual,0,1e-8);close(a.conserved.energy.residual,0,1e-5);assert(w.fields.water.every(x=>x>=0));
 console.log("Full region face exchange",{cells:count,faces:g.from.length,buildMs:+build.toFixed(2),solveMs:+elapsed.toFixed(2)});
});

test("fused sparse validation remains atomic, including stale groups and overlapping inspection subarrays",()=>{
 const b=createFluxBatch(6,1,2);
 b.add(0,1,[0,2],[1,3]);const v=b.view(),prior=[...v.values.subarray(0,v.used)];
 assert.throws(()=>b.add(0,1,[0,0],[1,2]),/Duplicate sparse term/);
 assert.equal(b.view().size,1);assert.deepEqual([...b.view().values.subarray(0,b.view().used)],prior);
 assert.throws(()=>b.add(0,1,[0,1],[1,Infinity]),/Invalid sparse term/);
 assert.equal(b.view().size,1);b.add(0,1,v.indices.subarray(0,2),v.values.subarray(0,2));
 assert.equal(b.view().size,2);assert.deepEqual([...b.view().values.subarray(0,4)],[1,3,1,3]);
 const many=Array.from({length:72},(_,i)=>({name:"x"+i,group:"g"+(i>>1)})),w=createVolumeLedger(1,many,Object.fromEntries(many.map(x=>[x.name,[1]]))),r=createFluxBatch(many.length);
 r.add(0,0,[70,71],[-.2,.2]);w.stepBatch(r);r.reset();r.add(0,0,[0,1],[-.1,.1]);w.stepBatch(r);r.reset();r.add(0,0,[71,1],[.1,.1]);
 const before=w.save();assert.throws(()=>w.stepBatch(r),/Unbalanced conversion g0/);assert.deepEqual(w.save(),before);
});
