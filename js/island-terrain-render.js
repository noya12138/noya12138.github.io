// Pure terrain display calculations shared by the main fallback and a Worker.
import * as THREE from "../vendor/three/three.module.js";
import {ACTIVE_LAYOUT} from "./island-layout.js?v=worker-1";
import {buildFieldGrid,gridAt,createSoilRaster} from "./island-performance.js?v=worker-1";
import {surfaceWaterSample} from "./island-surface-water.js?v=worker-1";
import {reliefSampler} from "./island-systems.js?v=worker-1";
import {fbm} from "./island-detail.js?v=growth-1";
import {random01,trailZ,onIsland,pondFactor,buildingZones,terrainMesh,terrainHeight} from "./island-world.js?v=worker-1";
export const TERRAIN_TEXTURE_WIDTH=Math.round(240*ACTIVE_LAYOUT.sx),TERRAIN_TEXTURE_HEIGHT=Math.round(144*ACTIVE_LAYOUT.sz);
export const waterRenderEligible=p=>onIsland(p)&&pondFactor(p)>1.06&&!buildingZones.some(b=>p[0]>=b.x1-.04&&p[0]<=b.x2+.04&&p[1]>=b.z1-.04&&p[1]<=b.z2+.04);
export function createTerrainFrameBuilder(base=terrainMesh()){
 const w=TERRAIN_TEXTURE_WIDTH,h=TERRAIN_TEXTURE_HEIGHT,noise=new Float32Array(w*h);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)noise[j*w+i]=fbm(i*.22,j*.22,123)*.65+random01(i+j*w+31784)*.35;
 const raster=createSoilRaster(w,h,noise,trailZ,random01,{extendTrail:true});
 const liquid=new THREE.Color(0x729ca3),frozen=new THREE.Color(0xd7e9e7),color=new THREE.Color();
 let rev=-1,height=null;
 return ({cells,palette,terrainRevision})=>{
  const grid=buildFieldGrid(cells),tex=new Uint8Array(w*h*4),rough=new Uint8Array(tex.length);
  raster.paint(grid,palette,tex,rough,{vegetation:true});
  if(!grid.some(c=>c&&!c.pondCell&&(c.surfaceV+c.iceV)/.36>.001125&&waterRenderEligible(c.p)))return {tex,rough,water:{visible:0,depth:0,count:0}};
  if(rev!==terrainRevision||!height){height=reliefSampler(cells,terrainHeight);rev=terrainRevision;}
  const pos=new Float32Array(base.vertices),colors=new Float32Array(pos.length/3*4),indices=new Uint32Array(base.indices.length),at=(a,b)=>gridAt(grid,a,b);
  let visible=0,depth=0,count=0;
  for(let i=0;i<pos.length/3;i++){const x=base.vertices[3*i],z=base.vertices[3*i+2],y=base.vertices[3*i+1]+height.offset([x,z]),q=surfaceWaterSample(at,x,z,y,waterRenderEligible);pos[3*i+1]=y+q.depth+.004;const c=color.copy(liquid).lerp(frozen,q.ice);colors[4*i]=c.r;colors[4*i+1]=c.g;colors[4*i+2]=c.b;colors[4*i+3]=q.alpha;if(q.alpha>.03){visible++;depth=Math.max(depth,q.depth);}}
  const idx=base.indices;for(let i=0;i<idx.length;i+=3){const a=idx[i],b=idx[i+1],c=idx[i+2];if(Math.max(colors[4*a+3],colors[4*b+3],colors[4*c+3])>0){indices[count++]=a;indices[count++]=b;indices[count++]=c;}}
  return {tex,rough,water:{pos,colors,indices,visible,depth,count}};
 };
}
