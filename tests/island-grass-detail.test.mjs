import test from "node:test";
import assert from "node:assert/strict";
import {grassTuftDetailed,GRASS_BLADES_PER_TUFT} from "../js/island-grass-detail.js";
const arrays=g=>[g.attributes.position.array,g.attributes.normal.array,g.attributes.uv.array,g.attributes.color.array,g.index.array];
test("deterministic grass crown, discrete curved folded blades and natural dimensional variation",()=>{
 const g=grassTuftDetailed(11,1),another=grassTuftDetailed(11,1);
 for(const [i,a] of arrays(g).entries())assert.deepEqual(a,arrays(another)[i]);
 assert.notDeepEqual(g.attributes.position.array,grassTuftDetailed(71,1).attributes.position.array);
 assert.notDeepEqual(g.attributes.position.array,grassTuftDetailed(11,2).attributes.position.array);
 const p=g.attributes.position,heights=[],widths=[];
 assert.equal(g.userData.bladeRanges.length,128);
 for(const {start,count} of g.userData.bladeRanges){
  assert.equal(count,22);
  assert.equal(p.getY(start),0);assert.equal(p.getY(start+1),0);assert.equal(p.getY(start+2),0);
  assert(Math.hypot(p.getX(start),p.getZ(start))<.05);
  // Folded keel is not collinear with the edges.
  const x=(p.getX(start)+p.getX(start+2))*.5,z=(p.getZ(start)+p.getZ(start+2))*.5;
  assert(Math.hypot(p.getX(start+1)-x,p.getZ(start+1)-z)>.0001);
  const tip=start+count-1;
  heights.push(p.getY(tip));widths.push(Math.hypot(p.getX(start)-p.getX(start+2),p.getZ(start)-p.getZ(start+2)));
  assert(Math.hypot(p.getX(tip)-p.getX(start),p.getZ(tip)-p.getZ(start))>.012);
 }
 assert(Math.max(...heights)-Math.min(...heights)>.08);
 assert(Math.max(...widths)>Math.min(...widths)*1.3);
});
test("all variants have finite geometry, narrow leaves, valid indices and conservative extents",()=>{
 for(let form=0;form<3;form++)for(const seed of [11,72,198]){
  const g=grassTuftDetailed(seed,form),p=g.attributes.position,n=g.attributes.normal;
  for(const a of arrays(g))for(const v of a)assert(Number.isFinite(v));
  for(const v of g.index.array)assert(v<p.count);
  for(let i=0;i<p.count;i++){const length=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));assert(Math.abs(length-1)<1e-5);assert(p.getY(i)>=0);}
  assert(g.boundingSphere.radius<.30);
  assert(g.boundingBox.max.y<.26);
  assert(g.boundingBox.min.y===0);
  const color=g.attributes.color.array;assert(Math.min(...color)>.4&&Math.max(...color)<=1);
 }
});

test("half-density crown retains full curvature and the first 128 original blades",()=>{
 for(let form=0;form<3;form++)for(const seed of [11,72,198]){
  const old=grassTuftDetailed(seed,form,256),current=grassTuftDetailed(seed,form);
  assert.equal(GRASS_BLADES_PER_TUFT,128);assert.equal(GRASS_BLADES_PER_TUFT&(GRASS_BLADES_PER_TUFT-1),0);
  assert.equal(current.userData.bladeRanges.length,128);
  assert.equal(current.index.count,128*26*3);
  assert.equal(current.attributes.position.count,128*22);
  for(const [i,a] of arrays(current).entries())assert.deepEqual(a,arrays(old)[i].slice(0,a.length));
  const p=current.attributes.position,roots=new Set();
  for(const {start,count} of current.userData.bladeRanges){
   assert.equal(count,22);roots.add([p.getX(start),p.getZ(start)].join(","));
  }
  assert.equal(roots.size,128);
 }
});
