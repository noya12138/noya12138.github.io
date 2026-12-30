import test from "node:test";
import assert from "node:assert/strict";
import {waterUseEfficiency,waterLimitedCarbon,duckWaterDemand} from "../js/island-ecology-rates.js";
import {plantMetabolism,makeBiomass,biomassTotal,createCarbonCycle} from "../js/island-biology.js";
import {createIslandWorld} from "../js/island-world.js";
import {initRefuge,serviceRefuge,REFUGE,validRefuge} from "../js/island-refuge.js";
test("stomatal carbon gain is bounded by actual transpiration, dry air lowers WUE",()=>{
 const humid=waterUseEfficiency(20,.85),dry=waterUseEfficiency(30,.2);assert(humid>dry&&dry>=2&&humid<=6);
 assert.equal(waterLimitedCarbon(.02,()=>0,4),0);
 assert.equal(waterLimitedCarbon(.02,request=>request/2,4),.01);
 const b=makeBiomass(.12),cells=[{moisture:.8,soilTemp:22,rootOxygen:.9}],c=createCarbonCycle(cells,()=>biomassTotal(b));
 const e={sun:1,temp:22,moistureFit:1,rootAeration:1,nutrientFit:1,waterSupply:()=>0,waterEfficiency:4};
 const q=plantMetabolism(b,1,e,c);assert.equal(q.photosynthesis,0);assert(q.respiration>0);
 assert(Math.abs(c.stats().error)<1e-10);
});
test("hot dry active duck needs more water; resident delivery during drought is bounded and does not import grain in warm weather",()=>{
 const cool=duckWaterDemand(30,{temp:15,humidity:.8,heatStress:0,walking:false}),hot=duckWaterDemand(30,{temp:33,humidity:.25,heatStress:1,walking:true});
 assert(hot.amount>cool.amount&&hot.evaporativeShare>cool.evaporativeShare);
 const r=initRefuge();let water=0,food=0;const supplies={day:1,cold:false,dry:true,waterInput:q=>water+=q,foodInput:q=>food+=q};
 assert(!serviceRefuge(r,{...supplies,returns:0}));assert(serviceRefuge(r,{...supplies,returns:1}));assert(!serviceRefuge(r,{...supplies,returns:2}));
 assert.equal(water,REFUGE.waterDelivery);assert.equal(food,0);assert.equal(r.foodC,0);assert(validRefuge(r));
 assert(!serviceRefuge(r,{...supplies,day:2,returns:3,dry:false}));
});
test("live island balances wet excreta and transpiration while preserving exact replay",()=>{
 const seed=521,w=createIslandWorld({seed});
 w.configure({season:"summer",weather:"rain",time:"day"},{immediate:true});
 for(let i=0;i<900;i++)w.advance(1/30);
 const v=w.snapshot(),e=v.ecology;
 assert(v.core.audit.ok);assert(e.plantTranspired>0&&e.duckWaterTurnover.excreted>0&&e.duckWaterTurnover.vapor>0);
 assert(e.duckWaterTurnover.requested+1e-9>=e.duckWaterTurnover.excreted+e.duckWaterTurnover.vapor);
 assert(v.fieldCells.every(c=>Number.isFinite(c.transpirationBudget)&&c.transpirationBudget>=0));
 const cp=w.saveState(),r=createIslandWorld({seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);
 for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());assert(r.snapshot().core.audit.ok);w.dispose();r.dispose();
});
