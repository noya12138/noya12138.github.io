import test from "node:test";import assert from "node:assert/strict";
import {O2_PER_C,O2_PER_METHANE_C,DENIT_C_PER_N,INITIAL_MINERAL_N_CAP,createSoilChemistry} from "../js/island-chemistry.js";
import {makeBiomass,biomassTotal,plantMetabolism,plantMaintenanceComponents,createCarbonCycle} from "../js/island-biology.js";
import {advanceSoilLife} from "../js/island-soil-life.js";
import {soilCarbonTransform,landCarbon} from "../js/island-aquatic-carbon.js";
import {initTreeLifecycle,updateTreeLifecycle} from "../js/island-lifecycle.js";
import {createIslandWorld} from "../js/island-world.js";
const near=(a,b,e=1e-9)=>assert(Math.abs(a-b)<e,`${a} != ${b}`);
const cell=(wet=.5)=>({p:[0,0],pondCell:false,grassHabitat:0,nMass:.002,soilTemp:20,moisture:wet,soilSaturation:wet,rootOxygen:.9,surfaceDepth:0,surfaceV:0,soilCarbon:.05,microbeC:.002,microbeN:.002/9,soilDOC:.002,soilDIC:0,soilDON:0,soilCH4:.001,groundDOC:.001,groundDON:0,groundDIC:0,groundCH4:0,groundN:0,surfacePOC:0,surfacePON:0});
const stub=()=>({phosphorus:()=>({total:0}),addPhosphate:()=>{}});
test("each aerobic respiration source consumes stoichiometric oxygen and cannot overspend",()=>{
 const c=cell(),chem=createSoilChemistry([c],stub());chem.initialize();const first=c.soilO2,r=chem.consumeSoilOxygen(c,.0001,"root"),m=chem.consumeSoilOxygen(c,1,"methane",O2_PER_METHANE_C);
 near(r,.0001);near(first,r*O2_PER_C+m*O2_PER_METHANE_C);near(c.soilO2,0);near(chem.consumeSoilOxygen(c,1,"microbe"),0);
 const a=chem.stats();near(a.respirationO2,first);near(Object.values(a.respirationSources).reduce((s,x)=>s+x,0),first);near(a.oxygenError,0);
 const cp=chem.save();delete cp.respirationSources;delete cp.rootInternalO2;chem.restore(cp);near(chem.stats().respirationSources.legacy,first);near(chem.stats().oxygenError,0);
});
test("root metabolism cannot pay aerobic root maintenance without oxygen; shoot respiration remains physical",()=>{
 const b=makeBiomass(.12),c=createCarbonCycle([{moisture:.5}],()=>biomassTotal(b)),env={sun:0,temp:20,moistureFit:1,rootAeration:0,nutrientFit:1,traits:{temp:20,light:.5,heat:42},rootOxygenSupply:()=>0},parts=plantMaintenanceComponents(b,{temp:20,traits:env.traits}),out=plantMetabolism(b,1,env,c);
 near(out.respiration,parts.shoot);near(out.rootMaintenancePaid,0);assert(out.shortfall>0);near(c.stats().error,0);
});
test("microbial growth and oxidation are limited by the same carbon and oxygen stocks",()=>{
 const c=cell(),chem=createSoilChemistry([c],stub());chem.initialize();let co2=0;const h={availableN:()=>c.nMass,takeN:(_p,q)=>{const v=Math.min(c.nMass,q);c.nMass-=v;return v;},depositN:(_p,q)=>c.nMass+=q,consumeSoilOxygen:(_p,q,k)=>chem.consumeSoilOxygen(c,q,k)},carbon={respire:q=>co2+=q,deposit:(c,q)=>c.soilCarbon+=q};const old=c.soilCarbon+c.microbeC,prior=c.soilO2;advanceSoilLife(c,1,0,h,carbon);near(c.soilCarbon+c.microbeC+co2,old);near(prior-c.soilO2,co2*O2_PER_C);
 chem.consumeSoilOxygen(c,10,"microbe");const priorCO2=co2;advanceSoilLife(c,1,0,h,carbon);near(co2,priorCO2);near(c.soilCarbon+c.microbeC+co2,old);near(chem.stats().oxygenError,0);
});
test("DOC leaching, methane, denitrification conserve carbon; no donor means no nitrate loss",()=>{
 const c=cell(.99),chem=createSoilChemistry([c],stub());chem.initialize();const n0=c.nMass,doc0=c.soilDOC,d=chem.step(c,30);assert(d>0);near(doc0-c.soilDOC,d*DENIT_C_PER_N);near(n0-c.nMass,d);near(c.soilDIC,d*DENIT_C_PER_N);
 c.soilDOC=0;near(chem.step(c,30),0);let air=0,ch4=0;const total=c.soilCarbon+landCarbon(c);soilCarbonTransform(c,1,{giveAir:m=>air+=m,emitMethane:m=>ch4+=m},(q,k,ratio)=>chem.consumeSoilOxygen(c,q,k,ratio));near(c.soilCarbon+landCarbon(c)+air+ch4,total);
 near(chem.stats().oxygenError,0);
});
test("chronic root hypoxia eventually kills adult trees without a forced inventory reset",()=>{
 const t=initTreeLifecycle(1.625),b={root:.3,reserve:.12};assert(!updateTreeLifecycle(t,30,b,30,{hypoxic:true,toleranceDays:2}));assert(updateTreeLifecycle(t,30,b,60,{hypoxic:true,toleranceDays:2}));assert(!updateTreeLifecycle(t,300,b,360,{hypoxic:false}));assert.equal(t.phase,"standingDead");near(b.root,.3);
});
test("fresh soil mineral nitrogen respects the physical initial bound, audits and deterministic restore",()=>{
 const w=createIslandWorld({seed:2711});let r;try{const s=w.snapshot();assert(s.fieldCells.filter(c=>!c.pondCell).every(c=>c.nMass<=INITIAL_MINERAL_N_CAP+1e-10));const cp=w.saveState();r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);for(let i=0;i<120;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());assert(w.snapshot().core.audit.ok);assert(w.snapshot().ecology.chemistry.respirationSources.root>0);}finally{w.dispose();r?.dispose();}
});
