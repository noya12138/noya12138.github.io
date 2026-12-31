import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {batchRepeatedBoxes,exactFieldEqual} from "../js/island-region-render.js";
import {createDetailedRegionalVegetation,flexRadius} from "../js/island-region-vegetation-visual.js";

test("repeated rigid box instances preserve every geometry vertex, normal, UV, transform, material and shadow flag",()=>{
 const house=new THREE.Group(),material=new THREE.MeshStandardMaterial(),other=new THREE.MeshStandardMaterial();
 const make=(w,x,mat=material,shadow=true)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,2,3),mat);o.position.set(x,1,2);o.castShadow=shadow;o.receiveShadow=true;house.add(o);return o;};
 const list=[make(1,0),make(1,4),make(1,-2),make(2,0),make(1,3,other),make(1,6,material,false)];
 const originals=list.slice(0,3).map(o=>({positions:o.geometry.attributes.position.array.slice(),uv:o.geometry.attributes.uv.array.slice(),normal:o.geometry.attributes.normal.array.slice(),idx:o.geometry.index.array.slice(),matrix:(o.updateMatrix(),o.matrix.clone())}));
 const result=batchRepeatedBoxes(house,list),inst=result.find(o=>o.isInstancedMesh);assert.equal(result.length,4);assert.equal(inst.count,3);assert(inst.castShadow&&inst.receiveShadow);assert.equal(inst.material,material);
 const m=new THREE.Matrix4(),a=new THREE.Vector3(),b=new THREE.Vector3();
 for(let i=0;i<3;i++){const o=originals[i];assert.deepEqual(inst.geometry.attributes.position.array,o.positions);assert.deepEqual(inst.geometry.attributes.uv.array,o.uv);assert.deepEqual(inst.geometry.attributes.normal.array,o.normal);assert.deepEqual(inst.geometry.index.array,o.idx);inst.getMatrixAt(i,m);assert.deepEqual(m.elements,o.matrix.elements);
  for(let j=0;j<o.positions.length;j+=3){a.fromArray(o.positions,j).applyMatrix4(m);b.fromArray(o.positions,j).applyMatrix4(o.matrix);assert.deepEqual(a.toArray(),b.toArray());assert(inst.boundingSphere.containsPoint(a));}}
 assert.equal(result.reduce((a,o)=>a+o.geometry.index.count/3*(o.count??1),0),list.reduce((a,o)=>a+o.geometry.index.count/3,0));
});
test("renderer reuses only exactly equal typed fields; unequal Float32/Float64 changes are detected",()=>{
 assert(exactFieldEqual(Float32Array.of(1,2),Float32Array.of(1,2)));
 assert(!exactFieldEqual(Float64Array.of(1),Float64Array.of(1+Number.EPSILON)));
 assert(!exactFieldEqual(Float32Array.of(0),Float32Array.of(-0)));
 assert(!exactFieldEqual(Float32Array.of(1,2),Float32Array.of(1)));
});
test("tree bounds include arbitrary cantilever displacement and leaf flutter without fixed height-based truncation",()=>{
 const scene=new THREE.Scene(),tree={kind:"broadleaf",x:0,z:0,cell:0,height:8,radius:.18};
 const t={count:1,width:1,height:1,trees:[tree],habitat:Uint8Array.of(6),cellGrid:Int32Array.of(0)},v=createDetailedRegionalVegetation({scene,terrain:t});
 const s={time:0,weather:{calendar:{season:"summer"},windX:30,windZ:10},treeAlive:Uint8Array.of(1),treeFoliage:Float32Array.of(1),treeGeneration:Uint32Array.of(0)};v.update(s);
 const group=scene.children.find(o=>o.isGroup),leaf=group.children.find(o=>o.isInstancedMesh),bark=group.children.find(o=>!o.isInstancedMesh),r0=leaf.boundingSphere.radius,b0=bark.geometry.boundingSphere.radius;
 v.poseTrees([12],[9],s);assert(Math.abs(leaf.boundingSphere.radius-r0-15)<1e-7);assert(Math.abs(bark.geometry.boundingSphere.radius-b0-15)<1e-7);
 assert(flexRadius(2,12,9,.5)>17+.5*.12);assert.equal(v.stats().trees,1);v.dispose();
});
test("grass exact bound encloses all shader-bent blades on steep terrain and duplicate snapshots skip uploads",()=>{
 const scene=new THREE.Scene(),t={count:1,width:1,height:1,trees:[],habitat:Uint8Array.of(0),cellGrid:Int32Array.of(0)};let level=0;
 const v=createDetailedRegionalVegetation({scene,terrain:t,surfaceAt:(x,z)=>level+3*x-3*z}),s={time:0,turf:Float32Array.of(.3),water:Float32Array.of(0),ice:Float32Array.of(0),windX:Float32Array.of(25),windZ:Float32Array.of(25),weather:{calendar:{season:"summer"}}};
 v.update(s);const mesh=scene.children.find(o=>o.isInstancedMesh),g=mesh.geometry,p=g.attributes.position,a=g.attributes.grassAnchor,rank=g.attributes.grassRank,uv=g.attributes.uv,fill=g.attributes.turfFill.getX(0),m=new THREE.Matrix4(),pos=new THREE.Vector3(),anchor=new THREE.Vector3();mesh.getMatrixAt(0,m);
 const slopeX=g.attributes.turfSlope.getX(0),slopeZ=g.attributes.turfSlope.getY(0),smooth=(l,h,x)=>{const t=Math.max(0,Math.min(1,(x-l)/(h-l)));return t*t*(3-2*t);};
 for(let i=0;i<p.count;i++){
  const live=smooth(rank.getX(i)-.07,rank.getX(i)+.02,fill);anchor.fromBufferAttribute(a,i);pos.fromBufferAttribute(p,i).sub(anchor).multiplyScalar(live).add(anchor);pos.y+=anchor.x*slopeX+anchor.z*slopeZ;pos.applyMatrix4(m);
  const tip=uv.getY(i)**2*live;pos.x+=.15*tip*.99/Math.sqrt(2);pos.z+=.15*tip*.99/Math.sqrt(2);assert(mesh.boundingSphere.containsPoint(pos),"shader vertex outside bound");
 }
 const version=mesh.instanceMatrix.version;v.update({...s,turf:s.turf.slice()},{terrainChanged:false});assert.equal(mesh.instanceMatrix.version,version);
 level=1;v.update(s,{terrainChanged:true});assert(mesh.instanceMatrix.version>version);assert(v.stats().turfCells===1);v.dispose();
});


test("exact reconstructed corner changes invalidate only dependent terrain cells",async()=>{
 const {changedCornerCells}=await import("../js/island-region-render.js");
 const t={count:4,width:2,cellGrid:new Int32Array([0,1,2,3])},before=new Float32Array(27),after=before.slice();
 after[1]=Math.fround(.000001);assert.deepEqual(Array.from(changedCornerCells(t,before,after)),[1,0,0,0]);
 after[13]=Math.fround(.000002);assert.deepEqual(Array.from(changedCornerCells(t,before,after)),[1,1,1,1]);
 assert.deepEqual(Array.from(changedCornerCells(t,before,before)),[0,0,0,0]);
});
