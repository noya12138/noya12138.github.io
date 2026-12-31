// A representative, read-only geological cutaway. It does not allocate new
// mineral, water, carbon or nutrient inventories. The actual hydrology remains
// the root-zone + aquifer model; O/A/E/B/C/R are a terrain-context illustration.
// Gley is a conditional redox appearance of B/C, not a mandatory seventh layer.
import {WORLD,SOIL_PROFILE} from "./island-core.js?v=0.1.11.2";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=C(x);return x*x*(3-2*x);},mix=(a,b,t)=>a+(b-a)*t,L=WORLD.lengthMeters;
const rand=(a,b,seed=0)=>{const v=Math.sin(a*127.1+b*311.7+seed*67.3)*43758.5453;return v-Math.floor(v);};
function noise(x,z,seed){const a=Math.floor(x),b=Math.floor(z),u=smooth(x-a),v=smooth(z-b);return mix(mix(rand(a,b,seed),rand(a+1,b,seed),u),mix(rand(a,b+1,seed),rand(a+1,b+1,seed),u),v);}
const field=(x,z,seed)=>.63*noise(x,z,seed)+.27*noise(x*2.09,z*2.09,seed+19)+.10*noise(x*5.1,z*5.1,seed+53);
export const SOIL_HORIZONS=Object.freeze(["O","A","E","B","C","R"]);
export const SOIL_DEPTH_M=Object.freeze({root:SOIL_PROFILE.rootDepthM,aquiferBottom:SOIL_PROFILE.rootDepthM+SOIL_PROFILE.aquiferDepthM});
export function soilProfileAt(p,{height=()=>0,pondFactor=()=>100,trailZ=()=>100,treeSpecs=[],puddles=[],buildingZones=[],waterTableDepthM=null}={}){
 const [x,z]=p,baseY=height(p),h=.15,
  slope=Math.hypot((height([x+h,z])-height([x-h,z]))/(2*h),(height([x,z+h])-height([x,z-h]))/(2*h)),
  substrate=field(x*.31,z*.31,103),patch=field(x*.69,z*.69,401),fine=field(x*1.7,z*1.7,719),
  tree=Math.max(0,...treeSpecs.map(([tx,tz,size=1])=>Math.exp(-((x-tx)**2+(z-tz)**2)/Math.max(.2,(size*.85)**2)))),
  path=1-smooth((Math.abs(z-trailZ(x))-.20)/.26),
  built=buildingZones.some(b=>x>=b.x1-.10&&x<=b.x2+.10&&z>=b.z1-.10&&z<=b.z2+.10),
  hollow=Math.max(0,...puddles.map(([px,pz,rx,rz])=>C(1-Math.hypot((x-px)/(rx+.60),(z-pz)/(rz+.50))))),
  bank=smooth((2.65-pondFactor(p))/1.60),stable=(1-smooth((slope-.045)/.32))*(1-.72*path)*(built?.15:1),
  hydro=C((.78*bank+.82*hollow)*(1-.72*smooth(slope/.30))),
  // O is patchy, especially beneath trees; exposed paths lack a true litter
  // horizon. A stays within the representative upper 0–30 cm.
  organic=(.012+.075*tree+.014*patch)*stable*(1-.45*hydro),O=organic<.006?0:organic,
  A=C(.095+.115*stable+.055*tree+.035*patch+.035*hollow-.07*path,.075,.30),
  // Eluviation is not universal. Avoid it on paths, foundations, strongly
  // eroded slopes and strongly gleyed sites; moderate drainage/humidity and
  // organic input support a lens of lighter leached mineral soil.
  leach=stable*(.27+.55*tree+.38*bank)*(.58+.72*substrate)*(1-.70*hydro),
  E=leach>.34?.21*smooth((leach-.34)/.42):0,
  B=C(.42+.28*substrate+.16*stable+.14*hydro+.08*(patch-.5),.36,1.01),
  topC=O+A+E+B,topR=C(2.8+1.1*substrate+.55*hydro-.25*slope+.24*(fine-.5),2.65,4.30),
  parent=Math.max(1.15,topR-topC),
  total=7.60+.92*substrate+.22*(patch-.5),Rrock=Math.max(3,total-topC-parent),
  sizes=[O,A,E,B,parent,Rrock],horizons=[],rootDepthM=SOIL_DEPTH_M.root,aquiferBottomM=SOIL_DEPTH_M.aquiferBottom;
 let d=0;for(let i=0;i<SOIL_HORIZONS.length;i++){horizons.push({code:SOIL_HORIZONS[i],topM:d,bottomM:d+sizes[i],thicknessM:sizes[i]});d+=sizes[i];}
 // Representative drainage tendency stays fixed during rain/dry spells.
 // Potential water-table position is bounded by the existing 0.6–2.2 m
 // hydrologic model; actual groundwater depth is an optional observation.
 const gleyStrength=smooth((hydro-.27)/.45),representativeWaterTableDepthM=rootDepthM+(aquiferBottomM-rootDepthM)*(1-hydro),
  gleyTop=Math.max(horizons[3].topM,representativeWaterTableDepthM-.26-.11*patch),
  gleyBottom=Math.min(horizons[4].bottomM,aquiferBottomM),
  gley={strength:gleyBottom>gleyTop?gleyStrength:0,topM:gleyTop,bottomM:gleyBottom,representativeWaterTableDepthM};
 return {p:p.slice(),baseY,horizons,depthM:d,rootDepthM,aquiferBottomM,parentMaterial:substrate,drainageTendency:hydro,gley,waterTableDepthM:Number.isFinite(waterTableDepthM)?waterTableDepthM:null};
}
// Use the real clipped triangle-mesh perimeter, not a second approximation
// of the polygon; every top side vertex must be identical to the top mesh.
export function terrainBoundaryLoop(vertices,indices){
 const map=new Map();for(let j=0;j<indices.length;j+=3)for(let k=0;k<3;k++){const a=indices[j+k],b=indices[j+(k+1)%3];if(a===b)continue;const key=a<b?a+","+b:b+","+a,q=map.get(key);if(q)q.count++;else map.set(key,{a,b,count:1});}
 const edges=[...map.values()].filter(q=>q.count===1),adj=new Map();for(const {a,b} of edges){if(!adj.has(a))adj.set(a,[]);if(!adj.has(b))adj.set(b,[]);adj.get(a).push(b);adj.get(b).push(a);}
 if(!edges.length||[...adj.values()].some(q=>q.length!==2))throw Error("Terrain cutaway requires a closed simple top perimeter");
 const start=Math.min(...adj.keys()),ring=[start];let previous=start,current=adj.get(start)[0];while(current!==start&&ring.length<=edges.length){ring.push(current);const next=adj.get(current).find(q=>q!==previous);previous=current;current=next;}
 if(current!==start||ring.length!==edges.length)throw Error("Terrain cutaway has multiple or broken boundary loops");
 let area=0;for(let i=0;i<ring.length;i++){const a=ring[i]*3,b=ring[(i+1)%ring.length]*3;area+=vertices[a]*vertices[b+2]-vertices[b]*vertices[a+2];}
 if(area<0)ring.reverse();return Uint32Array.from(ring);
}
export function visibleSoilHorizons(profile,topY){
 const topDepthM=(profile.baseY-topY)*L;
 if(topDepthM>=profile.depthM)throw Error("Terrain incision beyond representative cutaway");
 // Positive relief is visible mineral accretion above the original datum;
 // erosion truncates shallow horizons rather than moving the bedrock down.
 const deposit={code:"D",topM:topDepthM,bottomM:Math.max(topDepthM,0),thicknessM:Math.max(0,-topDepthM)};
 const horizons=profile.horizons.map(q=>{const a=Math.max(q.topM,topDepthM),b=Math.max(q.bottomM,topDepthM);return {code:q.code,topM:a,bottomM:b,thicknessM:Math.max(0,b-a)};});
 return {topDepthM,horizons:[deposit,...horizons]};
}
export function soilSectionPoint(profile,depthM,topDepthM){
 const [x,z]=profile.p,relative=Math.max(0,depthM-topDepthM),u=C(relative/Math.max(.01,profile.depthM-topDepthM)),grain=field(x*2.8+depthM*.93,z*2.8-depthM*.67,907)-.5;
 // Organic and mineral upper walls remain nearly upright; deeper weathered
 // parent material and bedrock narrow gently. Small stable ledges are based
 // on material geometry, not uniform horizontally scaled coloured rings.
 const rough=.014*grain*smooth(relative/.40),taper=1-.155*u**1.65+rough;
 return [x*taper,profile.baseY-depthM/L,z*taper];
}
const PALETTE=Object.freeze({
 D:[.45,.34,.24],O:[.24,.17,.105],A:[.38,.27,.185],E:[.65,.635,.56],B:[.56,.38,.255],C:[.58,.52,.42],R:[.39,.43,.42]
});
export function soilHorizonColor(profile,code,depthM,waterTableDepthM=null){
 const [x,z]=profile.p,base=PALETTE[code],p=profile.parentMaterial,f=field(x*3.8+depthM*1.9,z*3.8-depthM*1.4,711),
  pebble=field(x*9.2+depthM*3.4,z*9.2-depthM*4.1,129),warm=(p-.5)*.13,
  stripe=code==="R"?.07*Math.sin(depthM*2.9+x*.31+z*.42+f*2.2):code==="C"?.045*Math.sin(depthM*4.8+x*.62+f*4):0,
  shade=.80+.32*f+.12*(pebble-.5)+stripe,
  color=base.map((v,j)=>v*shade+(j===0?warm:j===1?warm*.33:-warm*.25));
 if(code==="B"||code==="C"){
  const g=profile.gley,edge=.18+.17*f,
   zone=g.strength*smooth((depthM-g.topM)/edge)*smooth((g.bottomM-depthM)/edge),
   mottle=smooth((pebble-.50)/.18),reduced=[.45+.05*f,.48+.07*f,.46+.075*f],iron=[.62,.365,.18];
  for(let j=0;j<3;j++)color[j]=mix(color[j],mix(reduced[j],iron[j],mottle*.77),zone*(.50+.45*f));
 }
 // Actual changing water table only darkens the existing mineral texture;
 // it cannot develop or erase the static, long-term gley morphology.
 if(Number.isFinite(waterTableDepthM)&&code!=="R"&&code!=="O"){
  const wet=smooth((depthM-waterTableDepthM+.06)/.24)*smooth((SOIL_DEPTH_M.aquiferBottom-depthM)/.22);for(let j=0;j<3;j++)color[j]*=1-.14*wet;
 }
 return color.map(v=>C(v,0,1));
}
const CONFIG=Object.freeze({D:{slices:1,tile:.75},O:{slices:2,tile:.35},A:{slices:3,tile:.60},E:{slices:2,tile:.70},B:{slices:6,tile:.95},C:{slices:9,tile:1.35},R:{slices:13,tile:2.20}});
const linear=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
export function createSoilSection(mesh,context={}){
 const {vertices,indices}=mesh,ring=terrainBoundaryLoop(vertices,indices),N=ring.length,stride=N+1,
  profiles=Array.from(ring,i=>{const p=[vertices[i*3],vertices[i*3+2]],q=soilProfileAt(p,context);q.baseY=vertices[i*3+1];return q;});
 const lengths=new Float64Array(stride);for(let i=0;i<N;i++){const a=profiles[i].p,b=profiles[(i+1)%N].p;lengths[i+1]=lengths[i]+L*Math.hypot(a[0]-b[0],a[1]-b[1]);}
 const layers=Object.keys(CONFIG).map(code=>{const {slices,tile}=CONFIG[code],count=(slices+1)*stride,p=new Float32Array(count*3),colors=new Float32Array(count*3),baseColors=new Float32Array(count*3),depths=new Float32Array(count),uv=new Float32Array(count*2),idx=new Uint32Array(slices*N*6);
  let k=0;for(let j=0;j<slices;j++)for(let i=0;i<N;i++){const a=j*stride+i,b=a+1,d=a+stride,e=d+1;idx.set([a,b,e,a,e,d],k);k+=6;}return {code,slices,tile,positions:p,colors,baseColors,depths,uv,indices:idx};
 });
 const bottom={positions:new Float32Array((N+1)*3),colors:new Float32Array((N+1)*3),uv:new Float32Array((N+1)*2),indices:new Uint32Array(N*3)};
 for(let i=0;i<N;i++)bottom.indices.set([0,1+i,1+(i+1)%N],i*3);
 let stats=null,visible=null;
 function update(current=vertices,groundwaterAt=()=>null,{geometry=true}={}){
  if(geometry||!visible)visible=profiles.map((q,i)=>{const j=ring[i]*3,topY=current[j+1],levels=visibleSoilHorizons(q,topY);return {...levels,waterTableDepthM:null};});
  for(let i=0;i<N;i++){const j=ring[i]*3,wd=groundwaterAt(current[j],current[j+2]);visible[i].waterTableDepthM=Number.isFinite(wd)?wd+visible[i].topDepthM:null;}
  let seam=stats?.topSeamError??0;
  if(geometry){seam=0;
   for(const [k,layer] of layers.entries())for(let j=0;j<=layer.slices;j++)for(let i=0;i<=N;i++){
    const q=profiles[i%N],v=visible[i%N],seg=v.horizons[k],depth=mix(seg.topM,seg.bottomM,j/layer.slices),vertex=j*stride+i,at=vertex*3,t=vertex*2,pos=soilSectionPoint(q,depth,v.topDepthM),rgb=soilHorizonColor(q,layer.code,depth);
    layer.positions.set(pos,at);layer.baseColors.set(rgb,at);layer.depths[vertex]=depth;layer.uv.set([lengths[i]/layer.tile,depth/layer.tile],t);
    if(k===0&&j===0){const r=ring[i%N]*3;seam=Math.max(seam,Math.hypot(layer.positions[at]-current[r],layer.positions[at+1]-current[r+1],layer.positions[at+2]-current[r+2]));}
   }
  }
  // Transient groundwater colours update only a bounded scalar on cached
  // substrate colours. No expensive re-noising/geometry rebuild each tick.
  for(const layer of layers)for(let j=0;j<=layer.slices;j++)for(let i=0;i<=N;i++){
   const v=visible[i%N],vertex=j*stride+i,at=vertex*3,depth=layer.depths[vertex],wd=v.waterTableDepthM,
    wet=Number.isFinite(wd)&&layer.code!=="R"&&layer.code!=="O"?smooth((depth-wd+.06)/.24)*smooth((SOIL_DEPTH_M.aquiferBottom-depth)/.22):0;
   for(let c=0;c<3;c++)layer.colors[at+c]=linear(layer.baseColors[at+c]*(1-.14*wet));
  }
  if(!geometry&&stats)return stats;
  let y=0;for(let i=0;i<N;i++){const q=profiles[i],v=visible[i],pos=soilSectionPoint(q,q.depthM,v.topDepthM),rgb=soilHorizonColor(q,"R",q.depthM);bottom.positions.set(pos,(i+1)*3);bottom.colors.set(rgb.map(linear),(i+1)*3);bottom.uv.set([pos[0]*L/2.2,pos[2]*L/2.2],(i+1)*2);y+=pos[1];}
  bottom.positions.set([0,y/N,0],0);bottom.colors.set(PALETTE.R.map(linear),0);bottom.uv.set([0,0],0);
  const horizonStats=layers.map((l,k)=>{const d=visible.map(q=>q.horizons[k].thicknessM);return {code:l.code,minM:Math.min(...d),maxM:Math.max(...d),meanM:d.reduce((a,c)=>a+c,0)/N,present:d.filter(x=>x>.0001).length};});
  const depths=profiles.map((q,i)=>q.depthM-visible[i].topDepthM);
  stats={depthMinM:Math.min(...depths),depthMaxM:Math.max(...depths),horizons:horizonStats,rootDepthM:SOIL_DEPTH_M.root,aquiferBottomM:SOIL_DEPTH_M.aquiferBottom,gleyColumns:profiles.filter(p=>p.gley.strength>.02).length,boundaryVertices:N,topSeamError:seam,scope:"representative geological cutaway; root-zone and aquifer only are solver inventories",lowestY:Math.min(...profiles.map(p=>p.baseY-p.depthM/L))};
  return stats;
 }
 update();
 return {ring,profiles,layers,bottom,update,get stats(){return stats;},get visible(){return visible;}};
}
