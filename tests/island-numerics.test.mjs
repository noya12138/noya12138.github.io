import test from "node:test";
import assert from "node:assert/strict";
import {stableSum} from "../js/island-numerics.js";
function reference(values){let total=0,correction=0;for(const x of values){const next=total+x;correction+=Math.abs(total)>=Math.abs(x)?(total-next)+x:(x-next)+total;total=next;}return total+correction;}
test("indexed compensated Float64 sum exactly matches ordered reference including catastrophic cancellation",()=>{
 const fields=[[],[0,-0,0],[1e30,1,-1e30],[-1e100,1e-24,1e100],new Float64Array(109991).map((_,i)=>(i%7===0?-1:1)*Math.exp(i%17))];
 for(const f of fields)for(const a of [Array.from(f),Float64Array.from(f),new Set(f),function*(){yield* f;}()]){
  // Set deliberately deduplicates; use an independent materialization.
  const values=Array.from(a);assert(Object.is(stableSum(values),reference(values)));assert(Object.is(stableSum(Float64Array.from(values)),reference(values)));assert(Object.is(stableSum(function*(){yield* values;}()),reference(values)));
 }
});
