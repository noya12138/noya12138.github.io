import test from "node:test";import assert from "node:assert/strict";
import {createCloudMotion,cloudPlacement,foundationProjection,foundationCovers,smoothLeafWind} from "../js/island-visual-motion.js";
import {buildingTransform,transformPoint} from "../js/island-materials.js";
test("cloud drift is continuous between 5 Hz atmospheric snapshots and under changing wind",()=>{
 const m=createCloudMotion();let prev=m.sample(0,{windX:4,windZ:0}),lastStep=null,maxDelta=0,min=Infinity,max=0;
 for(let i=1;i<=600;i++){const t=i/60,drift=Math.floor(t*5+1e-8)*.2*.96,a=m.sample(t,{driftX:drift,windX:4,windZ:0}),s=a.x-prev.x;
 if(lastStep!==null)maxDelta=Math.max(maxDelta,Math.abs(s-lastStep));lastStep=s;min=Math.min(min,s);max=Math.max(max,s);prev=a;}
 assert(min>.010&&max<.022&&maxDelta<.002);assert(Math.abs(prev.x-9.6)<.20);
 console.log({min,max,maxDelta});
 let x=prev.x;for(let i=1;i<=60;i++){const a=m.sample(10+i/60,{driftX:9.6-Math.floor(i/12)*.12,windX:-2.5});assert(Math.abs(a.x-x)<.030);x=a.x;}
 const reduced=m.sample(12,{driftX:8.4,windX:2},true);assert.equal(reduced.dt,0);
});
test("periodic cloud boundary is invisible on both sides; opacity ramps continuously",()=>{
 for(const [a,b] of [[9.5,0],[-9.5,0],[0,6],[0,-6]])assert.equal(cloudPlacement(a,b,0,0).fade,0);
 const l=cloudPlacement(9.499,0,0,0),r=cloudPlacement(9.501,0,0,0);assert(l.fade<1e-6&&r.fade<1e-6&&Math.abs(l.fade-r.fade)<1e-10);
 assert.equal(cloudPlacement(0,0,0,0).fade,1);
});
test("settled and tilted slab masks only intersecting ground; no coplanar patches underneath",()=>{
 for(const settlement of [0,.045,.09])for(const tiltX of [-.045,0,.045])for(const tiltZ of [-.045,0,.045]){
 const transform=buildingTransform({structure:{settlement,tiltX,tiltZ}},-4.305,-1.68),p=foundationProjection(transform,-4.305,-1.68);
 for(const a of [-.99,-.5,0,.5,.99])for(const b of [-.99,-.5,0,.5,.99]){
 const point=transformPoint([-4.305+1.31*a,.09,-1.68+.615*b],transform);
 assert(foundationCovers(p,point));assert(foundationCovers(p,[point[0],point[1]+.06,point[2]]));assert(!foundationCovers(p,[point[0],point[1]-.03,point[2]]));
 }
 const outside=transformPoint([-4.305+1.31*1.04,.09,-1.68],transform);assert(!foundationCovers(p,outside));
 }
});
test("foliage responds gradually to a gust and returns to rest, reduced motion stops immediately",()=>{
 let v=0;for(let i=0;i<60;i++){const n=smoothLeafWind(v,1,1/60);assert(n>=v&&n-v<.08);v=n;}assert(v>.98);
 for(let i=0;i<60;i++){const n=smoothLeafWind(v,0,1/60);assert(n<=v&&v-n<.08);v=n;}assert(v<.02);assert.equal(smoothLeafWind(v,1,1/60,true),0);
});
