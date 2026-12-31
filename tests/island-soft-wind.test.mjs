import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {windDeflectionTarget,createSoftWind,localWind,rootedFlexAt,installRootedFlex} from "../js/island-soft-wind.js";
import {leafFlutter} from "../js/island-detail.js";
import {fieldOpticalTexture,installGrassOptics} from "../js/island-optical-render.js";
test("soft vegetation and cloth loads follow local direction and rise with dynamic pressure; root is fixed",()=>{
 const a=windDeflectionTarget(1,0),b=windDeflectionTarget(5,0),c=windDeflectionTarget(-5,0);
 assert(a[0]>0&&b[0]>a[0]&&b[0]<.13);assert.equal(c[0],-b[0]);assert.equal(c[1],0);
 assert.deepEqual(rootedFlexAt(0,.48,.1,.05),[0,0]);assert.deepEqual(rootedFlexAt(.48,.48,.1,.05),[.1,.05]);assert(Math.abs(localWind(1,0,Math.PI/2)[1]-1)<1e-12);
 const m=createSoftWind();m.sample(0,5,0);let prev=0;
 for(let i=1;i<120;i++){const d=m.sample(i/60,5,0);assert(Math.abs(d.x-prev)<.035&&Math.hypot(d.x,d.z)<=.13+1e-12);prev=d.x;}
 assert(prev>0);const first=m.sample(2,-5,0);assert(first.x>0);
 for(let i=121;i<=240;i++)prev=m.sample(i/60,-5,0).x;assert(prev<0);
 assert.deepEqual(m.sample(5,10,0,true),{x:0,z:0,vx:0,vz:0});
});
test("soft stem and leaf visible/depth shaders share rooted deformation and directional uniform",()=>{
 const m=new THREE.MeshStandardMaterial(),depth=new THREE.MeshDepthMaterial(),u={tip:{value:new THREE.Vector2()},height:{value:.5}};installRootedFlex(m,depth,u);
 const make=()=>({uniforms:{},vertexShader:"#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>"});
 const a=make(),b=make();m.onBeforeCompile(a);depth.onBeforeCompile(b);
 assert.equal(a.vertexShader,b.vertexShader);assert.equal(a.uniforms.islandSoftTip,u.tip);assert.match(a.vertexShader,/softT\*softT/);
 const leafM=new THREE.MeshStandardMaterial(),leafD=new THREE.MeshDepthMaterial(),flex=leafFlutter(leafM,leafD),l=make(),d=make();leafM.onBeforeCompile(l);leafD.onBeforeCompile(d);
 assert.equal(l.vertexShader,d.vertexShader);assert.equal(l.uniforms.islandLeafDirection,flex.direction);assert.match(l.vertexShader,/petiole\*islandLeafFlex/);assert.match(l.vertexShader,/objectNormal.y/);
});
test("render wind field preserves small signed velocities in Float32 and grass pressure follows vector",()=>{
 const f=fieldOpticalTexture();f.update([{i:0,j:0,windX:.00125,windZ:-.0025,moisture:.4}]);
 assert(f.windTexture.image.data instanceof Float32Array);assert.equal(f.windTexture.image.data[0],Math.fround(.00125));assert.equal(f.windTexture.image.data[1],Math.fround(-.0025));
 const m=new THREE.MeshStandardMaterial(),s={uniforms:{},vertexShader:"#include <common>\n#include <begin_vertex>",fragmentShader:"#include <common>\n#include <roughnessmap_fragment>"};installGrassOptics(m,f);m.onBeforeCompile(s);assert.match(s.vertexShader,/pressure=pow\(speed\/5.8,2.\)/);assert.match(s.vertexShader,/islandGrassFlow/);f.dispose();
});
