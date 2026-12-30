// Render-only interpolation, periodic cloud fades and the projection of
// the real movable plinth. No ecological state is modified.
import {rotatePoint,transformPoint} from "./island-materials.js?v=behavior-1";
const C=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=v=>{v=C(v,0,1);return v*v*(3-2*v);};
export function createCloudMotion(){
 let last=null,x=0,z=0,vx=0,vz=0,time=0;
 return {sample(now,at,reduced=false){
  const rx=at.driftX||0,rz=at.driftZ||0,wx=(at.windX||0)*.24,wz=(at.windZ||0)*.24;
  if(last===null||now<last||now-last>.5||reduced){last=now;x=rx;z=rz;vx=wx;vz=wz;return {x,z,time,dt:0};}
  const dt=now-last;last=now;time+=dt;
  // Wind predicts the motion between the 5 Hz field updates; damped feedback
  // follows the integral without ever reassigning the visible cloud position.
  const a=1-Math.exp(-dt/.28),gx=wx+C((rx+wx*.10-x)*1.6,-.36,.36),gz=wz+C((rz+wz*.10-z)*1.6,-.36,.36);
  const nx=vx+(gx-vx)*a,nz=vz+(gz-vz)*a;x+=(vx+nx)*.5*dt;z+=(vz+nz)*.5*dt;vx=nx;vz=nz;
  return {x,z,time,dt};
 }};
}
export function cloudPlacement(baseX,baseZ,x,z,width=19,depth=12){
 const wrap=(a,w)=>((a+w/2)%w+w)%w-w/2;
 const px=wrap(baseX+x,width),pz=wrap(baseZ+z,depth);
 return {x:px,z:pz,fade:ease((width/2-Math.abs(px))/2.8)*ease((depth/2-Math.abs(pz))/2.0)};
}
export function foundationProjection(t,cx,cz){
 const center=transformPoint([cx,.09,cz],t),u=rotatePoint([1.31,0,0],t.q),v=rotatePoint([0,0,.615],t.q),det=u[0]*v[2]-v[0]*u[2];
 return {center:[center[0],center[2]],inverse:[v[2]/det,-v[0]/det,-u[2]/det,u[0]/det],plane:[center[1],u[1],v[1]]};
}
export function foundationCovers(project,p){
 const dx=p[0]-project.center[0],dz=p[2]-project.center[1],a=project.inverse[0]*dx+project.inverse[1]*dz,b=project.inverse[2]*dx+project.inverse[3]*dz;
 return Math.max(Math.abs(a),Math.abs(b))<=1&&p[1]>=project.plane[0]+a*project.plane[1]+b*project.plane[2]-.012;
}
export function smoothLeafWind(previous,target,dt,reduced=false){
 return reduced?0:previous+(C(target,0,1)-previous)*(1-Math.exp(-Math.max(0,dt)/.23));
}
