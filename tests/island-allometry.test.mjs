import test from "node:test";import assert from "node:assert/strict";
import {matureTreeBiomass,treeCrownState,treeNitrogenRequirement} from "../js/island-allometry.js";
import {treePhenology,biomassTotal,plantMaintenanceRate,createCarbonCycle,allocateGrowth} from "../js/island-biology.js";
import {createIslandWorld} from "../js/island-world.js";
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test("same finite adult carbon, realistic reference leaf area and equivalent bole dimensions",()=>{
 for(const needle of [false,true]){const b=matureTreeBiomass(1.625,1.43,needle),shape=treeCrownState(b,1.43,needle);near(biomassTotal(b),1.625);assert(b.stem>b.root&&b.leaf<.10*biomassTotal(b));assert(shape.lai>0&&shape.lai<=(needle?5:3.5)+1e-10);assert(shape.dbhM>.12&&shape.dbhM<.65);assert(shape.heightM>8&&shape.heightM<15);assert(treeNitrogenRequirement(b)<.065);assert(plantMaintenanceRate(b,{tree:true,mature:true,traits:{needle}})<plantMaintenanceRate(b,{tree:true,mature:false,traits:{needle}}));}
});
test("historical excess foliage senesces into finite litter and reserve; depleted mature stems do not become new leaves",()=>{
 const b={leaf:.585,root:.43875,stem:.34125,reserve:.26,fruit:0},initial=biomassTotal(b);let litter=0;
 const before=treeCrownState(b,1.43,false);for(let i=0;i<900;i++)litter+=treePhenology(b,1/30,{temp:18,crownSize:1.43,initialC:initial}).litter;
 assert(before.lai>20&&treeCrownState(b,1.43,false).lai<before.lai);near(biomassTotal(b)+litter,initial);
 const old={leaf:0,root:.25,stem:.3,reserve:0,fruit:0};for(let i=0;i<300;i++)treePhenology(old,.2,{temp:18,crownSize:1.43,initialC:1});assert.deepEqual(old,{leaf:0,root:.25,stem:.3,reserve:0,fruit:0});
});
test("new tissues respect foliage target; conserved carbon includes construction cost",()=>{
 const b=matureTreeBiomass(1.625,1.43,false),c=createCarbonCycle([{moisture:.5}],()=>biomassTotal(b)),leaf=b.leaf;
 allocateGrowth(b,1,25,{moistureFit:1,rootAeration:1,sun:1,growth:1,cycle:c,tree:true,mature:true,crownSize:1.43,initialC:1.625,traits:{needle:false}});
 assert(b.leaf<=leaf+1e-9);near(c.stats().error,0);
});
test("world starts with plausible adult LAI, conserved element stocks and exact historical-style restore",()=>{
 const w=createIslandWorld({seed:2711});let r;try{const cp=w.saveState(),s=w.snapshot();assert(s.ecology.allometry.every(a=>a.lai>0&&a.lai<=5+1e-9));assert(s.core.audit.ok);r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(r.saveState(),cp);for(let i=0;i<90;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());assert(w.snapshot().core.audit.ok);}finally{r?.dispose();w.dispose();}
});
