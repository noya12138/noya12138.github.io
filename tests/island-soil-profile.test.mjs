import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {createSoilSection,soilProfileAt,visibleSoilHorizons,soilHorizonColor,SOIL_HORIZONS,SOIL_DEPTH_M} from "../js/island-soil-profile.js";
import {WORLD} from "../js/island-core.js";
import {terrainMesh,terrainHeight,outline,pond,pondFactor,puddles,trailZ,treeSpecs,buildingZones} from "../js/island-world.js";
const context={height:terrainHeight,pondFactor,puddles,trailZ,treeSpecs,buildingZones};
const close=(a,b,e=1e-8)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`);
test("real shared perimeter produces a deeper dimensional soil profile without altering top mesh or solver geometry",()=>{
 const top=terrainMesh(),vertices=top.vertices.slice(),indices=top.indices.slice(),section=createSoilSection(top,context),s=section.stats;
 assert.deepEqual(top.vertices,vertices);assert.deepEqual(top.indices,indices);assert.equal(section.ring.length,246);assert(s.depthMinM>7.5&&s.depthMaxM<8.7&&s.depthMaxM>s.depthMinM+.3);assert.equal(s.topSeamError,0);
 assert.equal(s.rootDepthM,.60);assert.equal(s.aquiferBottomM,2.20);
 for(const p of section.profiles){assert.deepEqual(p.horizons.map(h=>h.code),SOIL_HORIZONS);close(p.horizons[0].topM,0);for(let i=0;i<p.horizons.length;i++){const h=p.horizons[i];assert(h.thicknessM>=0);close(h.bottomM-h.topM,h.thicknessM);if(i)close(h.topM,p.horizons[i-1].bottomM);}assert(p.horizons[1].thicknessM<=.30);assert(p.horizons[3].thicknessM>.35&&p.horizons[3].thicknessM<1.05);assert(p.horizons[4].topM<SOIL_DEPTH_M.aquiferBottom&&p.horizons[4].bottomM>SOIL_DEPTH_M.aquiferBottom);close(p.horizons.at(-1).bottomM,p.depthM);}
 const E=s.horizons.find(h=>h.code==="E");assert(E.present>0&&E.present<section.ring.length&&E.maxM>.05);
 console.log("actual soil section",{depth:[s.depthMinM,s.depthMaxM],boundary:s.boundaryVertices,topSeam:s.topSeamError,E:E.present});
});
test("conditional gley evidence is a stable Bg/Cg appearance near wet land, not a uniform moving groundwater band",()=>{
 const wet=[pond.x+pond.rx*1.3,pond.z],dry=[-6,-3],a=soilProfileAt(wet,{...context,waterTableDepthM:1.1}),b=soilProfileAt(wet,{...context,waterTableDepthM:2.2}),c=soilProfileAt(dry,context);
 assert(a.gley.strength>.3&&a.gley.topM>=a.horizons[3].topM&&a.gley.bottomM<=2.2);assert(c.gley.strength===0);
 assert.deepEqual(a.horizons,b.horizons);assert.deepEqual(a.gley,b.gley);assert.equal(a.waterTableDepthM,1.1);assert.equal(b.waterTableDepthM,2.2);
 const z=(a.gley.topM+a.gley.bottomM)*.5,dryTone=soilHorizonColor(a,"C",z),wetTone=soilHorizonColor(a,"C",z,1.0);assert(wetTone.every((v,i)=>v<=dryTone[i])&&wetTone.some((v,i)=>v<dryTone[i]));
});
test("erosion truncates the exposed upper horizon and deposition creates a mineral veneer; side/bottom share actual mesh vertices",()=>{
 const top=terrainMesh(),section=createSoilSection(top,context),current=top.vertices.slice(),N=section.ring.length,a=section.ring[0],b=section.ring[1],base=section.profiles[0],bedrockY=base.baseY-base.depthM/WORLD.lengthMeters;
 current[a*3+1]-=.12/WORLD.lengthMeters;current[b*3+1]+=.08/WORLD.lengthMeters;section.update(current);
 const av=section.visible[0],bv=section.visible[1];close(av.topDepthM,.12,2e-8);close(bv.horizons[0].thicknessM,.08,2e-8);assert(av.horizons[1].thicknessM===0&&av.horizons[2].thicknessM<base.horizons[1].thicknessM);assert(section.stats.topSeamError<1e-7);
 close(section.bottom.positions[4],bedrockY,1e-7);const stride=N+1;
 // Every adjoining band uses the same complete shared ring, including
 // an absent E or O wedge. The last bedrock ring is the exact underside.
 for(let k=0;k<section.layers.length-1;k++){const a=section.layers[k],b=section.layers[k+1],offset=a.slices*stride*3;for(let i=0;i<stride*3;i++)close(a.positions[offset+i],b.positions[i],1e-7);}
 const last=section.layers.at(-1),offset=last.slices*stride*3;for(let j=0;j<N;j++)for(let c=0;c<3;c++)close(last.positions[offset+j*3+c],section.bottom.positions[(j+1)*3+c],1e-7);
});
test("a wet-color refresh is read-only with respect to cutaway geometry and static profiles",()=>{
 const top=terrainMesh(),section=createSoilSection(top,context),before=section.layers.map(l=>({p:l.positions.slice(),uv:l.uv.slice(),colors:l.colors.slice(),base:l.baseColors.slice()})),stats=structuredClone(section.stats);
 section.update(top.vertices,()=>.80,{geometry:false});let changed=0;
 for(const [i,l] of section.layers.entries()){assert.deepEqual(l.positions,before[i].p);assert.deepEqual(l.uv,before[i].uv);assert.deepEqual(l.baseColors,before[i].base);if(l.colors.some((v,j)=>v!==before[i].colors[j]))changed++;}
 assert(changed>0);assert.deepEqual(section.stats,stats);
});
test("enlarged cutaway lower bound fits default orthographic framing on desktop and mobile across the orbit",()=>{
 const section=createSoilSection(terrainMesh(),context),framePoints=[];
 for(const [x,z] of outline)for(const y of [section.stats.lowestY,.32])for(const dx of [-.36,.36])for(const dz of [-.36,.36])framePoints.push(new THREE.Vector3(x+dx,y,z+dz));
 const cameraHome=new THREE.Vector3(10,11.77,16),target=new THREE.Vector3(0,.02,0),axis=new THREE.Vector3(0,1,0),homeAngle=Math.atan2(cameraHome.x-target.x,cameraHome.z-target.z)*180/Math.PI,camera=new THREE.OrthographicCamera(-10,10,6,-6,.1,100),envelope=[0,0,0];
 function orient(a){camera.position.copy(cameraHome).sub(target).applyAxisAngle(axis,(a-homeAngle)*Math.PI/180).add(target);camera.lookAt(target);camera.updateMatrixWorld(true);}
 for(let a=-80;a<=80;a+=.5){orient(a);for(const p of framePoints){const q=p.clone().applyMatrix4(camera.matrixWorldInverse);envelope[0]=Math.max(envelope[0],Math.abs(q.x));envelope[1]=Math.max(envelope[1],q.y);envelope[2]=Math.max(envelope[2],-q.y);}}
 for(const [w,h] of [[1440,900],[390,844],[600,340]]){const oy=h*(w<600?.43:.51),margin=.20,scale=Math.min(w/18.25,h/10.25,w/2/(envelope[0]+margin),oy/(envelope[1]+margin),(h-oy)/(envelope[2]+margin));camera.left=-w/scale/2;camera.right=w/scale/2;camera.top=oy/scale;camera.bottom=-(h-oy)/scale;camera.updateProjectionMatrix();
  for(const a of [-80,-40,0,homeAngle,40,80]){orient(a);for(let i=0;i<section.bottom.positions.length;i+=3){const p=new THREE.Vector3(...section.bottom.positions.slice(i,i+3)).project(camera);assert(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<1);}}
 }
});
