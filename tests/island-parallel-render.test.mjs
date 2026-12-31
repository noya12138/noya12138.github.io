import test from "node:test";import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {createPeople} from "../js/island-people-render.js";
import {createTerrainFrameBuilder,waterRenderEligible,TERRAIN_TEXTURE_WIDTH as W,TERRAIN_TEXTURE_HEIGHT as H} from "../js/island-terrain-render.js";
import {createIslandWorld,terrainMesh,terrainHeight,trailZ,random01} from "../js/island-world.js";
import {createSoilRaster,buildFieldGrid,gridAt} from "../js/island-performance.js";
import {surfaceWaterSample} from "../js/island-surface-water.js";
import {reliefSampler} from "../js/island-systems.js";
import {fbm} from "../js/island-detail.js";
test("off-thread terrain computation matches original texture and expanded water mesh bytes",()=>{
 const w=createIslandWorld({seed:712});try{
  const v=w.renderSnapshot(),cells=v.fieldCells.map(c=>({...c})),c=cells.find(c=>!c.pondCell&&waterRenderEligible(c.p));
  c.surfaceV=.012;c.iceV=.004;c.relief=-.008;c.meshRelief=-.008;c.height-=.008;
  const palette=v.renderPalette,base=terrainMesh(),actual=createTerrainFrameBuilder(base)({cells,palette,terrainRevision:1}),grid=buildFieldGrid(cells);
  const noise=new Float32Array(W*H);for(let j=0;j<H;j++)for(let i=0;i<W;i++)noise[j*W+i]=fbm(i*.22,j*.22,123)*.65+random01(i+j*W+31784)*.35;
  const tex=new Uint8Array(W*H*4),rough=new Uint8Array(tex.length);createSoilRaster(W,H,noise,trailZ,random01,{extendTrail:true}).paint(grid,palette,tex,rough,{vegetation:true});
  assert.deepEqual(actual.tex,tex);assert.deepEqual(actual.rough,rough);
  const relief=reliefSampler(cells,terrainHeight),pos=new Float32Array(base.vertices),colors=new Float32Array(pos.length/3*4),indices=new Uint32Array(base.indices.length),liquid=new THREE.Color(0x729ca3),frozen=new THREE.Color(0xd7e9e7),color=new THREE.Color();
  let count=0,visible=0,depth=0;
  for(let i=0;i<pos.length/3;i++){const x=base.vertices[3*i],z=base.vertices[3*i+2],y=base.vertices[3*i+1]+relief.offset([x,z]),q=surfaceWaterSample((a,b)=>gridAt(grid,a,b),x,z,y,waterRenderEligible);pos[3*i+1]=y+q.depth+.004;const c=color.copy(liquid).lerp(frozen,q.ice);colors[4*i]=c.r;colors[4*i+1]=c.g;colors[4*i+2]=c.b;colors[4*i+3]=q.alpha;if(q.alpha>.03){visible++;depth=Math.max(depth,q.depth);}}
  for(let i=0;i<base.indices.length;i+=3){const [a,b,c]=[base.indices[i],base.indices[i+1],base.indices[i+2]];if(Math.max(colors[a*4+3],colors[b*4+3],colors[c*4+3])>0){indices[count++]=a;indices[count++]=b;indices[count++]=c;}}
  assert(visible>0&&count>0);assert.deepEqual(actual.water,{pos,colors,indices,visible,depth,count});
 }finally{w.dispose();}
});
test("opaque resident instancing preserves exact joint transforms and colors; fading stays unbatched",()=>{
 const scene=new THREE.Scene(),layout={plans:[{id:0,height:.34},{id:1,height:.36}]},people=createPeople(scene,layout),person=(id,arrival)=>({id,visible:true,arrival,p:[id,1],distance:2,yaw:.2,walking:true,gait:.23,wet:.4,needs:{fatigue:.2},coat:!!id,hat:true,scarf:false,umbrella:false,lantern:false,shortSleeves:!id}),v={residents:[person(0,1),person(1,1)],weatherNow:{wind:.3}};
 const check=()=>{const matrix=new THREE.Matrix4(),c=new THREE.Color();let count=0;for(const m of people.models)for(const part of m.fading){if(part.instance<0)continue;count++;const b=part.batch;b.mesh.getMatrixAt(part.instance,matrix);assert.deepEqual(matrix.elements,Array.from(new Float32Array(part.mesh.matrixWorld.elements)));b.mesh.getColorAt(part.instance,c);assert.deepEqual([c.r,c.g,c.b],Array.from(new Float32Array([part.mesh.material.color.r,part.mesh.material.color.g,part.mesh.material.color.b])));assert.equal(part.mesh.layers.mask,2);assert.equal(b.mesh.castShadow,part.shadow);}
 assert.equal(count,people.batches.reduce((n,b)=>n+b.mesh.count,0));return count;};
 people.update(v,()=>0,[],false);const full=check();assert(full>30);assert(people.batches.filter(b=>b.mesh.count).length<full/2);
 v.residents[1]=person(1,.4);people.update(v,()=>0,[],false);const fading=check();assert(fading<full);assert(people.models[1].fading.every(p=>p.instance===-1&&p.mesh.layers.mask===1));assert(people.models[1].materials.every(m=>m.transparent&&m.opacity===.4));
 v.residents[0].visible=false;people.update(v,()=>0,[],false);assert.equal(check(),0);assert(people.batches.every(b=>b.mesh.count===0));
});
