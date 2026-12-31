// Shared height field used by hydrology, WebGL and Rapier.
// Coordinates are simulation metres; time is accelerated for the miniature island.
export function createTerrain(outline,pond,puddles,buildingZones){
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v)),smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};
  const f=([x,z])=>Math.hypot((x-pond.x)/pond.rx,(z-pond.z)/pond.rz);
  const edges=outline.map((a,i)=>{const b=outline[(i+1)%outline.length],dx=b[0]-a[0],dz=b[1]-a[1];return {x:a[0],z:a[1],dx,dz,sq:dx*dx+dz*dz};});
  // Height only uses distance up to 1.1; beyond that smooth() is exactly 1.
  // Skip hypot only when an axis residual alone already proves the bound.
  function edgeDistance(p,cap=Infinity){let d=cap;const [x,z]=p;for(const e of edges){const px=x-e.x,pz=z-e.z,q=clamp((px*e.dx+pz*e.dz)/e.sq,0,1),rx=px-q*e.dx,rz=pz-q*e.dz;if(Math.abs(rx)>=d||Math.abs(rz)>=d)continue;d=Math.min(d,Math.hypot(rx,rz));}return d;}
  function rawHeight(p){
    const [x,z]=p,fp=f(p);
    if(fp<=1.04)return fp<=.72?-.31:fp<=.86?-.31+(fp-.72)/.14*.11:-.20+(fp-.86)/.18*.20;
    // Shared low ridges, sheltered inland slope, drainage hollows. Foundations
    // and cliff edges stay flush so the physical and visible geometry agree.
    let h=.08+.11*Math.sin(x*.52+.8)*Math.cos(z*.67)+.055*Math.cos(z*1.2+x*.25);
    h*=smooth(edgeDistance(p,1.1)/1.1)*smooth((fp-1.04)/.46);
    for(const b of buildingZones){const d=Math.hypot(x-clamp(x,b.x1,b.x2),z-clamp(z,b.z1,b.z2));h*=smooth(d/.58);}
    for(const [px,pz,rx,rz] of puddles){const d=Math.hypot((x-px)/(rx*1.45),(z-pz)/(rz*1.45));if(d<1)h=h*smooth(d)-.038*(1-smooth(d));}
    return h;
  }
  // The base terrain is static. Cache only exact coordinate pairs (no snapping).
  // Limit memory even when moving residents generate continuously new positions.
  const heightCache=new Map();let heightCount=0;
  function height(p){const [x,z]=p;let row=heightCache.get(x);if(row?.has(z))return row.get(z);
    const value=rawHeight(p);
    if(heightCount>=16384){heightCache.clear();heightCount=0;row=null;}
    if(!row){row=new Map();heightCache.set(x,row);}
    row.set(z,value);heightCount++;return value;
  }
  let cached;
  function mesh(){
    if(cached)return cached;
    // Clip each grid square to the exact convex island polygon, share indexed
    // vertices, and sample the same height function everywhere.
    const step=.22,verts=[],indices=[],map=new Map();
    function index(p){const x=Math.round(p[0]*1e6)/1e6,z=Math.round(p[1]*1e6)/1e6,k=x+","+z;if(!map.has(k)){map.set(k,verts.length/3);verts.push(x,height([x,z]),z);}return map.get(k);}
    for(let x=-8.2;x<8.2;x+=step)for(let z=-5.1;z<5.1;z+=step){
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
