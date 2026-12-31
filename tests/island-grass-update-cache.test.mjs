import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {createGrassUpdater} from "../js/island-grass-update-cache.js";
import {createGrassSlots} from "../js/island-grass-sites.js";
import {turfAppearance} from "../js/island-vegetation.js";
import {gridAt,buildFieldGrid} from "../js/island-performance.js";
import {fieldFractionX,fieldFractionZ} from "../js/island-core.js";
import {REFUGE,clamp,smooth,dist,terrainHeight} from "../js/island-world.js";
import {reliefSampler} from "../js/island-systems.js";
const palette={grass3:"#537756",grass2:"#6c9551"};
const grassSpecs=createGrassSlots();
function groups(){
 const geo=new THREE.BufferGeometry(),mat=new THREE.MeshBasicMaterial();
 return Array.from({length:9},(_,variant)=>{const entries=grassSpecs.filter(p=>p.variant===variant);return {mesh:new THREE.InstancedMesh(geo,mat,entries.length),entries};});
}
function baseline(grasses){
 const tmp=new THREE.Object3D(),color=new THREE.Color();
 return (fieldGrid,staticHeight,revision,p)=>{
  const leaf=new THREE.Color(p.grass3),grass2=new THREE.Color(p.grass2),dryColor=new THREE.Color(0xb6a06b),snowColor=new THREE.Color(0xe2eae2);
  function smoothTurf(x,z){const fi=fieldFractionX(x),fj=fieldFractionZ(z),ix=Math.floor(fi),iz=Math.floor(fj),dx=fi-ix,dz=fj-iz;let total=0,grassShoot=0,snow=0,soilTemp=0,moisture=0;for(let a=0;a<2;a++)for(let b=0;b<2;b++){const c=gridAt(fieldGrid,ix+a,iz+b);if(!c)continue;const w=(a?dx:1-dx)*(b?dz:1-dz);total+=w;grassShoot+=w*(c.grassShoot??0);snow+=w*c.snow;soilTemp+=w*c.soilTemp;moisture+=w*c.moisture;}return total?{grassShoot:grassShoot/total,snow:snow/total,soilTemp:soilTemp/total,moisture:moisture/total}:gridAt(fieldGrid,Math.round(fi),Math.round(fj));}
  let visible=0,heightSum=0;
  for(const {mesh:m,entries} of grasses){let count=0;const limit=entries.length;
   for(let i=0;i<limit;i++){const p=entries[i];if(dist([p.x,p.z],REFUGE.p)<.27)continue;const c=smoothTurf(p.x,p.z),grown=turfAppearance(c),rank=p.rank,density=clamp(grown.density*p.margin,0,1),emerge=smooth((density-rank)/.12);
    if(emerge<.012||grown.height<=0)continue;
    tmp.position.set(p.x,staticHeight([p.x,p.z],p.base)+.008,p.z);tmp.rotation.set(0,p.rot,.07);tmp.scale.set(p.scale*Math.sqrt(emerge),grown.height*p.scale*emerge,p.scale*Math.sqrt(emerge));tmp.updateMatrix();m.setMatrixAt(count,tmp.matrix);
    color.copy(leaf).lerp(grass2,p.tone*.57).lerp(dryColor,grown.dry*.8).lerp(snowColor,grown.snow*.8);m.setColorAt(count,color);count++;heightSum+=grown.height*emerge;}
   m.count=count;visible+=count;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;
  }return {visible,heightSum};
 };
}
function scenario(mode){
 const cells=[];for(let i=0;i<28;i++)for(let j=0;j<18;j++){
  if((i*13+j*7)%17===0)continue;const w=(Math.sin(i*.8+j*.53)+1)*.5;
  cells.push({i,j,grassShoot:mode===2?0:mode===4?.014:w*.007+.00003*mode,snow:mode===1?.67*w:0,soilTemp:mode===1?-4:12+w*15,moisture:.2+w*.65,meshRelief:mode===3?w*.018:0});
 }
 const grid=buildFieldGrid(cells),relief=reliefSampler(cells,terrainHeight);
 return [grid,(p,base)=>base+relief.offset(p),mode,{...palette,grass3:mode===1?"#c4d9c4":palette.grass3}];
}
function compare(groups1,groups2){
 for(let i=0;i<9;i++){
  const a=groups1[i].mesh,b=groups2[i].mesh;assert.equal(a.count,b.count);
  assert.deepEqual(new Uint8Array(a.instanceMatrix.array.buffer),new Uint8Array(b.instanceMatrix.array.buffer));
  if(a.instanceColor)assert.deepEqual(new Uint8Array(a.instanceColor.array.buffer),new Uint8Array(b.instanceColor.array.buffer));else assert.equal(b.instanceColor,null);
 }
}
test("all exact visible and inactive grass matrix/color bits through field, snow, relief, bare and regrowth changes",()=>{
 const a=groups(),b=groups(),u=baseline(a),v=createGrassUpdater(b);
 for(const mode of [0,1,2,3,4,1,0]){const s=scenario(mode),old=u(...s),current=v(...s);assert.equal(current.visible,old.visible);assert.equal(current.heightSum,old.heightSum);compare(a,b);}
 const s=scenario(0);for(const {mesh:m} of b){m.instanceMatrix.clearUpdateRanges();m.instanceColor?.clearUpdateRanges();}
 const versions=b.map(g=>[g.mesh.instanceMatrix.version,g.mesh.instanceColor.version]),unchanged=v(...s);assert.equal(unchanged.matrixDirty,0);assert.equal(unchanged.colorDirty,0);
 for(let i=0;i<9;i++)assert.deepEqual([b[i].mesh.instanceMatrix.version,b[i].mesh.instanceColor.version],versions[i]);
 console.log({slots:grassSpecs.length,unchanged});
});
test("same terrain version but changed grid values or palette must trigger an exact update",()=>{
 const a=groups(),b=groups(),u=baseline(a),v=createGrassUpdater(b);
 const x=scenario(0),y=scenario(4);y[2]=x[2];y[1]=x[1];
 for(const s of [x,y,[...y.slice(0,3),{grass3:"#884422",grass2:"#883311"}],x]){u(...s);v(...s);compare(a,b);}
});
