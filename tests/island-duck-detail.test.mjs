import {test} from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {createDetailedDuck} from "../js/island-duck-detail.js";
function make(){
 const duck=new THREE.Group(),material=(color,opts)=>new THREE.MeshStandardMaterial({color,...opts});
 const ellipsoid=(parent,material,x,y,z,a,b,c,geometry=new THREE.SphereGeometry(1))=>{
  const m=new THREE.Mesh(geometry,material);parent.add(m);m.position.set(x,y,z);m.scale.set(a,b,c);return m;
 };
 return {duck,...createDetailedDuck({duck,material,ellipsoid,downMicro:{}})};
}
test("duck model preserves compact silhouette and pose anchors",()=>{
 const d=make();d.duck.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(d.duck);
 assert.equal(d.wings.length,2);assert.equal(d.feet.length,2);assert.equal(d.eyes.length,2);
 assert.equal(d.head.position.x,.23);assert.equal(d.head.position.y,.635);
 assert.equal(d.tail.position.x,-.40);
 assert.ok(box.min.x>-.67&&box.max.x<.75);
 assert.ok(box.min.y>=-.015&&box.max.y<1.04);
 assert.ok(box.max.z<.44&&box.min.z>-.44);
 let down=0;d.duck.traverse(o=>{if(o.isInstancedMesh)down+=o.count;});
 assert.ok(down>400);
});
test("feather wind remains bounded, directional, and visual-only",()=>{
 const d=make();
 d.poseDetail({time:3,windX:5,windZ:3,yaw:0,wet:0});
 const first=d.tailSoft.rotation.y;
 assert.ok(first>0&&first<.08);
 d.poseDetail({time:3,windX:5,windZ:-3,yaw:0,wet:0});
 assert.ok(d.tailSoft.rotation.y<0);
 d.poseDetail({time:3,windX:5,windZ:3,yaw:0,wet:1});
 assert.ok(Math.abs(d.tailSoft.rotation.y)<first);
 d.poseDetail({time:3,windX:50,windZ:30,yaw:0,reduced:true});
 assert.ok(Math.abs(d.tailSoft.rotation.y)<1e-8);
 d.poseDetail({time:3,windX:50,windZ:30,yaw:0,dead:true});
 assert.ok(Math.abs(d.tailSoft.rotation.y)<1e-8);
 assert.ok(d.duck.position.lengthSq()===0&&d.duck.scale.x===1);
});
test("bill, body, and three-toed web have full, distinct anatomical surfaces",()=>{
 const d=make(),geometry=new Map();
 d.duck.traverse(o=>{
  if(!o.isMesh)return;
  const g=o.geometry;
  if(g.name)geometry.set(g.name,g);
  for(const key of ["position","normal"]){
   assert.ok(g.attributes[key]);
   assert.ok(Array.from(g.attributes[key].array).every(Number.isFinite));
  }
 });
 for(const part of ["Duckling body hull","Duckling head hull","Upper mandible","Lower mandible","Webbed foot membrane"])assert.ok(geometry.has(part),part);
 const body=geometry.get("Duckling body hull"),head=geometry.get("Duckling head hull");
 for(const g of [body,head]){
  assert.ok(g.attributes.position.count>2400);
  const blues=Array.from(g.attributes.color.array).filter((x,i)=>i%3===2);
  assert.ok(Math.max(...blues)-Math.min(...blues)>.24);
 }
 const upper=geometry.get("Upper mandible");upper.computeBoundingBox();
 const bill=upper.boundingBox.getSize(new THREE.Vector3());
 assert.ok(bill.z>.23&&bill.x>.30&&bill.y<.13);
 const web=geometry.get("Webbed foot membrane");web.computeBoundingBox();
 const foot=web.boundingBox.getSize(new THREE.Vector3());
 assert.ok(foot.z>.20&&foot.x>.25&&foot.y>.01&&foot.y<.05);
 let down=0;d.duck.traverse(o=>{if(o.isInstancedMesh)down+=o.count;});
 assert.ok(down>800,`expected dense distributed plumage, got ${down}`);
});
