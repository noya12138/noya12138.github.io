import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {buildTreePlan,needleSpray,grassCellPatch,createDetailedRegionalVegetation} from "../js/island-region-vegetation-visual.js";
import {leafShape,wildlifeGeometry} from "../js/island-region-detail.js";
function spec(kind,cell=0){return {kind,cell,x:cell+.5-1.5,z:0,height:8,radius:.18}}
function area(g,s){
 const p=g.attributes.position,index=g.index.array,a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),v=new THREE.Vector3(...s);let total=0;
 for(let k=0;k<index.length;k+=3){a.fromBufferAttribute(p,index[k]).multiply(v);b.fromBufferAttribute(p,index[k+1]).multiply(v);c.fromBufferAttribute(p,index[k+2]).multiply(v);total+=a.sub(b).cross(c.sub(b)).length()*.5}return total;
}
test("old full mature canopies are exceeded, real twig hierarchy and SI-scale projected foliage area",()=>{
 for(const kind of ["broadleaf","riparian","conifer"]){
  const t=spec(kind),p=buildTreePlan(t),old=kind==="conifer"?1170:1380,g=p.needle?needleSpray():leafShape();
  assert(p.fullCount>=old,kind);assert(p.segments.length>=300,kind);assert(p.segments.some(e=>e.order===3));assert.equal(p.leafSites.length,Math.ceil(p.fullCount*1.15));
  const total=p.leafSites.slice(0,p.fullCount).reduce((a,v)=>a+area(g,v.s),0),ratio=total/p.leafArea;
  assert(ratio>.70&&ratio<1.25,kind+" projected-area ratio "+ratio);
  assert.deepEqual(p.leafSites.slice(0,3),buildTreePlan(t).leafSites.slice(0,3));
  if(p.needle)assert.equal(g.index.count/3,240); // 60 individually curved 4-triangle needles.
  else assert(p.leafLength>=.05&&p.leafLength<=.24);
  assert(p.leafSites.every((v,i)=>i===0||p.leafSites[i-1].rank<=v.rank));g.dispose();
 }
});
test("sixty individually ranked curved grass blades per real cell, stable roots",()=>{
 const g=grassCellPatch(87);
 assert.equal(g.userData.blades,60);assert.equal(g.index.count/3,360);
 assert.equal(g.attributes.grassAnchor.count,g.attributes.position.count);
 assert.equal(new Set(g.attributes.grassRank.array).size,60);
 for(let i=0;i<g.attributes.position.count;i++)assert(Math.abs(g.attributes.grassAnchor.getX(i))<=.5&&Math.abs(g.attributes.grassAnchor.getZ(i))<=.5);
 g.dispose();
});
test("moss shoots, fern leaflets, distinct shrub/flower and sedge tissues use explicit geometry and vertex colours",()=>{
 for(const id of ["moss","fern","shrub","forb","reed","macrophyte","sedge","meadowGrass","dryGrass"]){
  const g=wildlifeGeometry(id,"plant");assert(g.attributes.position.count>800,id);assert(g.attributes.color&&g.attributes.normal.count===g.attributes.position.count,id);const n=g.attributes.position.count;
  for(let i=0;i<n;i++)assert(Number.isFinite(g.attributes.position.getY(i)),id);
  g.dispose();
 }
});
test("physical foliage, tree life stages, litter, changing geometry and accepted shedding drive all visible stocks",()=>{
 const scene=new THREE.Scene(),terrain={count:3,width:3,height:1,trees:[spec("broadleaf",0),spec("conifer",1),spec("riparian",2)],habitat:Uint8Array.of(0,1,2),cellGrid:Int32Array.of(0,1,2)};
 let level=0;const vegetation=createDetailedRegionalVegetation({scene,terrain,surfaceAt:(x,z)=>level+.10*x});
 const snapshot={time:0,weather:{calendar:{season:"summer"},windX:.8,windZ:.3},treeFoliage:Float32Array.of(1,1,1),treeAlive:Uint8Array.of(1,1,1),treeGeneration:Uint32Array.of(0,0,0),treeLeafFallTotal:new Float64Array(3),treeDeadwood:new Float32Array(3),turf:Float32Array.of(.4,.4,.4),water:new Float32Array(3),treeLeafLitter:new Float32Array(3)};
 vegetation.update(snapshot);const start=vegetation.stats();assert(start.trees===3&&start.leaves>=2760&&start.needleSprays>=1170&&start.needleSprays*60===start.needles);assert.equal(start.turfCells,3);assert.equal(start.groundLeaves,0);
 const model=scene.children.find(o=>o.type==="Group"&&o.children.some(c=>c.isInstancedMesh));assert(model);
 const before=model.position.y;level=.25;
 const next={...snapshot,time:60,treeFoliage:Float32Array.of(.5,.8,.35),treeLeafFallTotal:Float64Array.of(.08,.04,.05),treeLeafLitter:Float32Array.of(.08,.04,.05),turf:Float32Array.of(0,.4,.4)};
 vegetation.update(next);const after=vegetation.stats();assert(after.leaves<start.leaves&&after.needleSprays<start.needleSprays);assert(after.projectedLeafAreaM2<start.projectedLeafAreaM2);assert(after.groundLeaves>0&&after.pendingLeafFalls>0);assert.equal(after.turfCells,2);assert(Math.abs(model.position.y-before-.25)<1e-8);
 vegetation.update(next);assert.equal(vegetation.stats().pendingLeafFalls,after.pendingLeafFalls);
 vegetation.poseTrees([.5,0,0],[0,.2,0],next);vegetation.setWind(3,.8,.3);assert(vegetation.stats().airLeaves>0);
 vegetation.setWind(150,.8,.3);assert.equal(vegetation.stats().pendingLeafFalls,0);assert.equal(vegetation.stats().airLeaves,0);
 const death={...next,time:160,treeFoliage:Float32Array.of(0,.8,.35),treeAlive:Uint8Array.of(0,1,1),treeDeadwood:Float32Array.of(10,0,0)};
 vegetation.update(death);assert.equal(vegetation.stats().trees,2);assert.equal(vegetation.stats().snag,1);
 const germination={...death,time:220,treeVisualHeight:Float32Array.of(.25,8,8),treeVisualRadius:Float32Array.of(.008,.18,.18),treeGeneration:Uint32Array.of(1,0,0),treeAlive:Uint8Array.of(1,1,1),treeFoliage:Float32Array.of(.6,.8,.35)};
 vegetation.update(germination);const seedling=vegetation.stats();assert.equal(seedling.trees,3);assert.equal(seedling.snag,1);assert(seedling.leaves<start.leaves);
 vegetation.dispose();assert.equal(scene.children.length,0);
});

