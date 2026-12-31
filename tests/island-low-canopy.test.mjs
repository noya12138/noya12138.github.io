import test from "node:test";import assert from "node:assert/strict";
import {lowPlantState,lowPlantBiomass,lowPlantReference} from "../js/island-allometry.js";
import {biomassTotal,herbPhenology} from "../js/island-biology.js";
import {PLANTS} from "../js/island-systems.js";
import {rootGasState,rootOxygenFit} from "../js/island-stress.js";
import {createIslandWorld} from "../js/island-world.js";
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test("reference herb patch uses finite fractional area and physically plausible LAI",()=>{
 for(const spec of Object.values(PLANTS)){const m=.65*lowPlantReference(spec),b=lowPlantBiomass(m,spec),g=lowPlantState(b,spec);near(biomassTotal(b),m);assert(g.area>0&&g.area<9);assert(g.actualLAI<=g.lai+1e-9);assert(g.actualLAI>0);}
 const shrub={shape:"shrub"},b=lowPlantBiomass(.012,shrub,true),g=lowPlantState(b,shrub,true);near(biomassTotal(b),.012);assert(g.actualLAI<=g.lai+1e-9);
});
test("legacy leaf excess transfers to litter and reserves without overwriting old plant stock",()=>{
 const b={leaf:.0324,root:.0243,stem:.0189,reserve:.0144,fruit:0},initial=biomassTotal(b),spec=PLANTS.meadow,prior=lowPlantState(b,spec).actualLAI;let litter=0;
 for(let i=0;i<1200;i++)litter+=herbPhenology(b,.1,{temp:18,dormancy:0,lowTarget:lowPlantState(b,spec).target}).litter;
 near(biomassTotal(b)+litter,initial);assert(litter>0&&lowPlantState(b,spec).actualLAI<prior);
});
test("physical oxygen volume, waterlogged diffusion and root access",()=>{
 const dry=rootGasState({soilSaturation:0,moisture:0,soilTemp:20}),wet=rootGasState({soilSaturation:1,moisture:1,soilTemp:20,surfaceDepth:.01}),mid=rootGasState({soilSaturation:.5,moisture:.5,soilTemp:20});
 // 9 m2 x .6 m x .45 porosity and ~279 g O2/m3 dry gas; g/reference mass unit.
 assert(dry.capacity>5&&dry.capacity<6);assert(wet.capacity>.1&&wet.capacity<.3);
 assert(wet.exchangeRate<mid.exchangeRate/1000&&mid.exchangeRate<dry.exchangeRate);
 near(rootOxygenFit(dry.capacity,dry),1);assert(rootOxygenFit(wet.capacity,wet)<.1);
});
test("new low-plant inventories are physically scaled and deterministic",()=>{
 const w=createIslandWorld({seed:2711});let r;try{const s=w.snapshot(),cp=w.saveState();assert(s.ecology.lowAllometry.length>0&&s.ecology.lowAllometry.every(v=>v.actualLAI<=v.lai+1e-9));assert(s.core.audit.ok);r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);for(let i=0;i<60;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());assert(w.snapshot().core.audit.ok);}finally{w.dispose();r?.dispose();}
});
