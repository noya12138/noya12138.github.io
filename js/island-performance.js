import {ACTIVE_LAYOUT} from "./island-layout.js?v=worker-1";
import {WORLD,fieldFractionX,fieldFractionZ} from "./island-core.js?v=worker-1";
// Exact acceleration caches. No simulation timestep, mesh density, texture
// resolution, color formula or floating-point summation order is reduced.
export const FIELD_COLUMNS=WORLD.fieldColumns,FIELD_ROWS=WORLD.fieldRows;
export const fieldIndex=(i,j)=>i>=0&&i<FIELD_COLUMNS&&j>=0&&j<FIELD_ROWS?i*FIELD_ROWS+j:-1;
export const gridAt=(grid,i,j)=>grid[fieldIndex(i,j)];
export function buildFieldGrid(cells){const grid=new Array(FIELD_COLUMNS*FIELD_ROWS);for(const c of cells)grid[fieldIndex(c.i,c.j)]=c;return grid;}
export function immutableCopy(v){
 if(v===null||typeof v!=="object")return v;
 if(Array.isArray(v)){const a=new Array(v.length);for(let i=0;i<v.length;i++)if(i in v)a[i]=immutableCopy(v[i]);return Object.freeze(a);}
 const a={};for(const k of Object.keys(v)){const x=immutableCopy(v[k]);if(k==="__proto__")Object.defineProperty(a,k,{value:x,enumerable:true,writable:true,configurable:true});else a[k]=x;}return Object.freeze(a);
}
function sameValue(a,b){
 if(Object.is(a,b))return true;
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;
 for(let i=0;i<a.length;i++)if(!sameValue(a[i],b[i]))return false;return true;
}
// Field cells are mutable live state; snapshots own only immutable copies.
// Reuse an older cell exclusively when every own field has the same value.
export function createFieldSnapshotter(cells){
 let previous=null,counts=new Int16Array(cells.length);
 return function snapshotField(){
  let changed=!previous;const current=new Array(cells.length);
  for(let i=0;i<cells.length;i++){
   const c=cells[i],old=previous?.[i],keys=Object.keys(c);let equal=!!old,count=0;
   for(const k of keys){if(k==="neighbors")continue;count++;if(equal&&(!Object.hasOwn(old,k)||!sameValue(c[k],old[k])))equal=false;}
   if(equal&&count===counts[i]){current[i]=old;continue;}
   const next={};for(const k of keys){if(k==="neighbors")continue;const v=c[k],copy=old&&Object.hasOwn(old,k)&&sameValue(v,old[k])?old[k]:immutableCopy(v);if(k==="__proto__")Object.defineProperty(next,k,{value:copy,enumerable:true,writable:true,configurable:true});else next[k]=copy;}
   current[i]=Object.freeze(next);counts[i]=count;changed=true;
  }
  if(changed)previous=Object.freeze(current);return previous;
 };
}
// Explicit browser display/inspection contract. Solver checkpoints retain every field.
export const RENDER_FIELD_KEYS=Object.freeze("i j p pondCell height meshRelief relief moisture nutrient soilTemp rootOxygen shelter compaction surfaceDepth water ice snow surfaceV iceV grassHabitat grassShoot mossC erosion freshLeafC agedLeafC fungalC woodC woodAz airCloud airHumidity cloudBase cloudTop cloudWater cloudRain cloudSnow cloudWindX cloudWindZ rain wind windX windZ flowRate flowTo".split(" "));
export function createRenderFieldSnapshotter(cells){
 let prior=null;
 return ()=>{
  let changed=!prior;const current=new Array(cells.length);
  for(let i=0;i<cells.length;i++){
   const c=cells[i],old=prior?.[i];let same=!!old;
   if(same)for(const key of RENDER_FIELD_KEYS)if(!sameValue(c[key],old[key])){same=false;break;}
   if(same){current[i]=old;continue;}
   const next={};for(const key of RENDER_FIELD_KEYS)next[key]=old&&sameValue(c[key],old[key])?old[key]:immutableCopy(c[key]);
   current[i]=Object.freeze(next);changed=true;
  }
  if(changed)prior=Object.freeze(current);return prior;
 };
}
const C=(x,a,b)=>Math.max(a,Math.min(b,x));
const rgb=hex=>{const v=parseInt(hex.slice(1),16);return [v>>16&255,v>>8&255,v&255];};
// Geometry, noise, interpolation addresses and path mask do not change across
// texture refreshes. Cache doubles to preserve the exact old pixel math.
export function createSoilRaster(width,height,noise,trailZ,random01,{extendTrail=false}={}){
 const n=width*height,indices=new Int16Array(n*4),weights=new Float64Array(n*4),nearest=new Int16Array(n),bases=new Float64Array(n),paths=new Float64Array(n),noiseA=new Float64Array(n),noiseB=new Float64Array(n);
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const k=j*width+i,x=(i+.5)/width*ACTIVE_LAYOUT.textureBounds.width+ACTIVE_LAYOUT.textureBounds.x,z=(j+.5)/height*ACTIVE_LAYOUT.textureBounds.depth+ACTIVE_LAYOUT.textureBounds.z,v=noise[k];
  bases[k]=C(.23+.23*Math.sin(x*.32)+.18*Math.cos(z*.57)+.47*v,0,1);
  const fi=fieldFractionX(x),fj=fieldFractionZ(z),ix=Math.floor(fi),iz=Math.floor(fj),dx=fi-ix,dz=fj-iz;
  for(let u=0;u<2;u++)for(let v2=0;v2<2;v2++){const at=k*4+u*2+v2;indices[at]=fieldIndex(ix+u,iz+v2);weights[at]=(u?dx:1-dx)*(v2?dz:1-dz);}
  nearest[k]=fieldIndex(Math.round(fi),Math.round(fj));const path=Math.abs(x)<(extendTrail?8.55*ACTIVE_LAYOUT.sx:6.05)?C((.47+.12*(v-.4)-Math.abs(z-trailZ(x)))*8,0,1):0;
  paths[k]=path;noiseA[k]=(v-.5)*31;noiseB[k]=(random01(i*7+j*width+316)-.5)*(path>.5?23:8);
 }
 const wet=[59,88,67],snowRGB=[230,240,236],mud=[111,84,58],fertile=[105,151,76];
 function paint(grid,p,texData,roughData,{vegetation=false}={}){
  const a=rgb(p.grass1),b=rgb(p.grass3),trail=rgb(p.trail);
  for(let i=0;i<n;i++){
   let water=0,moist=0,cover=0,nutrient=0,compact=0,ice=0,bareSum=0,erosion=0,moss=0,sum=0;
   for(let q=0;q<4;q++){const k=i*4+q,c=grid[indices[k]];if(!c)continue;const x=weights[k];sum+=x;water+=x*c.water;moist+=x*c.moisture;cover+=x*c.snow;nutrient+=x*c.nutrient;compact+=x*c.compaction;ice+=x*c.ice;if(vegetation){moss+=x*(c.mossC||0);erosion+=x*(c.erosion||0);bareSum+=x*(c.grassHabitat>0?C((.0035-c.grassShoot)/.0035,0,1)*.55:0);}}
   if(sum){water/=sum;moist/=sum;cover/=sum;nutrient/=sum;compact/=sum;ice/=sum;bareSum/=sum;erosion/=sum;moss/=sum;}
   const base=bases[i],path=paths[i],damp=C(water*.55+Math.max(0,moist-.42)*.5,0,.7),local=grid[nearest[i]],bare=vegetation?bareSum*(.90+.18*base):0,earth=C(compact*.44+(vegetation?erosion:(local?.erosion||0))*.35+bare,0,vegetation?.84:.65),fert=C((nutrient-.38)*.4,0,.3),s=C(cover*.9+ice*.45,0,1),k=i*4;
   for(let c=0;c<3;c++){let x=a[c]*(1-base)+b[c]*base;x=x*(1-path)+trail[c]*path;x=x*(1-fert)+fertile[c]*fert;x=x*(1-earth)+mud[c]*earth;const mossCover=vegetation?C(moss/.0035,0,.72)*(1-path*.8)*( .65+.35*base):0;x=x*(1-mossCover)+[75,112,57][c]*mossCover;x=x*(1-damp)+wet[c]*damp;x=x*(1-s)+snowRGB[c]*s;texData[k+c]=C(x+noiseA[i]+noiseB[i],0,255);}
   texData[k+3]=255;const rough=C(230-water*120-ice*85,55,245);roughData[k]=roughData[k+1]=roughData[k+2]=rough;roughData[k+3]=255;
  }
 }
 return {paint};
}