test("potential empty tree slots do not allocate geometry or count as live stems",()=>{
 const tree={...spec("broadleaf"),potential:true,height:0,radius:0,leafCapacity:0},terrain={count:1,width:1,height:1,trees:[tree],habitat:Uint8Array.of(6),cellGrid:Int32Array.of(0)};
 const scene=new THREE.Scene(),v=createDetailedRegionalVegetation({scene,terrain,surfaceAt:()=>0}),s={time:0,weather:{calendar:{season:"spring"}},treeAlive:Uint8Array.of(0),treeVisualHeight:Float32Array.of(0),treeVisualRadius:Float32Array.of(0),treeDeadwood:Float32Array.of(0),treeFoliage:Float32Array.of(0),treeGeneration:Uint32Array.of(0)};
 v.update(s);assert.equal(scene.children.length,0);assert.equal(v.stats().trees,0);assert.equal(v.stats().branches,0);
 v.update({...s,time:60,treeAlive:Uint8Array.of(1),treeVisualHeight:Float32Array.of(.25),treeVisualRadius:Float32Array.of(.008),treeGeneration:Uint32Array.of(1),treeFoliage:Float32Array.of(.6)});
 assert.equal(v.stats().trees,1);assert(v.stats().leaves>0&&v.stats().leaves<1380);v.dispose();assert.equal(scene.children.length,0);
});

test("fallen wood geometry is funded by separate ground carbon and shrinks with actual decay, never resurrects a standing snag",()=>{
 const scene=new THREE.Scene(),tree=spec("broadleaf"),terrain={count:1,width:1,height:1,trees:[tree],habitat:Uint8Array.of(6),cellGrid:Int32Array.of(0)},v=createDetailedRegionalVegetation({scene,terrain,surfaceAt:(x,z)=>.08*x+.03*z});
 const s={time:0,weather:{calendar:{season:"autumn"}},treeAlive:Uint8Array.of(0),treeDeadwood:Float32Array.of(0),treeDownwood:Float32Array.of(18),treeDownHeight:Float32Array.of(8),treeDownRadius:Float32Array.of(.18),treeGeneration:Uint32Array.of(1),treeFoliage:Float32Array.of(0)};
 v.update(s);const a=v.stats();assert.equal(a.trees,0);assert.equal(a.snag,0);assert(a.downwoodLogs>=1);assert.equal(a.downwoodCarbonKg,18);assert(Math.abs(a.downwoodVolumeM3-36/610)<1e-12);
 const log=scene.children.find(o=>o.isInstancedMesh&&Array.isArray(o.material)),matrix=new THREE.Matrix4(),position=new THREE.Vector3(),orientation=new THREE.Quaternion(),scale=new THREE.Vector3();assert(log);
 let represented=0;for(let i=0;i<log.count;i++){log.getMatrixAt(i,matrix);matrix.decompose(position,orientation,scale);represented+=Math.PI*(1+.70+.70**2)/3*scale.x*scale.z*scale.y;}
 assert(Math.abs(represented-a.downwoodVolumeM3)<1e-7);
 v.update({...s,time:60,treeDownwood:Float32Array.of(6)});const b=v.stats();assert.equal(b.downwoodCarbonKg,6);assert(b.downwoodVolumeM3<a.downwoodVolumeM3);assert.equal(b.snag,0);assert(b.downwoodLogs>=1);
 v.update({...s,time:120,treeDownwood:Float32Array.of(0)});assert.equal(v.stats().downwoodLogs,0);assert.equal(v.stats().downwoodCarbonKg,0);assert.equal(v.stats().snag,0);v.dispose();assert.equal(scene.children.length,0);
});
