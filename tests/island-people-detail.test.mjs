import test from "node:test";import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {createPeople,residentGaitPose} from "../js/island-people-render.js";
function fixture(){
 const scene=new THREE.Scene(),height=.345,layout={plans:Array.from({length:6},(_,id)=>({id,height,home:[0,0]}))};
 const people=createPeople(scene,layout),r={visible:true,height,p:[0,0],yaw:0,distance:2,arrival:1,walking:false,stepPhase:0,gait:0,wet:0,shortSleeves:true,needs:{fatigue:0}};
 const update=(delta={},reduced=false)=>people.update({seconds:3,residents:layout.plans.map(()=>({...r,...delta})),atmosphere:{windX:0,windZ:0}},()=>0,[],reduced);
 return {scene,height,layout,people,update};
}
const visibleBounds=root=>{
 root.updateMatrixWorld(true);const box=new THREE.Box3();
 root.traverseVisible(o=>{if(o.isMesh){o.geometry.computeBoundingBox();box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}});
 return box;
};
test("human proportions, finite anatomical meshes and variation preserve adult model height",()=>{
 const {people,height,update}=fixture();assert.equal(update(),6);
 const boxes=people.models.map(m=>visibleBounds(m.root));
 for(const [i,m] of people.models.entries()){
  const b=boxes[i],h=b.getSize(new THREE.Vector3()).y;
  assert.ok(h>height*.94&&h<height*1.06,"adult model height "+h);
  assert.ok(m.head.position.y>.9&&m.head.position.y<.95);
  assert.equal(m.legs[0].knee.position.y,-.2);assert.equal(m.legs[0].ankle.position.y,-.184);
  for(const o of m.fading){
   const g=o.mesh.geometry;
   for(const key of ["position","normal"])assert.ok(Array.from(g.attributes[key].array).every(Number.isFinite));
  }
 }
 assert.ok(new Set(people.models.map(m=>m.base)).size>=5);
 assert.notEqual(people.models[0].head.scale.x,people.models[1].head.scale.x);
});
test("actual interaction states trigger poses; reduced motion disables gestures; weather and fade remain independent",()=>{
 const {people,update}=fixture(),m=people.models[0];update();const neutral=m.arms[1].elbow.rotation.x;
 update({interactionKind:"greet",activity:"socialize",interactionProgress:.075});
 assert.ok(m.arms[1].elbow.rotation.x<neutral-.7);
 update({interactionKind:"greet",activity:"socialize",interactionProgress:.5});assert.ok(m.arms[1].elbow.rotation.x<neutral&&m.arms[1].elbow.rotation.x>neutral-.7);
 update({activity:"relax",purpose:"leisure",leisureKind:"nature"});assert.ok(m.head.rotation.x<0);
 update({interactionKind:"greet",activity:"socialize",interactionProgress:.075},true);assert.equal(m.arms[1].elbow.rotation.x,neutral);
 update({interactionKind:"observeDuck",activity:"observe"});assert.ok(m.head.rotation.x>.1);
 update({interactionKind:null,activity:"rest",coat:true,hat:true,scarf:true,umbrella:true,lantern:true,arrival:.4,shortSleeves:false});
 assert.ok(m.jacket.visible&&m.hat.visible&&m.scarf.visible&&m.umbrella.visible&&m.lantern.visible);
 assert.ok(!m.torso.visible&&!m.satchel.visible&&!m.arms[1].forearm.visible);
 assert.ok(m.materials.every(x=>x.opacity===.4&&x.transparent&&!x.depthWrite));
 assert.ok(m.fading.every(x=>!x.mesh.castShadow));
 update({arrival:1,walking:true,stepPhase:.4});
 assert.ok(m.materials.every(x=>x.opacity===1&&!x.transparent&&x.depthWrite));
 const pose=residentGaitPose(.4);
 assert.deepEqual(m.legs.map(l=>l.ankle.rotation.x),pose.legs.map(l=>l.ankle));
});
