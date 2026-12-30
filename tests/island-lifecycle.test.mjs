import test from "node:test";
import assert from "node:assert/strict";
import {initDuckLifecycle,updateDuckLifecycle,validDuckLifecycle,initTreeLifecycle,updateTreeLifecycle,decayFraction} from "../js/island-lifecycle.js";
import {createIslandWorld} from "../js/island-world.js";
import {createIslandPhysics} from "../js/island-physics.js";
const dry={health:0,hydration:0,adequacy:1,body:.22,reserve:.035,coreTemp:41};
test("short critical episodes can recover but sustained critical conditions cannot revive the animal",()=>{
 const d=initDuckLifecycle();assert(!updateDuckLifecycle(d,30,dry,30,.25));
 assert(!updateDuckLifecycle(d,30,{...dry,hydration:.5,health:.6},60,.25));assert.equal(d.dryDays,0);
 assert(updateDuckLifecycle(d,61,dry,121,.25));assert.equal(d.phase,"carcass");assert.equal(d.cause,"dehydration");
 assert(!updateDuckLifecycle(d,100,{...dry,hydration:1,health:1},221,.25));assert.equal(d.phase,"carcass");assert(validDuckLifecycle(d));
 assert(decayFraction(30,20,.8) > decayFraction(30,-5,.2));
});
test("winter leaflessness is not death; prolonged root and reserve exhaustion causes an irreversible standing snag",()=>{
 const t=initTreeLifecycle(1.625);assert(!updateTreeLifecycle(t,900,{leaf:0,root:.3,reserve:.12},900));assert.equal(t.phase,"alive");
 assert(updateTreeLifecycle(t,211,{leaf:0,root:.01,reserve:.001},1111));assert.equal(t.phase,"standingDead");
 assert(!updateTreeLifecycle(t,100,{leaf:1,root:1,reserve:1},1211));assert.equal(t.phase,"standingDead");
});
test("native world death returns actual stocks, prevents motion and food intake, and saves deterministically",async()=>{
 const seed=1616,source=createIslandWorld({seed,physics:await createIslandPhysics()}),cp=source.saveState();
 // Redistribute the initial body water into atmospheric vapor to create a
 // deliberately dry animal without creating or destroying any system water.
 const volume=cp.hydrology.duckWater;cp.hydrology.duckWater=0;cp.hydrology.vapor+=volume;cp.field[0].airWater+=volume;
 delete cp.hydrology.moistEnergyBase;cp.state.duckHealth=0;cp.state.duckLifecycle.dryDays=1.9999;
 const tree=cp.state.treeCarbon[0];tree.stem+=tree.root+tree.reserve+tree.leaf;tree.root=tree.reserve=tree.leaf=0;cp.state.treeLifecycle[0].exhaustedDays=6.9999;
 const w=createIslandWorld({seed,physics:await createIslandPhysics(),checkpoint:cp});source.dispose();
 const start=w.snapshot(),p=start.duckPos;
 for(let i=0;i<120;i++)w.advance(1/30);
 const s=w.snapshot(),e=s.ecology;
 assert.equal(s.duckLifecycle.phase,"carcass");assert.equal(s.duckLifecycle.cause,"dehydration");assert.equal(s.duckHealth,0);assert.deepEqual(s.duckPos,p);
 assert(s.duckLifecycle.returnedC>0&&s.duckLifecycle.returnedN>0);assert.equal(s.treeLifecycle[0].phase,"standingDead");assert(s.treeLifecycle[0].returnedC>0);
 assert(s.core.audit.ok);assert(Math.abs(e.waterError)<1e-8&&Math.abs(e.nError)<1e-8&&Math.abs(e.carbon.error)<1e-8&&Math.abs(e.chemistry.error)<1e-8);
 const saved=w.saveState(),r=createIslandWorld({seed,physics:await createIslandPhysics(),checkpoint:saved});assert.deepEqual(r.saveState(),saved);
 for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());assert(r.snapshot().core.audit.ok);w.dispose();r.dispose();
});
test("remaining carcass water and phosphorus return to environment and the decomposed body no longer participates",async()=>{
 const seed=1617,source=createIslandWorld({seed,physics:await createIslandPhysics()}),cp=source.saveState();
 const m=cp.state.duckMetabolism,initial=m.body+m.reserve+m.gut+m.feces,cell=cp.field.find(c=>!c.pondCell&&c.soilP>.0001),p=.0001;
 cell.humusC+=initial-5e-7;m.body=5e-7;m.reserve=m.gut=m.feces=0;
 cell.soilP-=p;cp.hydrology.chemistry.animalP+=p;
 Object.assign(cp.state.duckLifecycle,{phase:"carcass",deathAt:0,cause:"synthetic terminal fixture",initialC:5e-7});
 cp.state.duckHealth=cp.state.duckFull=cp.state.duckEnergy=0;
 const w=createIslandWorld({seed,physics:await createIslandPhysics(),checkpoint:cp});source.dispose();w.advance(1/30);
 const s=w.snapshot();assert.equal(s.duckLifecycle.phase,"decomposed");assert(Math.abs(s.duckLifecycle.returnedP-p)<1e-12);
 assert(Math.abs(s.duckLifecycle.returnedWater-cp.hydrology.duckWater)<1e-12);assert(s.core.audit.ok);
 const saved=w.saveState(),r=createIslandWorld({seed,physics:await createIslandPhysics(),checkpoint:saved});assert.deepEqual(r.saveState(),saved);
 for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());assert(r.snapshot().core.audit.ok);w.dispose();r.dispose();
});
