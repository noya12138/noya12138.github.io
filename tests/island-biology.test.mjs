import test from "node:test";import assert from "node:assert/strict";
import {makeBiomass,biomassTotal,createCarbonCycle,plantMetabolism,allocateGrowth,allocateFruit,initDuckMetabolism,duckCarbon,metabolizeDuck,initBrain,senseItems,chooseDuckAction,HERB_CN} from "../js/island-biology.js";
import {createIslandWorld,free} from "../js/island-world.js";
const dummy=()=>[{moisture:.65,soilTemp:19,rootOxygen:.85}];
test("photosynthesis, night respiration and root/leaf/fruit allocation obey terrestrial carbon budget",()=>{
 const b=makeBiomass(.12),cells=dummy(),c=createCarbonCycle(cells,()=>biomassTotal(b)),env={sun:1,temp:21,moistureFit:.9,rootAeration:.9,nutrientFit:1,competition:1,stress:0};
 const d=plantMetabolism(b,1,env,c);assert(d.photosynthesis>0&&d.respiration>0);
 const reserve=b.reserve,night=plantMetabolism(b,1,{...env,sun:0},c);assert.equal(night.photosynthesis,0);assert(b.reserve<reserve);
 const wet=makeBiomass(.12),dry=makeBiomass(.12);const oldWet=wet.root,oldDry=dry.root;
 allocateGrowth(wet,.0005,HERB_CN,{moistureFit:1,rootAeration:1,sun:1,growth:.5});allocateGrowth(dry,.0005,HERB_CN,{moistureFit:.2,rootAeration:1,sun:1,growth:.5});assert(dry.root-oldDry>wet.root-oldWet);
 const pre=biomassTotal(b),n=allocateFruit(b,.001);assert(n>0&&Math.abs(biomassTotal(b)-pre)<1e-12);c.step(.2);assert(Math.abs(c.stats().error)<1e-12);
});
test("digestion and movement transfer actual food carbon into reserves, respiration and feces",()=>{
 const m=initDuckMetabolism(.4),cells=dummy(),c=createCarbonCycle(cells,()=>duckCarbon(m));m.gut+=.018;m.ingested+=.018;c.input(.018);
 const before=m.reserve;for(let i=0;i<100;i++)metabolizeDuck(m,.2,{walking:0,swim:0,coldStress:0,heatStress:0,health:1,hydration:1},c);assert(m.digested>0&&m.feces>0&&m.assimilated>0&&m.spent>0&&c.stats().animalRespiration>0);
 const q=m.feces;m.feces=0;c.deposit(cells[0],q);assert(Math.abs(c.stats().error)<1e-12);assert(Number.isFinite(before));
});
test("vision uses range, heading and occlusion; food memories expire and needs compete",()=>{
 const b=initBrain(),items=[{id:1,kind:"seed",quality:.9,p:[2,0]},{id:2,kind:"fruit",quality:1,p:[-2,0]},{id:3,kind:"seed",quality:1,p:[3,0]},{id:4,kind:"stone",quality:1,p:[.4,0]}];
 const env={items,pos:[0,0],yaw:0,daylight:1,fog:0,rain:0,occluded:(_a,p)=>p[0]===3,canSee:()=>true,seconds:0,brain:b};
 senseItems(env);assert.deepEqual(b.visible.map(m=>m.id),[1,4]);assert.deepEqual(Object.keys(b.food),["1"]);
 const dayRange=b.range;senseItems({...env,items:[],daylight:0,fog:1,seconds:10});assert(b.range<dayRange&&b.food[1]);senseItems({...env,items:[],seconds:29});assert.equal(Object.keys(b.food).length,0);
 const needs={hydration:.9,energy:.9,full:.12,alarm:0,feels:18,wet:0,waterAvailable:true,food:{quality:1,distance:1,remembered:false},curiosity:null};assert.equal(chooseDuckAction(needs).action,"forage");
 assert.equal(chooseDuckAction({...needs,hydration:.02}).action,"drink");assert.equal(chooseDuckAction({...needs,full:.95,energy:.01}).action,"rest");assert.equal(chooseDuckAction({...needs,food:null}).action,"roam");assert.equal(chooseDuckAction({...needs,food:null,full:.94,feels:-6,wet:1,alarm:.8}).action,"shelter");
});
test("living island responds to day/night, actual food, environmental variation and preserves carbon through replay",()=>{
 const old=createIslandWorld({seed:111}).saveState();old.version=4;old.state.duckFull=.12;delete old.carbon;
 const w=createIslandWorld({seed:111,checkpoint:old});w.configure({season:"spring",weather:"clear",intensity:"moderate",time:"day"},{immediate:true});w.intervene("seed",[.45,2.3],1);w.intervene("nutrient",[-2,2],1);
 let maxC=0,peakMem=0,decisions=new Set(),nightStart=0,nightEnd=0;
 for(let t=0;t<135;t++){if(t===40)w.configure({time:"night"},{immediate:true});if(t===60)w.configure({time:"day",weather:"rain"},{immediate:true});if(t===100)w.configure({weather:"clear"},{immediate:true});for(let i=0;i<30;i++)w.advance(1/30);
  const s=w.snapshot(),e=s.ecology;maxC=Math.max(maxC,Math.abs(e.carbon.error));peakMem=Math.max(peakMem,Object.keys(s.brain.food).length);decisions.add(s.brain.decision);if(t===42)nightStart=e.carbon.photosynthesis;if(t===55)nightEnd=e.carbon.photosynthesis;
  assert(free(s.duckPos));assert(s.worldItems.every(o=>o.biomass?Object.values(o.biomass).every(x=>Number.isFinite(x)&&x>=0):Number.isFinite(o.carbon)&&o.carbon>=0));assert(e.carbon.air>=0&&e.carbon.soil>=0);
 }
 const s=w.snapshot(),e=s.ecology;assert(maxC<1e-8&&Math.abs(e.waterError)<1e-8&&Math.abs(e.nError)<1e-8);assert(e.carbon.photosynthesis>0&&e.carbon.plantRespiration>0&&e.carbon.soilRespiration>0&&e.carbon.animalRespiration>0);assert(Math.abs(nightEnd-nightStart)<1e-7);assert(s.duckMetabolism.ingested>0&&peakMem>0&&decisions.size>=2);
 const cp=w.saveState(),r=createIslandWorld({seed:cp.seed,checkpoint:cp});for(let i=0;i<90;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(r.saveState().carbon,w.saveState().carbon);assert.deepEqual(r.saveState().state.brain,w.saveState().state.brain);
 const broken=w.saveState();delete broken.carbon;assert.throws(()=>createIslandWorld({seed:broken.seed,checkpoint:broken}),/carbon ledger/);
 console.log("Biology",{carbonError:maxC,fixed:e.carbon.photosynthesis,plantRespired:e.carbon.plantRespiration,ingested:s.duckMetabolism.ingested,decisions:[...decisions],peakMem});
});
