import test from "node:test";
import assert from "node:assert/strict";
import {createTerrain} from "../js/island-terrain.js";
import {outline,pond,puddles,buildingZones} from "../js/island-world.js";
test("bounded edge-distance uses only a mathematically irrelevant saturated part of the height function",()=>{
 const terrain=createTerrain(outline,pond,puddles,buildingZones),clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
 for(let j=0;j<80;j++)for(let i=0;i<100;i++){
  const p=[-9+i*.18,-6+j*.15];let d=Infinity;
  for(let k=0;k<outline.length;k++){const a=outline[k],b=outline[(k+1)%outline.length],dx=b[0]-a[0],dz=b[1]-a[1],q=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz),0,1);d=Math.min(d,Math.hypot(p[0]-a[0]-q*dx,p[1]-a[1]-q*dz));}
  assert.equal(terrain.edgeDistance(p),d);assert.equal(terrain.edgeDistance(p,1.1),Math.min(d,1.1));
 }
});

test("cached terrain height is bit-exact even across cache eviction and adjacent coordinates",()=>{
 const t=createTerrain(outline,pond,puddles,buildingZones),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};
 function original(p){
  const [x,z]=p,fp=Math.hypot((x-pond.x)/pond.rx,(z-pond.z)/pond.rz);if(fp<=1.04)return fp<=.72?-.31:fp<=.86?-.31+(fp-.72)/.14*.11:-.20+(fp-.86)/.18*.20;
  let d=Infinity;for(let i=0;i<outline.length;i++){const a=outline[i],b=outline[(i+1)%outline.length],dx=b[0]-a[0],dz=b[1]-a[1],q=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1);d=Math.min(d,Math.hypot(x-a[0]-q*dx,z-a[1]-q*dz));}
  let h=.08+.11*Math.sin(x*.52+.8)*Math.cos(z*.67)+.055*Math.cos(z*1.2+x*.25);
  h*=smooth(d/1.1)*smooth((fp-1.04)/.46);
  for(const b of buildingZones){const d=Math.hypot(x-clamp(x,b.x1,b.x2),z-clamp(z,b.z1,b.z2));h*=smooth(d/.58);}
  for(const [px,pz,rx,rz] of puddles){const d=Math.hypot((x-px)/(rx*1.45),(z-pz)/(rz*1.45));if(d<1)h=h*smooth(d)-.038*(1-smooth(d));}
  return h;
 }
 const p=[1.387,-1.539],v=original(p);assert.equal(t.height(p),v);
 for(let k=0;k<18000;k++){const q=[-8+(k%180)*.0883,-4.7+Math.floor(k/180)*.0941];assert.equal(t.height(q),original(q));}
 assert.equal(t.height(p),v);assert.equal(t.height([p[0]+1e-8,p[1]]),original([p[0]+1e-8,p[1]]));
});
