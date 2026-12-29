import test from "node:test";import assert from "node:assert/strict";
import {createFieldSnapshotter,immutableCopy,buildFieldGrid,gridAt,createSoilRaster} from "../js/island-performance.js";
import {createIslandWorld,random01,trailZ,terrainHeight,clamp} from "../js/island-world.js";
import {reliefSampler} from "../js/island-systems.js";
import {fbm} from "../js/island-detail.js";
test("immutable field snapshot shares exactly unchanged cells and cannot expose live state",()=>{
 const cells=[{i:0,j:0,p:[1,2],water:.7,flowTo:[2,3],neighbors:[]},{i:1,j:0,p:[2,2],water:0,neighbors:[]}],snap=createFieldSnapshotter(cells),a=snap();
 assert.equal(a,snap());assert(Object.isFrozen(a)&&Object.isFrozen(a[0])&&Object.isFrozen(a[0].flowTo));assert.throws(()=>a[0].water=3);
 cells[0].flowTo=[2,3];assert.equal(a,snap());cells[0].p[0]=4;cells[0].water=.1;cells[0].flowTo[1]=5;const b=snap();assert.notEqual(a,b);assert.equal(a[1],b[1]);assert.deepEqual(a[0].p,[1,2]);assert.deepEqual(a[0].flowTo,[2,3]);assert.deepEqual(b[0].p,[4,2]);assert.notEqual(b[0],a[0]);
 cells[0].extra=undefined;const c=snap();assert(Object.hasOwn(c[0],"extra"));assert.notEqual(c,b);delete cells[0].extra;assert(!Object.hasOwn(snap()[0],"extra"));const copy=immutableCopy({a:[{x:3}]});assert(Object.isFrozen(copy.a[0]));
});
function referenceRaster(cells,p,noise,TX,TZ){
 const fieldMap=new Map(cells.map(c=>[c.i+","+c.j,c])),texData=new Uint8Array(TX*TZ*4),roughData=new Uint8Array(TX*TZ*4),rgb=h=>{const n=parseInt(h.slice(1),16);return [n>>16&255,n>>8&255,n&255];},a=rgb(p.grass1),b=rgb(p.grass3),trail=rgb(p.trail),wet=[59,88,67],snowRGB=[230,240,236],mud=[111,84,58],fertile=[105,151,76];
 const cellAt=(x,z)=>fieldMap.get(Math.round((x+8.1)/.6)+","+Math.round((z+5.1)/.6));
 for(let j=0;j<TZ;j++)for(let i=0;i<TX;i++){
 const x=(i+.5)/TX*17-8.5,z=(j+.5)/TZ*10.2-5.1,k=(j*TX+i)*4,v=noise[j*TX+i],base=clamp(.23+.23*Math.sin(x*.32)+.18*Math.cos(z*.57)+.47*v,0,1);
 const fi=(x+8.1)/.6,fj=(z+5.1)/.6,ix=Math.floor(fi),iz=Math.floor(fj),dx=fi-ix,dz=fj-iz;
 let water=0,moist=0,cover=0,nutrient=0,compact=0,ice=0,sum=0;
 for(let u=0;u<2;u++)for(let v2=0;v2<2;v2++){const c=fieldMap.get((ix+u)+","+(iz+v2));if(!c)continue;const q=(u?dx:1-dx)*(v2?dz:1-dz);sum+=q;water+=q*c.water;moist+=q*c.moisture;cover+=q*c.snow;nutrient+=q*c.nutrient;compact+=q*c.compaction;ice+=q*c.ice;}
 if(sum){water/=sum;moist/=sum;cover/=sum;nutrient/=sum;compact/=sum;ice/=sum;}
 const path=Math.abs(x)<6.05?clamp((.47+.12*(v-.4)-Math.abs(z-trailZ(x)))*8,0,1):0,damp=clamp(water*.55+Math.max(0,moist-.42)*.5,0,.7),earth=clamp(compact*.44+(cellAt(x,z)?.erosion||0)*.35,0,.65),fert=clamp((nutrient-.38)*.4,0,.3),s=clamp(cover*.9+ice*.45,0,1);
 for(let c=0;c<3;c++){let q=a[c]*(1-base)+b[c]*base;q=q*(1-path)+trail[c]*path;q=q*(1-fert)+fertile[c]*fert;q=q*(1-earth)+mud[c]*earth;q=q*(1-damp)+wet[c]*damp;q=q*(1-s)+snowRGB[c]*s;texData[k+c]=clamp(q+(v-.5)*31+(random01(i*7+j*TX+316)-.5)*(path>.5?23:8),0,255);}
 texData[k+3]=255;const rough=clamp(230-water*120-ice*85,55,245);roughData[k]=roughData[k+1]=roughData[k+2]=rough;roughData[k+3]=255;
 }return {texData,roughData};
}
test("cached full-resolution soil texture and roughness are byte-identical across dry, rain and snow",()=>{
 const TX=240,TZ=144,noise=new Float32Array(TX*TZ);for(let j=0;j<TZ;j++)for(let i=0;i<TX;i++)noise[j*TX+i]=fbm(i*.22,j*.22,123)*.65+random01(i+j*TX+31784)*.35;
 const cached=createSoilRaster(TX,TZ,noise,trailZ,random01),w=createIslandWorld({seed:16}),texData=new Uint8Array(TX*TZ*4),roughData=new Uint8Array(TX*TZ*4);
 for(const config of [{season:"spring",weather:"clear",time:"day"},{season:"spring",weather:"rain",intensity:"strong",time:"day"},{season:"winter",weather:"snow",intensity:"strong",time:"night"}]){
  w.configure(config,{immediate:true});for(let i=0;i<240;i++)w.advance(1/30);const {fieldCells,renderPalette}=w.snapshot(),grid=buildFieldGrid(fieldCells);assert.equal(gridAt(grid,-1,0),undefined);cached.paint(grid,renderPalette,texData,roughData);const ref=referenceRaster(fieldCells,renderPalette,noise,TX,TZ);assert.deepEqual(texData,ref.texData);assert.deepEqual(roughData,ref.roughData);
 }
});
test("numeric relief offset agrees exactly with original interpolation, including outside the grid",()=>{
 const w=createIslandWorld({seed:81});w.configure({weather:"rain",intensity:"strong"},{immediate:true});for(let i=0;i<600;i++)w.advance(1/30);const cells=w.snapshot().fieldCells,map=new Map(cells.map(c=>[c.i+","+c.j,c])),optimized=reliefSampler(cells,terrainHeight);
 for(let n=0;n<5000;n++){const p=[(random01(n+12)-.5)*19,(random01(n+600)-.5)*12],i=(p[0]+8.1)/.60,j=(p[1]+5.1)/.60,x=Math.floor(i),z=Math.floor(j),u=i-x,v=j-z;let d=0;for(let a=0;a<2;a++)for(let b=0;b<2;b++)d+=(map.get((x+a)+","+(z+b))?.meshRelief||0)*(a?u:1-u)*(b?v:1-v);assert.equal(optimized.offset(p),d);assert.equal(optimized(p),terrainHeight(p)+d);}
});
test("vegetation painting exposes soil after actual grass biomass loss without changing texture resolution",()=>{
 const TX=240,TZ=144,noise=new Float32Array(TX*TZ).fill(.4),r=createSoilRaster(TX,TZ,noise,trailZ,random01),w=createIslandWorld({seed:8}),v=w.snapshot(),a=new Uint8Array(TX*TZ*4),b=new Uint8Array(TX*TZ*4),roughA=new Uint8Array(a.length),roughB=new Uint8Array(a.length);
 r.paint(buildFieldGrid(v.fieldCells),v.renderPalette,a,roughA,{vegetation:true});
 const dead=v.fieldCells.map(c=>({...c,grassShoot:0}));r.paint(buildFieldGrid(dead),v.renderPalette,b,roughB,{vegetation:true});
 let changed=0;for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])changed++;
 assert(changed>TX*TZ*.35);assert.deepEqual(roughA,roughB);console.log("Bare turf pixels",changed);
});
test("grass loss gradients blend rather than producing square cell boundaries; road continues to shore",()=>{
 const TX=240,TZ=144,noise=new Float32Array(TX*TZ).fill(.5),rnd=()=>.5;
 const cells=[];for(let i=0;i<28;i++)for(let j=0;j<18;j++)cells.push({i,j,water:0,moisture:.45,snow:0,nutrient:.4,compaction:0,ice:0,erosion:0,grassHabitat:1,grassShoot:i<14?0:.009});
 const grid=buildFieldGrid(cells),palette={grass1:"#83ab73",grass3:"#83ab73",trail:"#b3a17d"},a=new Uint8Array(TX*TZ*4),b=new Uint8Array(a.length),r=new Uint8Array(a.length);
 const old=createSoilRaster(TX,TZ,noise,trailZ,rnd),newPath=createSoilRaster(TX,TZ,noise,trailZ,rnd,{extendTrail:true});
 newPath.paint(grid,palette,a,r,{vegetation:true});old.paint(grid,palette,b,r,{vegetation:true});
 const row=20;let max=0;for(let i=115;i<125;i++)for(let k=0;k<3;k++)max=Math.max(max,Math.abs(a[(row*TX+i)*4+k]-a[(row*TX+i+1)*4+k]));assert(max<12);
 const x=7.35,z=trailZ(x),ix=Math.floor((x+8.5)/17*TX),iz=Math.floor((z+5.1)/10.2*TZ),offset=(iz*TX+ix)*4;
 assert(Math.abs(a[offset]-b[offset])>15);console.log("Smooth boundary maximum adjacent RGB change",max);
});
