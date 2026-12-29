import test from "node:test";import assert from "node:assert/strict";import {createRoofDrips} from "../js/island-drips.js";
function run(flow,seconds,hz=30){
 const d=createRoofDrips(),ids=new Set();let max=0,empty=0;
 for(let i=0;i<=seconds*hz;i++){const a=d.sample(i/hz,flow);a.forEach(q=>ids.add(q.id));max=Math.max(max,a.length);if(!a.length)empty++;}
 return {total:ids.size,max,empty};
}
test("tiny roof flow is intermittent instead of one permanent particle",()=>{
 const dry=run(0,60),negligible=run(1e-8,60),low=run(1e-5,60),wet=run(.002,60);
 assert.equal(dry.total,0);assert.equal(negligible.total,0);assert.equal(low.total,2);assert(low.empty>1700);assert(wet.total>=430&&wet.total<=432);
 console.log({dry,negligible,low,wet});
});
test("emission follows integrated runoff and is independent of drawing frequency",()=>{
 for(const hz of [15,30,60,120])assert.equal(run(.0005,50,hz).total,90);
 assert(run(.1,60).max<=22);
});
test("existing drops finish falling when flow stops; no refill on duplicate frames or time discontinuity",()=>{
 const d=createRoofDrips();for(let i=0;i<=60;i++)d.sample(i/30,.01);
 const existing=d.sample(2,0);assert(existing.length>0);assert.deepEqual(d.sample(2,.01),existing);
 for(let i=61;i<=100;i++)d.sample(i/30,0);assert.equal(d.sample(100/30,0).length,0);
 assert.equal(d.sample(30,.01).length,0);assert.equal(d.sample(29,.01).length,0);assert.equal(d.sample(29.1,.01,true).length,0);assert.equal(d.sample(29.1,.01).length,0);
});
