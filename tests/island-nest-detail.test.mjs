import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {REFUGE,REFUGE_PARTS} from "../js/island-refuge.js";
import {createNestDetail} from "../js/island-nest-detail.js";
import {free,clearSegment,pondFactor,trailZ,terrainHeight,onIsland,treeSpecs,puddles,buildingZones} from "../js/island-world.js";

test("pond-bank nest stands on a quiet elevated bank and its front is accessible from the path",()=>{
  const [x,z]=REFUGE.p;
  assert.equal(REFUGE_PARTS.length,4);
  assert(terrainHeight(REFUGE.p)>.06);
  assert(pondFactor(REFUGE.p)>1.8);
  for(const dx of [-.595,.595])for(const dz of [-.47,.47]){
    const p=[x+dx,z+dz];
    assert(onIsland(p));
    assert(pondFactor(p)>1.12,"roof does not overlap the maximum pond footprint");
    assert(Math.abs(p[1]-trailZ(p[0]))>.45);
    assert(terrainHeight(p)>.025,"not situated in low water hollows");
    for(const [tx,tz,s] of treeSpecs)assert(Math.hypot(tx-p[0],tz-p[1])>.53+.33*s);
    for(const [px,pz,rx,rz] of puddles)assert(Math.hypot((p[0]-px)/(rx*1.45),(p[1]-pz)/(rz*1.45))>1);
    for(const b of buildingZones)assert(p[0]<b.x1-.2||p[0]>b.x2+.2||p[1]<b.z1-.2||p[1]>b.z2+.2);
  }
  assert(REFUGE_PARTS[0].z>0);
  assert(free(REFUGE.p));
  assert(clearSegment([x,trailZ(x)],REFUGE.p),"open front faces the walkable trail");
  assert(!clearSegment([x,z+.75],REFUGE.p),"rear wall cannot be walked through");
});

test("nest has independent geometry and visual inventories accurately track supplied stock",()=>{
  const detail=createNestDetail(THREE),{group,roofSnow,water,grain,kernels}=detail;
  assert(group.children.length>150,"substantial modeled joinery and straw");
  assert(group.getObjectByName("Woven straw bedding"));
  for(const i of [0,1,2])assert(group.getObjectByName("Collider wall "+i));
  assert(group.getObjectByName("Collider roof body"));
  assert(!roofSnow.visible&&!water.visible&&!grain.visible&&kernels.every(k=>!k.visible));
  detail.update({roofSnow:REFUGE.roofSnowMax*.25,water:REFUGE.waterCapacity*.25,liquid:REFUGE.waterCapacity*.25,foodC:REFUGE.foodCapacity*.25});
  assert(roofSnow.visible&&water.visible&&grain.visible);
  const y=water.position.y,snow=roofSnow.scale.y,grainY=grain.scale.y,color=water.material.color.getHex();
  assert.equal(kernels.filter(o=>o.visible).length,9);
  detail.update({roofSnow:REFUGE.roofSnowMax,water:REFUGE.waterCapacity,ice:REFUGE.waterCapacity,foodC:REFUGE.foodCapacity});
  assert(roofSnow.scale.y>snow&&water.position.y>y&&grain.scale.y>grainY);
  assert.notEqual(water.material.color.getHex(),color);
  assert(kernels.every(o=>o.visible));
  detail.update({roofSnow:0,water:0,foodC:0});
  assert(!roofSnow.visible&&!water.visible&&!grain.visible&&kernels.every(k=>!k.visible));
});
