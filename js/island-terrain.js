import {mosaicProfile,OLD_EXPANDED} from "./island-mosaic.js?v=layout-32";
// Shared height field used by hydrology, WebGL and Rapier.
// Coordinates are simulation metres; time is accelerated for the miniature island.
import {COMPACT_OUTLINE,polygonContains,ACTIVE_LAYOUT} from "./island-layout.js?v=layout-32";
export function createTerrain(outline,pond,puddles,buildingZones,layout=ACTIVE_LAYOUT){
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v)),smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};
  const f=([x,z])=>Math.hypot((x-pond.x)/pond.rx,(z-pond.z)/pond.rz);
  function edgeDistanceFor(p,boundary){let d=Infinity;for(let i=0;i<boundary.length;i++){const a=boundary[i],b=boundary[(i+1)%boundary.length],dx=b[0]-a[0],dz=b[1]-a[1],q=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz),0,1);d=Math.min(d,Math.hypot(p[0]-a[0]-q*dx,p[1]-a[1]-q*dz));}return d;}
  const edgeDistance=p=>edgeDistanceFor(p,outline);
  function height(p){
    const [x,z]=p,fp=f(p);
    if(fp<=1.04)return fp<=.72?-.31:fp<=.86?-.31+(fp-.72)/.14*.11:-.20+(fp-.86)/.18*.20;
    // Shared low ridges, sheltered inland slope, drainage hollows. Foundations
    // and cliff edges stay flush so the physical and visible geometry agree.
    let h=.08+.11*Math.sin(x*.52+.8)*Math.cos(z*.67)+.055*Math.cos(z*1.2+x*.25);
    if(layout.expanded){
      // Keep the old inner land continuous, then introduce a low external
      // ridge behind the houses and rain-fed depressions in the outer land.
      const inner=polygonContains(COMPACT_OUTLINE,p),distance=edgeDistanceFor(p,COMPACT_OUTLINE);
      if(inner)h*=smooth(distance/1.1);
      else{const ridge=.32*Math.exp(-((x*.15)**2+((z+5.15)/1.1)**2)),west=.24*Math.exp(-(((x+8.45)/1.05)**2+((z-3.05)/1.15)**2)),east=.18*Math.exp(-(((x-7.9)/1.35)**2+((z-4.5)/.75)**2));h=(h+ridge-west-east)*smooth(distance/.85)*smooth(edgeDistance(p)/.8);}
      h*=smooth((fp-1.04)/.46);
    }else h*=smooth(edgeDistance(p)/1.1)*smooth((fp-1.04)/.46);
    if(layout.mosaic&&!polygonContains(OLD_EXPANDED,p)){const d=edgeDistanceFor(p,OLD_EXPANDED),profile=mosaicProfile(p);h+=profile.height*smooth(d/.85)*smooth(edgeDistance(p)/.75);}
    for(const b of buildingZones){const d=Math.hypot(x-clamp(x,b.x1,b.x2),z-clamp(z,b.z1,b.z2));h*=smooth(d/.58);}
    for(const [px,pz,rx,rz] of puddles){const d=Math.hypot((x-px)/(rx*1.45),(z-pz)/(rz*1.45));if(d<1)h=h*smooth(d)-.038*(1-smooth(d));}
    return h;
  }
  let cached;
  function mesh(){
    if(cached)return cached;
    // Clip each grid square to the exact convex island polygon, share indexed
    // vertices, and sample the same height function everywhere.
    const step=.22,verts=[],indices=[],map=new Map();
    function index(p){const x=Math.round(p[0]*1e6)/1e6,z=Math.round(p[1]*1e6)/1e6,k=x+","+z;if(!map.has(k)){map.set(k,verts.length/3);verts.push(x,height([x,z]),z);}return map.get(k);}
    const b=layout.terrainBounds;
    for(let x=b.minX;x<b.maxX;x+=step)for(let z=b.minZ;z<b.maxZ;z+=step){
      let poly=[[x,z],[x+step,z],[x+step,z+step],[x,z+step]];
      for(let i=0;i<outline.length&&poly.length;i++){const A=outline[i],B=outline[(i+1)%outline.length],cross=p=>(B[0]-A[0])*(p[1]-A[1])-(B[1]-A[1])*(p[0]-A[0]);const next=[];
        for(let j=0;j<poly.length;j++){const a=poly[j],b=poly[(j+1)%poly.length],da=cross(a),db=cross(b),ia=da>=-1e-9,ib=db>=-1e-9;if(ia)next.push(a);if(ia!==ib){const t=da/(da-db);next.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}}poly=next;
      }
      if(poly.length<3)continue;const a=index(poly[0]);for(let i=1;i<poly.length-1;i++){const b=index(poly[i]),c=index(poly[i+1]);if(a!==b&&b!==c&&a!==c)indices.push(a,c,b);}
    }
    cached={vertices:new Float32Array(verts),indices:new Uint32Array(indices)};return cached;
  }
  function pondExtent(level){return level<=-.31?0:level<=-.20?.72+(level+.31)/.11*.14:level<=0?.86+(level+.20)/.20*.18:Math.min(1.13,1.04+level*1.5);}
  function pondArea(level){return Math.PI*pond.rx*pond.rz*pondExtent(level)**2;}
  const stages=[];let volume=0;const dz=.005;for(let i=0;i<=70;i++){const y=-.31+i*dz;if(i>0)volume+=(pondArea(y-dz)+pondArea(y))*.5*dz;stages.push({y,volume});}
  const capacity=stages.at(-1).volume;
  function pondLevel(v){v=clamp(v,0,capacity);for(let i=1;i<stages.length;i++){const b=stages[i];if(v<=b.volume){const a=stages[i-1];return a.y+(b.y-a.y)*(v-a.volume)/Math.max(1e-12,b.volume-a.volume);}}return stages.at(-1).y;}
  return Object.freeze({height,mesh,edgeDistance,pondExtent,pondArea,pondLevel,capacity,pondFloor:-.31});
}
