// Exact visibility batching for the existing grass crowns. Both the original
// contiguous buffers and small spatial copies refer to the same geometry,
// material, full-precision transform and color; choose only at draw time.
import * as THREE from "../vendor/three/three.module.js";
export const GRASS_TILE_COLUMNS=4, GRASS_TILE_ROWS=3;
const X0=-7.85,Z0=-4.72,DX=15.7/GRASS_TILE_COLUMNS,DZ=9.44/GRASS_TILE_ROWS;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function grassTile(x,z){return clamp(Math.floor((z-Z0)/DZ),0,GRASS_TILE_ROWS-1)*GRASS_TILE_COLUMNS+clamp(Math.floor((x-X0)/DX),0,GRASS_TILE_COLUMNS-1);}
export function grassWindRadius(geometry){
 const b=geometry.boundingBox;
 // Shader flex = y² * 2.7 * P/(1+.5 P) * gust, so P/(1+.5P)<=2,
 // gust<=1.04 and the two projected direction components have |dot|<=1.
 // This sphere encloses every possible deformed vertex in crown local space.
 const y=Math.max(Math.abs(b.min.y),Math.abs(b.max.y)),bend=y*y*5.4*1.04;
 return Math.hypot(Math.max(Math.abs(b.min.x),Math.abs(b.max.x))+bend,y,Math.max(Math.abs(b.min.z),Math.abs(b.max.z))+bend);
}
export function createGrassSpatialBatches(scene,grasses,material){
 const tiles=[],byVariant=[],frustum=new THREE.Frustum(),projection=new THREE.Matrix4();
 grasses.forEach(({mesh,entries},variant)=>{
  const capacities=new Array(GRASS_TILE_COLUMNS*GRASS_TILE_ROWS).fill(0);
  entries.forEach(p=>capacities[grassTile(Math.fround(p.x),Math.fround(p.z))]++);
  const radius=grassWindRadius(mesh.geometry);
  byVariant[variant]=capacities.map((capacity,tile)=>{
   if(!capacity)return null;
   const m=new THREE.InstancedMesh(mesh.geometry,material,capacity);m.count=0;m.visible=false;m.frustumCulled=false;m.receiveShadow=mesh.receiveShadow;m.castShadow=mesh.castShadow;scene.add(m);
   const record={mesh:m,bound:new THREE.Box3(),valid:true,radius,variant,tile,count:0};tiles.push(record);return record;
  });
 });
 const matrix=new THREE.Matrix4(),color=new THREE.Color();let versions=null;
 let total=0,last={mode:"original",drawn:0,total:0,draws:0,culled:0};
 function begin(){total=0;for(const t of tiles){t.count=0;t.bound.makeEmpty();t.valid=true;}}
 function push(variant,x,z,matrix,color){const t=byVariant[variant][grassTile(x,z)],i=t.count++,r=t.radius*matrix.getMaxScaleOnAxis()+.002,a=matrix.elements,y=a[13];t.mesh.setMatrixAt(i,matrix);t.mesh.setColorAt(i,color);
  if([x,z,y,r].every(Number.isFinite)){const b=t.bound;b.min.x=Math.min(b.min.x,x-r);b.min.y=Math.min(b.min.y,y-r);b.min.z=Math.min(b.min.z,z-r);b.max.x=Math.max(b.max.x,x+r);b.max.y=Math.max(b.max.y,y+r);b.max.z=Math.max(b.max.z,z+r);}else t.valid=false;
  total++;
 }
 function finish(){for(const t of tiles){t.mesh.count=t.count;t.mesh.instanceMatrix.needsUpdate=true;if(t.mesh.instanceColor)t.mesh.instanceColor.needsUpdate=true;}}
 function sync(){
  const current=grasses.map(({mesh:m})=>[m.count,m.instanceMatrix.version,m.instanceColor?.version??-1]);
  if(versions&&current.every((v,i)=>v.every((n,k)=>n===versions[i][k])))return false;
  begin();for(const [variant,{mesh:m}] of grasses.entries())for(let i=0;i<m.count;i++){m.getMatrixAt(i,matrix);m.getColorAt(i,color);push(variant,matrix.elements[12],matrix.elements[14],matrix,color);}
  finish();versions=current;return true;
 }
 function select(camera){
  // Projection is pass-local: the pond mirror has a different cropped view.
  // If the box or camera is not finite/known, retain that batch.
  projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const finite=projection.elements.every(Number.isFinite);
  if(finite)frustum.setFromProjectionMatrix(projection);
  const accepted=tiles.map(t=>t.count>0&&(!finite||!t.valid||t.bound.isEmpty()||frustum.intersectsBox(t.bound)));
  const drawn=tiles.reduce((sum,t,i)=>sum+(accepted[i]?t.count:0),0),tileDraws=accepted.filter(Boolean).length;
  // Full view falls back to the exact original 9 draws and original ordering.
  const useTiles=total>0&&drawn<total*.96;
  for(let i=0;i<tiles.length;i++)tiles[i].mesh.visible=useTiles&&accepted[i];
  for(const g of grasses)g.mesh.visible=!useTiles;
  last={mode:useTiles?"spatial":"original",drawn:useTiles?drawn:total,total,draws:useTiles?tileDraws:grasses.filter(g=>g.mesh.count>0).length,culled:useTiles?total-drawn:0};return last;
 }
 function restoreOriginal(){for(const t of tiles)t.mesh.visible=false;for(const g of grasses)g.mesh.visible=true;}
 function compareCopies(){
  let matrices=0,colors=0,errors=0,capacity=0;
  for(const t of tiles)capacity+=t.mesh.instanceMatrix.count;
  grasses.forEach(({mesh},variant)=>{const indices=Array(GRASS_TILE_COLUMNS*GRASS_TILE_ROWS).fill(0);
   for(let i=0;i<mesh.count;i++){const a=mesh.instanceMatrix.array,x=a[i*16+12],z=a[i*16+14],tile=grassTile(x,z),j=indices[tile]++,t=byVariant[variant][tile];
    if(!t||j>=t.count){errors++;continue;}
    for(let k=0;k<16;k++){matrices++;if(a[i*16+k]!==t.mesh.instanceMatrix.array[j*16+k])errors++;}
    for(let k=0;k<3;k++){colors++;if(mesh.instanceColor.array[i*3+k]!==t.mesh.instanceColor.array[j*3+k])errors++;}
   }
  });return {matrices,colors,errors,capacity,total,tiles:tiles.length,boundsValid:tiles.every(t=>!t.count||t.valid&&!t.bound.isEmpty())};
 }
 return {begin,push,finish,sync,select,restoreOriginal,compareCopies,stats:()=>last};
}
