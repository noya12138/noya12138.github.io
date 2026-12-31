import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {grassTuftDetailed} from "../js/island-grass-detail.js";
import {createGrassSlots} from "../js/island-grass-sites.js";
import {createGrassSpatialBatches,grassWindRadius} from "../js/island-grass-spatial.js";
const material=new THREE.MeshStandardMaterial();const scene=new THREE.Scene();const slots=createGrassSlots(),grasses=Array.from({length:9},(_,i)=>{const entries=slots.filter(p=>p.variant===i),mesh=new THREE.InstancedMesh(grassTuftDetailed([11,72,198][i%3],Math.floor(i/3)),material,entries.length);scene.add(mesh);return {entries,mesh};});
const batch=createGrassSpatialBatches(scene,grasses,material),m=new THREE.Matrix4(),q=new THREE.Quaternion(),scale=new THREE.Vector3(),p=new THREE.Vector3(),color=new THREE.Color();
for(const [variant,g] of grasses.entries()){
 const radius=grassWindRadius(g.mesh.geometry),pos=g.mesh.geometry.attributes.position;
 for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),bend=y*y*5.4*1.04;assert(Math.hypot(Math.abs(x)+bend,y,Math.abs(z)+bend)<=radius+1e-8);}
 g.entries.forEach((site,i)=>{p.set(site.x,site.base+(i%29-14)*.07,site.z);q.setFromEuler(new THREE.Euler(0,site.rot,.07));scale.set(site.scale,site.scale*1.55,site.scale);m.compose(p,q,scale);color.setRGB(site.tone,.4,.1);g.mesh.setMatrixAt(i,m);g.mesh.setColorAt(i,color);});
}
assert.equal(batch.sync(),true);assert.equal(batch.sync(),false);const result=batch.compareCopies();assert.equal(result.errors,0);assert.equal(result.capacity,32768);assert.equal(result.total,32768);assert(result.boundsValid);
const camera=new THREE.OrthographicCamera(-25,25,25,-25,.1,100);camera.position.set(10,11,16);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);const all=batch.select(camera);assert.equal(all.drawn,32768);assert.equal(all.mode,"original");
camera.left=-1;camera.right=1;camera.top=1;camera.bottom=-1;camera.updateProjectionMatrix();const close=batch.select(camera);assert(close.culled>0&&close.drawn>0);assert.equal(close.mode,"spatial");batch.restoreOriginal();assert(grasses.every(g=>g.mesh.visible));assert(scene.children.filter(o=>!grasses.some(g=>g.mesh===o)).every(o=>!o.visible));assert.equal(batch.compareCopies().errors,0);
grasses[0].mesh.count-=10;grasses[0].mesh.instanceMatrix.needsUpdate=true;assert.equal(batch.sync(),true);assert.equal(batch.compareCopies().errors,0);assert.equal(batch.sync(),false);
console.log(JSON.stringify({result,all,close}));
