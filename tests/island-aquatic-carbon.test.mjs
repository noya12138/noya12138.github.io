import test from "node:test";import assert from "node:assert/strict";
import {createPondBiogeochemistry,carbonateEquilibrium,aquaticBiomassC,landCarbon,landOrganicN,LAND_C} from "../js/island-aquatic-carbon.js";
import {createPondColumn} from "../js/island-water-cycle.js";
import {initAquatic,aquaticN} from "../js/island-systems.js";
import {createIslandWorld,pond} from "../js/island-world.js";
test("carbonate speciation conserves inorganic carbon and responds to acidification",()=>{
 const a=carbonateEquilibrium(.024,1.75,1,18),acid=carbonateEquilibrium(.040,1.75,1,18),alk=carbonateEquilibrium(.024,2.2,1,18);
 assert(Math.abs(a.co2+a.hco3+a.co3-.024)<1e-12);assert(acid.pH<a.pH&&alk.pH>a.pH&&acid.co2>a.co2);assert(a.hco3>a.co2&&a.hco3>a.co3);console.log({pH:a.pH,acid:acid.pH,alkaline:alk.pH});
});
test("two-box aquatic food web conserves C/N through photosynthesis, anoxia, methane, freezing, melting and exports",()=>{
 const a=initAquatic(.01),bio=createPondBiogeochemistry(),column=createPondColumn(1,20,8),cells=[{soilCarbon:.2}],air={co2:1,ch4:0},carbon={takeAir:q=>{const x=Math.min(q,air.co2);air.co2-=x;return x;},giveAir:q=>air.co2+=q,emitMethane:q=>air.ch4+=q,co2Factor:()=>1};
 let n=.01-aquaticN(a),v=1,ice=0,exportC=0,exportN=0;
 const takeN=q=>{const x=Math.min(n,q);n-=x;return x;},releaseN=q=>n+=q;
 bio.seed(a,v,carbon,cells,takeN);const c0=air.co2+air.ch4+cells[0].soilCarbon+bio.total(a),n0=n+aquaticN(a)+bio.organicN();
 cells[0].soilCarbon-=.025;n-=.001;bio.depositOrganic(.025,.001);
 const step=(dt,light,wind,iceCover)=>{column.heat(dt,{airTemp:20,light,wind,ice:iceCover,bedTemp:12});bio.step(a,dt,{volume:v,airTemp:20,light,wind,iceCover,silt:.0005,column,takeN,releaseN,carbon});};
 for(let i=0;i<200;i++)step(.2,1,.4,0);
 const day=bio.stats(a,v,20);assert(day.fixed>0&&day.microbialGrowth>0&&day.microbialGrazing>0&&day.calcitePrecipitation>0);
 const fixed=day.fixed;for(let i=0;i<300;i++)step(.2,0,.03,0);const night=bio.stats(a,v,20);assert.equal(night.fixed,fixed);assert(night.methaneOut>0&&night.respired>day.respired);
 bio.waterOut(.8,v,"freeze");column.remove(.8);v-=.8;ice+=.8;assert(bio.stats(a,v).ice>0);
 const melt=bio.thaw(.8,ice);bio.meltIn(.8,v,melt);column.add(.8,0,0);v+=.8;ice=0;
 const out=bio.waterOut(.25,v,"seepage","deep");column.remove(.25,"deep");v-=.25;exportC+=out.dic+out.doc+out.ch4+out.poc+out.mic;exportN+=out.don+out.pon+out.micN;
 assert.equal(out.poc,0);assert.equal(out.mic,0);
 const out2=bio.waterOut(.2,v,"overflow");column.remove(.2);v-=.2;exportC+=out2.dic+out2.doc+out2.ch4+out2.poc+out2.mic;exportN+=out2.don+out2.pon+out2.micN;
 assert(out2.poc>0);const end=bio.stats(a,v);assert(Math.abs(end.error)<1e-10);assert(Math.abs(air.co2+air.ch4+cells[0].soilCarbon+bio.total(a)+exportC-c0)<1e-10);assert(Math.abs(n+aquaticN(a)+bio.organicN()+exportN-n0)<1e-10);console.log({fixed:day.fixed,CH4:night.methaneOut,microbes:night.microbes,mineral:night.mineralCarbon,buried:night.buried,pondResidual:end.error});
});
test("whole island carries water carbon through storm, drought, freezing and thaw with conserved C/N/water",()=>{
 const w=createIslandWorld({seed:8212}),peak={runoff:0,overflow:0,ice:0,methane:0,gasIn:0,gasOut:0,seepage:0},err={c:0,n:0,w:0,p:0};let lo=20,hi=0;
 // Pond freezing is energy-limited; the warmer preceding storm needs a longer cold spell.
 for(let i=0;i<185;i++){if(i===0)w.configure({season:"spring",weather:"clear",time:"day",intensity:"light"},{immediate:true});if(i===25){w.configure({season:"summer",weather:"storm",time:"day",intensity:"strong"},{immediate:true});w.intervene("nutrient",[pond.x,pond.z],.8);}if(i===55)w.configure({weather:"clear",time:"night"},{immediate:true});if(i===85)w.configure({season:"winter",weather:"snow",time:"night",intensity:"strong"},{immediate:true});if(i===145)w.configure({season:"spring",weather:"rain",time:"day",intensity:"strong"},{immediate:true});for(let j=0;j<30;j++)w.advance(1/30);const e=w.snapshot().ecology,p=e.waterQuality.carbon;
 for(const k of Object.keys(peak))peak[k]=Math.max(peak[k],k==="methane"?p.methaneOut:p[k]);err.c=Math.max(err.c,Math.abs(e.carbon.error));err.n=Math.max(err.n,Math.abs(e.nError));err.w=Math.max(err.w,Math.abs(e.waterError));err.p=Math.max(err.p,Math.abs(p.error));lo=Math.min(lo,e.waterQuality.pH);hi=Math.max(hi,e.waterQuality.pH);
 assert([p.total,p.dic,p.doc,p.poc,p.methane,p.microbes,p.biomass,p.sediment,p.buried,p.mineralCarbon].every(x=>Number.isFinite(x)&&x>=-1e-12));
 }
 // Overflow is conditional on actual storage reaching capacity, not mandatory during a short storm.
 assert(Object.entries(peak).every(([k,x])=>Number.isFinite(x)&&(k==="overflow"?x>=0:x>0)),JSON.stringify(peak));assert(Object.values(err).every(x=>x<1e-8));assert(lo>3&&hi<12);const cp=w.saveState(),r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);for(let i=0;i<60;i++){r.advance(1/30);w.advance(1/30);}assert.deepEqual(r.saveState(),w.saveState());console.log({peak,err,pH:[lo,hi]});
 const corrupt=w.saveState();delete corrupt.hydrology.pondBiogeochemistry;assert.throws(()=>createIslandWorld({seed:corrupt.seed,checkpoint:corrupt}),/Missing pond carbon/);w.dispose();r.dispose();
});
test("pond capacity loss displaces water and dissolved carbon through a real overflow boundary",()=>{
 const source=createIslandWorld({seed:8212}),cp=source.saveState(),e0=source.snapshot().ecology,capacity=e0.pondLiquid/e0.pondFill;
 // An independently specified sediment-filled basin: sediment is external mass, not borrowed water.
 const silt=capacity*.29;cp.hydrology.pondSilt+=silt;cp.hydrology.sedimentIn+=silt;source.dispose();
 const w=createIslandWorld({seed:cp.seed,checkpoint:cp});try{for(let i=0;i<30;i++)w.advance(1/30);const e=w.snapshot().ecology;assert(e.pondBudget.overflow>0&&e.waterQuality.carbon.overflow>0&&e.pondFill<=1);assert([e.waterError,e.nError,e.carbon.error,e.chemistry.error,e.sedimentError,e.pondBudget.error].every(x=>Math.abs(x)<1e-8));console.log("Displaced pond overflow",{water:e.pondBudget.overflow,carbon:e.waterQuality.carbon.overflow});}finally{w.dispose();}
});
test("v8-style migration funds new carbon reservoirs from existing mass rather than creating carbon or nitrogen",()=>{
 const w=createIslandWorld({seed:8});for(let i=0;i<180;i++)w.advance(1/30);const v=w.snapshot(),cp=w.saveState();cp.version=8;const q=v.ecology.waterQuality.carbon;cp.carbon.air+=cp.carbon.methaneAir+q.total;delete cp.carbon.methaneAir;cp.hydrology.pondN+=q.organicN;delete cp.hydrology.pondBiogeochemistry;
 for(const c of cp.field){c.soilCarbon+=landCarbon(c);c.nMass+=landOrganicN(c);for(const k of LAND_C)delete c[k];}
 const r=createIslandWorld({seed:cp.seed,checkpoint:cp}),e=r.snapshot().ecology;assert.equal(r.saveState().version,19);assert(e.waterQuality.carbon.total>0);assert(Math.abs(e.carbon.total-v.ecology.carbon.total)<1e-8);assert(Math.abs(e.nTotal-v.ecology.nTotal)<1e-8);assert(Math.abs(e.carbon.error)<1e-8&&Math.abs(e.nError)<1e-8);w.dispose();r.dispose();
});
