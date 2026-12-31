import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {REFUGE,REFUGE_PARTS} from "../js/island-refuge.js";
import {createNestDetail} from "../js/island-nest-detail.js";
import {free,clearSegment,pondFactor,trailZ,terrainHeight,onIsland,treeSpecs,puddles,buildingZones} from "../js/island-world.js";

test("natural nest stands on dry elevated quiet bank with no walls and separate accessible supply station",()=>{
 const [x,z]=REFUGE.p,[sx,sz]=REFUGE.supplyP;
 assert.equal(REFUGE_PARTS.length,0);assert(terrainHeight(REFUGE.p)>.06);assert(pondFactor(REFUGE.p)>1.8);
 for(const dx of [-.29,.29])for(const dz of [-.23,.23]){
  const p=[x+dx,z+dz];assert(onIsland(p)&&free(p));assert(pondFactor(p)>1.12);assert(Math.abs(p[1]-trailZ(p[0]))>.45);assert(terrainHeight(p)>.025);
  for(const [tx,tz,s] of treeSpecs)assert(Math.hypot(tx-p[0],tz-p[1])>.53+.33*s);
  for(const [px,pz,rx,rz] of puddles)assert(Math.hypot((p[0]-px)/(rx*1.45),(p[1]-pz)/(rz*1.45))>1);
  for(const b of buildingZones)assert(p[0]<b.x1-.2||p[0]>b.x2+.2||p[1]<b.z1-.2||p[1]>b.z2+.2);
 }
 assert(Math.hypot(sx-x,sz-z)>REFUGE.radius+REFUGE.supplyRadius);
 assert(free(REFUGE.p)&&free(REFUGE.supplyP)&&clearSegment(REFUGE.p,REFUGE.supplyP));
 assert(clearSegment([x,z-.6],REFUGE.p)&&clearSegment([x,z+.6],REFUGE.p),"roofless ground nest must not have hidden rigid walls");
 assert(clearSegment([sx,trailZ(sx)],REFUGE.supplyP));
});

test("low woven ground nest, local wetness/wind, and independent finite resident supplies",()=>{
 const detail=createNestDetail(THREE),{group,supplyGroup,base,strands,tufts,water,grain,kernels}=detail;
 assert(group!==supplyGroup);assert(!group.name.includes("hut"));assert(!group.getObjectByName("Collider roof body"));
 assert.equal(base.geometry.attributes.position.count,650);
 assert(strands.count>=500);assert(tufts.length>=30);
 base.geometry.computeBoundingBox();assert(base.geometry.boundingBox.max.y<.08,"low shallow cup rather than a structure");
 assert(base.geometry.boundingBox.min.y>=0);
 assert(group.children.every(o=>o!==water&&o!==grain));
 assert(supplyGroup.children.includes(water)&&supplyGroup.children.includes(grain));
 assert(!water.visible&&!grain.visible&&kernels.every(k=>!k.visible));
 detail.update({water:REFUGE.waterCapacity*.25,liquid:REFUGE.waterCapacity*.25,foodC:REFUGE.foodCapacity*.25},{moisture:.15,rain:0});
 assert(water.visible&&grain.visible);
 const y=water.position.y,grainY=grain.scale.y,color=water.material.color.getHex(),nestColor=base.material.color.getHex();
 assert.equal(kernels.filter(o=>o.visible).length,9);
 detail.update({water:REFUGE.waterCapacity,ice:REFUGE.waterCapacity,foodC:REFUGE.foodCapacity},{moisture:.9,rain:1,snow:.3});
 assert(water.position.y>y&&grain.scale.y>grainY);assert.notEqual(water.material.color.getHex(),color);
 assert.notEqual(base.material.color.getHex(),nestColor);assert(kernels.every(o=>o.visible));
 detail.update({water:0,foodC:0});
 assert(!water.visible&&!grain.visible&&kernels.every(k=>!k.visible));
});
