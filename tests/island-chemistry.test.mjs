import test from "node:test";import assert from "node:assert/strict";
import {createSoilChemistry,P_FIELDS,DENIT_C_PER_N} from "../js/island-chemistry.js";
import {createPondBiogeochemistry,landWater,addLandWater} from "../js/island-aquatic-carbon.js";
import {createPondColumn} from "../js/island-water-cycle.js";
import {createIslandWorld,pond} from "../js/island-world.js";
import {initAquatic,aquaticN} from "../js/island-systems.js";
const near=(a,b,t=1e-10)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
const stub=()=>({phosphorus:()=>({total:0}),addPhosphate:()=>{}});
const cell=(wet,oxygen)=>({p:[0,0],pondCell:false,grassHabitat:1,grassRoot:.004,microbeC:.004,nMass:.02,soilTemp:18,moisture:wet,water:wet>.8?1:0,ice:0,compaction:.1,rootOxygen:oxygen,surfaceV:.02,soilV:.05});
test("soil phosphorus moves through adsorption, mineralization, nutrient uptake and runoff without loss",()=>{
 const a=cell(.45,.8),b=cell(.5,.7),s=createSoilChemistry([a,b],stub());s.initialize();const start=s.stats();s.addP(a,.001);const n=s.availableN(a)*.2;a.nMass-=n;s.uptake(a,n);assert(s.stats().uptake>0);
 for(let i=0;i<100;i++)s.step(a,.2);const washed=s.wash(a,.005,.002),before=a.surfaceP;a.surfaceP+=washed.dip;a.surfacePOP+=washed.pop;const load=landWater(a,"surface",.01,.02,true);addLandWater(b,"surface",load);assert(b.surfaceP>0&&a.surfaceP<before+washed.dip);const e=s.stats();near(e.total,start.total+.001);near(e.error,0);assert(e.adsorbed>0&&e.desorbed>0&&e.mineralized>0&&e.weathered>0&&e.washoff>0);
 a.soilP=0;assert.equal(s.availableN(a),0);
});
test("waterlogged soil shifts towards low oxygen and denitrification; oxygen ledger closes",()=>{
 const a=cell(.4,.9),b=cell(.99,.05);for(const c of [a,b]){c.soilDOC=.01;c.soilDIC=0;}const initialC=a.soilDOC+b.soilDOC,s=createSoilChemistry([a,b],stub());s.initialize();const initial=a.nMass+b.nMass;let d=0;for(let i=0;i<150;i++){d+=s.step(a,.2);d+=s.step(b,.2);}const e=s.stats();assert(b.redox<a.redox&&e.nitrified>0&&e.denitrified>0);near(a.nMass+b.nMass+d,initial);near(a.soilDIC+b.soilDIC,e.denitrified*DENIT_C_PER_N);near(a.soilDOC+b.soilDOC+a.soilDIC+b.soilDIC,initialC);near(e.oxygenError,0,1e-7);assert(a.ammoniumN>=0&&b.ammoniumN>=0);assert(e.oxygenIn>=0&&e.nitrate>=0);
});
function pondTest(oxygen,extraP=0,depleted=false){const a=initAquatic(.01),bio=createPondBiogeochemistry(),column=createPondColumn(1,20,oxygen),cells=[{soilCarbon:.2}],air={co2:1,ch4:0},carbon={takeAir:q=>{const x=Math.min(q,air.co2);air.co2-=x;return x;},giveAir:q=>air.co2+=q,emitMethane:q=>air.ch4+=q,co2Factor:()=>1};let n=.01-aquaticN(a);const takeN=q=>{const x=Math.min(n,q);n-=x;return x;},releaseN=q=>n+=q;bio.seed(a,1,carbon,cells,takeN);bio.enablePhosphorus(a,1);if(depleted){const cp=bio.save();for(const k of ["top","deep","bed","buried","ice","residue"]){cp[k].dip=cp[k].pop=0;}bio.restore(cp);}let initial=bio.phosphorus().total;bio.addPhosphate(extraP);for(let i=0;i<120;i++){bio.step(a,.2,{volume:1,airTemp:20,light:oxygen>1?.8:0,wind:.05,iceCover:0,silt:.0005,column,takeN,releaseN,carbon});}const p=bio.phosphorus();near(p.total,initial+extraP);const out=bio.waterOut(.1,1,"overflow");near(bio.phosphorus().total+out.dip+out.pop,initial+extraP);return {p,fixed:bio.stats(a,.9).fixed};}
test("pond sediment releases phosphate in anoxia; aqueous phosphorus and exports conserve",()=>{const ox=pondTest(8),anoxic=pondTest(.02);assert(anoxic.p.release>ox.p.release);assert(anoxic.p.burial>0&&ox.p.uptake>0);});
test("world chemistry survives storm, fertilizer and deterministic checkpoint continuation",()=>{
 const w=createIslandWorld({seed:718});const base=w.snapshot().ecology.chemistry;w.configure({season:"summer",weather:"storm",intensity:"strong",time:"day"},{immediate:true});w.intervene("nutrient",[pond.x,pond.z],1);w.intervene("nutrient",[-2,2],1);for(let i=0;i<390;i++)w.advance(1/30);const v=w.snapshot(),q=v.ecology.chemistry;
 assert(q.inputP>0&&q.pond.total>base.pond.total&&q.uptake>0&&q.nitrified>0&&q.exportP>0);near(q.error,0,1e-8);near(q.oxygenError,0,1e-7);assert(v.core.audit.ok);assert(v.fieldCells.every(c=>P_FIELDS.every(k=>Number.isFinite(c[k])&&c[k]>=0)));
 const cp=w.saveState();const damaged=structuredClone(cp);delete damaged.field[0].soilP;assert.throws(()=>createIslandWorld({seed:cp.seed,checkpoint:damaged}),/chemistry field/);const r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.equal(cp.version,19);for(let i=0;i<15;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(r.saveState(),w.saveState());
 const old=structuredClone(cp);old.version=17;delete old.hydrology.chemistry;for(const c of old.field)for(const k of [...P_FIELDS,"soilO2","ammoniumN","mineralNLast","soilPH","redox"])delete c[k];for(const k of ["pActive","pLiving","pRelease","pBurial","pUptake"])delete old.hydrology.pondBiogeochemistry[k];for(const b of ["top","deep","bed","buried","ice","residue"]){delete old.hydrology.pondBiogeochemistry[b].dip;delete old.hydrology.pondBiogeochemistry[b].pop;}delete old.core.audit.peaks.phosphorus;delete old.core.audit.peaks.soilOxygen;const m=createIslandWorld({seed:cp.seed,checkpoint:old});const before=m.snapshot().ecology;near(before.waterTotal,v.ecology.waterTotal,1e-8);near(before.nTotal,v.ecology.nTotal,1e-8);near(before.carbon.total,v.ecology.carbon.total,1e-8);near(before.chemistry.error,0);assert(m.saveState().version===19);
 console.log("Chemistry",JSON.stringify({pError:q.error,oxygenError:q.oxygenError,denitrified:q.denitrified,export:q.exportP,pond:q.pond.total}));
 w.dispose();r.dispose();m.dispose();
});

test("adequate phosphate supports more aquatic carbon fixation when phosphate limits growth",()=>{const low=pondTest(8,0,true),rich=pondTest(8,.002,true);console.log("P-limited fixation",low.fixed,rich.fixed);assert(rich.fixed>low.fixed);});
