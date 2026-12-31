import test from "node:test";import assert from "node:assert/strict";
import {createIslandWorld,treeSpecs,yTransferBeams,bw,bh,letters} from "../js/island-world.js";
import {advanceLitter,newLitter,validLitter,litterAir} from "../js/island-litter.js";
import {crownAppearance} from "../js/island-vegetation.js";
const advance=(w,s)=>{for(let i=0;i<s*30;i++)w.advance(1/30);};
const balance=v=>{assert(Math.abs(v.ecology.carbon.error)<1e-8);assert(Math.abs(v.ecology.nError)<1e-8);assert(Math.abs(v.ecology.waterError)<1e-8);};
test("new reserves are spatially concentrated in vegetated soil, old v11 receives explicitly counted provisioning exactly once",()=>{
 const w=createIslandWorld({seed:81}),v=w.snapshot(),cp=w.saveState(),q=v.ecology.nutrients;
 assert(q.humusC>30&&q.humusN>2);assert(v.fieldCells.filter(c=>c.pondCell).every(c=>c.humusC===0));
 const near=v.fieldCells.filter(c=>c.humusC>0&&treeSpecs.some(t=>Math.hypot(c.p[0]-t[0],c.p[1]-t[1])<1));
 const remote=v.fieldCells.filter(c=>c.humusC>0&&treeSpecs.every(t=>Math.hypot(c.p[0]-t[0],c.p[1]-t[1])>3));
 assert(near.reduce((a,c)=>a+c.humusC,0)/near.length>remote.reduce((a,c)=>a+c.humusC,0)/remote.length*1.3);
 cp.version=11;cp.state.residents=cp.state.residents.slice(0,10);delete cp.state.litter;
 for(const c of cp.field)for(const k of ["humusC","humusN","freshLeafC","freshLeafN","agedLeafC","agedLeafN"])delete c[k];
 cp.carbon.initial-=q.humusC;cp.state.nInitial-=q.humusN;
 const r=createIslandWorld({seed:81,checkpoint:cp}),rv=r.snapshot();assert.equal(rv.residents.length,20);const provision=rv.ecology.nutrients;assert(provision.humusC>30&&provision.humusN>2);/* The migrated soil is already reconstructed, not a new-world seed: the fresh-world mineral-N redistribution and moisture differ. Book exactly the actual provision. */assert(Math.abs(rv.ecology.carbon.input-provision.humusC)<1e-8);assert(Math.abs(rv.ecology.nInput-provision.humusN)<1e-8);assert(rv.fieldCells.filter(c=>c.pondCell).every(c=>c.humusC===0));balance(rv);
 const again=createIslandWorld({seed:81,checkpoint:r.saveState()});assert.deepEqual(again.saveState(),r.saveState());balance(again.snapshot());console.log("Reserve supply",q.humusC,q.humusN);w.dispose();r.dispose();again.dispose();
});
test("seasonal actual foliage sheds into airborne particles, accumulates on soil, rots and regrows with conserved C/N",()=>{
 const w=createIslandWorld({seed:82}),initial=w.snapshot().treeBiomass[1].leaf;let peak=0,maxGround=0;
 w.configure({season:"autumn",weather:"cloudy",intensity:"moderate",time:"day"},{immediate:true});
 for(let i=0;i<40;i++){advance(w,1);const v=w.snapshot(),n=v.ecology.nutrients;peak=Math.max(peak,v.fallingLeaves.length);maxGround=Math.max(maxGround,n.fresh+n.aged);balance(v);}
 const autumn=w.snapshot();/* Realistic allometric foliage stocks are much smaller than the old visual proxy. Test loss and deposition as fractions of actual initial deciduous leaf carbon. */assert(peak>0&&maxGround>initial*.5&&autumn.ecology.nutrients.fallen>initial*.25&&autumn.treeBiomass[1].leaf<initial*.25);
 w.configure({season:"winter",weather:"cloudy",intensity:"light",time:"day"},{immediate:true});advance(w,50);const winter=w.snapshot(),wl=winter.treeBiomass[1].leaf;balance(winter);assert(wl<initial*.18);
 w.configure({season:"spring",weather:"cloudy",intensity:"light",time:"day"},{immediate:true});advance(w,110);const spring=w.snapshot();balance(spring);assert(spring.treeBiomass[1].leaf>wl*4&&spring.ecology.nutrients.decayed>.002);assert(crownAppearance(spring.treeBiomass[1],spring.renderPalette,spring.treeVital[1],0,false).fill>crownAppearance(winter.treeBiomass[1],winter.renderPalette,winter.treeVital[1],0,false).fill);
 console.log({initial,peak,maxGround,winter:wl,spring:spring.treeBiomass[1].leaf,decayed:spring.ecology.nutrients.decayed});w.dispose();
});
test("two transfer girders support the elevated y arm from the existing core without filling the open lower silhouette",()=>{assert.equal(letters[2][3][0],"1");assert.equal(letters[2][5][4],"1");assert.equal(yTransferBeams.length,2);for(const b of yTransferBeams){assert(Math.abs(b.y+b.h/2-(.09+3*bh))<1e-10);assert(b.y-b.h/2>.09+2*bh);assert(b.w>4*bw);assert(b.d<.3);}assert(yTransferBeams[0].z<yTransferBeams[1].z);});

test("fully shed leaf transfers all nitrogen exactly without negative roundoff in checkpoints",()=>{
 const trees=[[0,0,1]],s=newLitter(trees),c=.000638,n=.0000116796;
 assert(n*c/c>n,"fixture exposes multiply-before-divide rounding");
 s.pending[0]={c,n};advanceLitter(s,0,{trees,random:()=>.5,localEnv:()=>({windX:0,windZ:0}),height:()=>0,onIsland:()=>true,pondFactor:()=>2});
 assert.deepEqual(s.pending[0],{c:0,n:0});assert.equal(litterAir(s,"c"),c);assert.equal(litterAir(s,"n"),n);assert(validLitter(s,1));
});
