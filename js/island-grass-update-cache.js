// Lossless grass update cache. Every renderer slot keeps the same geometry,
// growth threshold, Float64 interpolation and Float32 attribute storage.
// Only static addresses, orientation and terrain revision-dependent heights
// are cached. No simulation or render cadence changes.
import * as THREE from "../vendor/three/three.module.js";
import {fieldFractionX,fieldFractionZ} from "./island-core.js?v=0.1.11.2";
import {fieldIndex} from "./island-performance.js?v=0.1.11.2";
import {turfAppearance} from "./island-vegetation.js?v=0.1.11.2";
import {REFUGE,clamp,smooth,dist} from "./island-world.js?v=0.1.11.2";
function prepare(entries){
 const n=entries.length,indices=new Int16Array(n*4),weights=new Float64Array(n*4),nearest=new Int16Array(n),exclude=new Uint8Array(n),height=new Float64Array(n),heightRevision=new Float64Array(n).fill(NaN),orientation=[];
 for(let i=0;i<n;i++){
  const p=entries[i],fi=fieldFractionX(p.x),fj=fieldFractionZ(p.z),ix=Math.floor(fi),iz=Math.floor(fj),dx=fi-ix,dz=fj-iz;
  for(let a=0;a<2;a++)for(let b=0;b<2;b++){const k=i*4+a*2+b;indices[k]=fieldIndex(ix+a,iz+b);weights[k]=(a?dx:1-dx)*(b?dz:1-dz);}
  nearest[i]=fieldIndex(Math.round(fi),Math.round(fj));exclude[i]=dist([p.x,p.z],REFUGE.p)<.27?1:0;
  orientation.push(new THREE.Quaternion().setFromEuler(new THREE.Euler(0,p.rot,.07)));
 }
 return {entries,indices,weights,nearest,exclude,height,heightRevision,orientation};
}
function sample(cache,i,grid,scratch){
 let total=0,grassShoot=0,snow=0,soilTemp=0,moisture=0;
 for(let k=i*4,q=k+4;k<q;k++){
  const c=grid[cache.indices[k]];if(!c)continue;
  const w=cache.weights[k];total+=w;grassShoot+=w*(c.grassShoot??0);snow+=w*c.snow;soilTemp+=w*c.soilTemp;moisture+=w*c.moisture;
 }
 if(!total)return grid[cache.nearest[i]];
 scratch.grassShoot=grassShoot/total;scratch.snow=snow/total;scratch.soilTemp=soilTemp/total;scratch.moisture=moisture/total;return scratch;
}
export function createGrassUpdater(grasses){
 const groups=grasses.map(({mesh,entries})=>({mesh,cache:prepare(entries)}));
 const sampleState={},position=new THREE.Vector3(),scale=new THREE.Vector3(),matrix=new THREE.Matrix4(),color=new THREE.Color(),dryColor=new THREE.Color(0xb6a06b),snowColor=new THREE.Color(0xe2eae2);
 let lastGrid=null,lastPalette=null,lastTerrainRevision=null,lastResult=null;
 const sameField=(a,b)=>{if(a===b)return true;if(!a||!b)return false;return Object.is(a.grassShoot??0,b.grassShoot??0)&&Object.is(a.snow,b.snow)&&Object.is(a.soilTemp,b.soilTemp)&&Object.is(a.moisture,b.moisture);};
 return function update(grid,staticHeight,terrainRevision,palette){
  // field grid contains immutable snapshots, never mutable world cells.
  // Equality includes all four inputs used by smoothTurf, including missing cells.
  if(lastResult&&terrainRevision===lastTerrainRevision&&Object.is(palette.grass2,lastPalette[0])&&Object.is(palette.grass3,lastPalette[1])&&grid.length===lastGrid.length){
   let same=true;for(let i=0;i<grid.length;i++)if(!sameField(grid[i],lastGrid[i])){same=false;break;}
   if(same)return {...lastResult,matrixDirty:0,colorDirty:0};
  }
  const leaf=new THREE.Color(palette.grass3),grass2=new THREE.Color(palette.grass2);
  let visible=0,heightSum=0,matrixDirty=0,colorDirty=0;
  for(const {mesh:m,cache} of groups){
   let count=0;
   const entries=cache.entries;
   for(let i=0;i<entries.length;i++){
    const p=entries[i];if(cache.exclude[i])continue;
    const c=sample(cache,i,grid,sampleState),grown=turfAppearance(c),rank=p.rank,density=clamp(grown.density*p.margin,0,1),emerge=smooth((density-rank)/.12);
    if(emerge<.012||grown.height<=0)continue;
    if(cache.heightRevision[i]!==terrainRevision){cache.height[i]=staticHeight([p.x,p.z],p.base)+.008;cache.heightRevision[i]=terrainRevision;}
    position.set(p.x,cache.height[i],p.z);scale.set(p.scale*Math.sqrt(emerge),grown.height*p.scale*emerge,p.scale*Math.sqrt(emerge));
    matrix.compose(position,cache.orientation[i],scale);
    color.copy(leaf).lerp(grass2,p.tone*.57).lerp(dryColor,grown.dry*.8).lerp(snowColor,grown.snow*.8);
    m.setMatrixAt(count,matrix);m.setColorAt(count,color);
    count++;heightSum+=grown.height*emerge;
   }
   m.count=count;visible+=count;
   m.instanceMatrix.needsUpdate=true;matrixDirty+=m.instanceMatrix.array.length;if(m.instanceColor){m.instanceColor.needsUpdate=true;colorDirty+=m.instanceColor.array.length;}
  }
  lastGrid=grid;lastPalette=[palette.grass2,palette.grass3];lastTerrainRevision=terrainRevision;lastResult={visible,heightSum,matrixDirty,colorDirty};
  return lastResult;
 };
}
