import * as THREE from "../vendor/three/three.module.js";
import {VELOCITY_TO_MS} from "./island-core.js?v=0.1.11.0";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
// Reference aerodynamic load with bounded compliance. Visualization only.
export function windDeflectionTarget(wx,wz,{limit=.13,pressureScale=18,density=1.225}={}){
 const speed=Math.hypot(wx,wz);if(!(speed>1e-10))return [0,0];
 const q=.5*density*(speed*VELOCITY_TO_MS)**2,m=limit*q/(q+pressureScale);
 return [m*wx/speed,m*wz/speed];
}
function oscillator(x,v,target,dt,omega,damping){
 const decay=omega*damping,freq=omega*Math.sqrt(1-damping*damping),a=x-target,b=(v+decay*a)/freq,e=Math.exp(-decay*dt),c=Math.cos(freq*dt),s=Math.sin(freq*dt);
 return [target+e*(a*c+b*s),e*((-decay*a+freq*b)*c+(-decay*b-freq*a)*s)];
}
export function createSoftWind({limit=.13,pressureScale=18,omega=6,damping=.75}={}){
 let last=null,x=0,z=0,vx=0,vz=0;
 return {sample(t,wx,wz,reduced=false,density=1.225){
 if(last===null||t<last||reduced){last=t;x=z=vx=vz=0;return {x,z,vx,vz};}
 const dt=C(t-last,0,.25);last=t;const [tx,tz]=windDeflectionTarget(wx,wz,{limit,pressureScale,density});
 if(dt){[x,vx]=oscillator(x,vx,tx,dt,omega,damping);[z,vz]=oscillator(z,vz,tz,dt,omega,damping);}
 const r=Math.hypot(x,z);if(r>limit){x*=limit/r;z*=limit/r;}
 return {x,z,vx,vz};
 }};
}
export function localWind(wx,wz,yaw){const c=Math.cos(yaw),s=Math.sin(yaw);return [c*wx-s*wz,s*wx+c*wz];}
export function rootedFlexAt(y,height,x,z){const k=C(y/Math.max(height,1e-6)),a=k*k;return [a*x,a*z];}
// Quadratic rooted deformation shared by visible and depth passes.
export function installRootedFlex(material,depthMaterial,uniforms){
 const patch=shader=>{
  shader.uniforms.islandSoftTip=uniforms.tip;shader.uniforms.islandSoftHeight=uniforms.height;
  shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nuniform vec2 islandSoftTip; uniform float islandSoftHeight; float islandSoftT(float y){return clamp(y/max(islandSoftHeight,0.0001),0.,1.);}");
  shader.vertexShader=shader.vertexShader.replace("#include <beginnormal_vertex>","#include <beginnormal_vertex>\nfloat softN=islandSoftT(position.y); float softD=position.y>0.&&position.y<islandSoftHeight?2.*softN/islandSoftHeight:0.; objectNormal.y-=softD*dot(islandSoftTip,objectNormal.xz);objectNormal=normalize(objectNormal);");
  shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nfloat softT=islandSoftT(transformed.y);transformed.xz+=islandSoftTip*softT*softT;");
 };for(const mat of [material,depthMaterial])if(mat){mat.onBeforeCompile=patch;mat.customProgramCacheKey=()=>"compact-rooted-wind-v1";}
}
export function rootedGroupWind(group,{height,limit=.13,pressureScale=18,omega=6,damping=.75}={}){
 const uniforms={tip:{value:new THREE.Vector2()},height:{value:height}},motion=createSoftWind({limit,pressureScale,omega,damping});
 group.traverse(o=>{if(!o.isMesh||o.isInstancedMesh)return;o.material=o.material.clone();o.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:o.material.side});installRootedFlex(o.material,o.customDepthMaterial,uniforms);o.geometry.computeBoundingSphere();o.geometry.boundingSphere.radius+=limit+.002;});
 return {sample(t,wx,wz,reduced=false,density=1.225){const d=motion.sample(t,wx,wz,reduced,density);uniforms.tip.value.set(d.x,d.z);return d;}};
}
