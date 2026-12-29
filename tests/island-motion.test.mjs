import test from "node:test";import assert from "node:assert/strict";import {createCanopyMotion,canopyHinge} from "../js/island-motion.js";import {rotatePoint} from "../js/island-materials.js";
test("canopy sway remains continuous at large world time, abrupt wind changes and shake impulses",()=>{
 const m=createCanopyMotion(1),dt=1/30,start=86400;let previous=m.sample(start,{windX:2,windZ:1,strength:.15}),maxStep=0,maxBend=0;
 for(let i=1;i<360;i++){const t=start+i*dt,wind=i%17<8?1:.1,x=i%29<14?5:-3,z=i%21<10?2:-2,shake=i%43<3?1.6:0;const a=m.sample(t,{windX:x,windZ:z,strength:wind,shake});maxStep=Math.max(maxStep,Math.hypot(a.x-previous.x,a.z-previous.z));maxBend=Math.max(maxBend,Math.hypot(a.x,a.z));assert([a.x,a.z,a.vx,a.vz].every(Number.isFinite));previous=a;}
 assert(maxStep<.018&&maxBend<.16);console.log("maximum per-tick canopy movement rad",maxStep,"angle rad",maxBend);
 const same=m.sample(start+359*dt,{windX:5,windZ:0,strength:1,shake:2});assert.deepEqual(same,previous);
});
test("wind bends the tree downwind and a gust settles instead of oscillating indefinitely",()=>{
 const m=createCanopyMotion(0);let a=m.sample(0,{windX:5,windZ:0,strength:1});assert(a.z<-.04);
 for(let i=1;i<=180;i++)a=m.sample(i/30,{windX:5,windZ:0,strength:1,shake:i===1?1.2:0});assert(a.z<-.04);
 for(let i=181;i<=420;i++)a=m.sample(i/30,{windX:0,windZ:0,strength:0});assert(Math.hypot(a.x,a.z)<.0001);
 const still=m.sample(15,{windX:6,windZ:6,strength:1,shake:2,reduced:true});assert.deepEqual(still,{x:0,z:0,vx:0,vz:0});
});
test("canopy hinge preserves the exact upper and lower trunk junction at every bend",()=>{
 const pivot=[.018,.65,-.027];for(let i=0;i<100;i++){const x=Math.sin(i)*.15,z=Math.cos(i)*.15,{q,offset}=canopyHinge(pivot,x,z),p=rotatePoint(pivot,q).map((v,k)=>v+offset[k]);assert(Math.hypot(...p.map((v,k)=>v-pivot[k]))<1e-12);}
});
