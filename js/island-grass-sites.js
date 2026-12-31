// Stable potential grass crowns. Slots are visual samples of living turf,
// never extra carbon, water, seeds, or guaranteed surviving plants.
import {seededRandom} from "./island-detail.js?v=0.1.11.0";
import {REFUGE,clamp,trailZ,treeSpecs,buildingZones,dist,pondFactor,onIsland,terrainHeight} from "./island-world.js?v=0.1.11.0";

export const GRASS_TUFT_CAPACITY=2**15;
const spacing=.080,cols=Math.ceil(15.7/spacing),rows=Math.ceil(9.44/spacing);

export function eligibleGrassSite(x,z){
 return onIsland([x,z])&&pondFactor([x,z])>=1.19&&
 !buildingZones.some(b=>x>b.x1-.12&&x<b.x2+.12&&z>b.z1-.12&&z<b.z2+.12)&&
 !treeSpecs.some(([tx,tz])=>dist([tx,tz],[x,z])<.20)&&dist([x,z],REFUGE.p)>=.27;
}

function lattice(seed,offset,jitter){
 const r=seededRandom(seed),entries=[];
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const x=-7.85+(i+offset+(r()-.5)*jitter)*spacing,z=-4.72+(j+offset+(r()-.5)*jitter)*spacing;
  if(!eligibleGrassSite(x,z))continue;
  const margin=.25+.75*clamp((Math.abs(z-trailZ(x))-.14)/.45,0,1);
  entries.push({x,z,base:terrainHeight([x,z]),rot:r()*6.283,scale:(.60+r()*.54)*(.54+.46*margin),tone:r(),rank:r(),margin,variant:(i+j*7)%9});
 }
 return entries;
}

export function createGrassSlots(){
 // Keep every existing location, morphology and emergence rank unchanged.
 const original=lattice(3546,.5,.72);
 // Interleave a second independent jittered lattice through the gaps.
 // Its selection stream must be independent of emergence ranks.
 const extra=lattice(98347,1,.18),choose=seededRandom(873459);
 const remaining=GRASS_TUFT_CAPACITY-original.length;
 if(remaining<0||extra.length<remaining)throw new RangeError("Grass slot capacity does not match compact terrain");
 const selected=extra.map(p=>({p,order:choose()})).sort((a,b)=>a.order-b.order).slice(0,remaining).map(v=>v.p);
 return original.concat(selected);
}
