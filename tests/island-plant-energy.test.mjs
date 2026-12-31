import test from "node:test";import assert from "node:assert/strict";
import {makeBiomass,biomassTotal,createCarbonCycle,plantMetabolism,plantMaintenanceRate,growthCarbonCapacity,allocateGrowth,allocateFruit,HERB_CN} from "../js/island-biology.js";
import {WORLD} from "../js/island-core.js";
import {createIslandWorld} from "../js/island-world.js";
const env={sun:1,temp:20,moistureFit:1,rootAeration:1,nutrientFit:1,traits:{temp:20,light:.5,heat:42}};
test("daily rate follows functional-type tissue carbon, day/night and Q10",()=>{
 const b={leaf:1,root:0,stem:0,reserve:0,fruit:0};
 assert(Math.abs(plantMaintenanceRate(b,{temp:20})*WORLD.activeSecondsPerDay-.0098)<1e-12);
 assert(Math.abs(plantMaintenanceRate(b,{tree:true,temp:20,traits:{needle:true}})*WORLD.activeSecondsPerDay-.00604)<1e-12);
 assert(plantMaintenanceRate(b,{temp:30})>plantMaintenanceRate(b,{temp:20}));
 const root={leaf:0,root:1,stem:0,reserve:0,fruit:0};
 assert(plantMaintenanceRate(root,{tree:true,temp:0,dormancy:1})>0);
});
test("finite photosynthesis, maintenance, growth respiration and reserve floor conserve carbon",()=>{
 const b=makeBiomass(.12),cells=[{moisture:.5,soilTemp:20,rootOxygen:1}],c=createCarbonCycle(cells,()=>biomassTotal(b));
 const dry=plantMetabolism(b,1,{...env,waterSupply:()=>0},c);assert(dry.potential>0&&dry.photosynthesis===0&&dry.respiration>0);
 const day=plantMetabolism(b,1,{...env,waterSupply:q=>q},c);assert(day.photosynthesis>0&&day.photosynthesis<=day.potential);
 const night=plantMetabolism(b,1,{...env,sun:0},c);assert.equal(night.photosynthesis,0);
 const prior=b.reserve,cap=growthCarbonCapacity(b),mass=allocateGrowth(b,1,HERB_CN,{moistureFit:1,rootAeration:1,sun:1,growth:.5,cycle:c});assert(Math.abs(mass-cap)<1e-12);assert(Math.abs(prior-b.reserve-mass*1.25)<1e-12);assert.equal(allocateFruit(b,1,HERB_CN,c),0);
 const f=c.stats().plantFluxes.herb;assert(f.potential>=f.waterLimited&&f.waterLimited>=f.fixed&&Math.abs(f.growthRespiration-mass*.25)<1e-12&&f.maintenancePaid<=f.maintenanceDemand);assert(Math.abs(c.stats().error)<1e-12);
 const cp=c.save();c.restore(cp);assert.deepEqual(c.save(),cp);delete cp.plantFluxes;c.restore(cp);assert.deepEqual(c.stats().plantFluxes,{});
});
test("old full world checkpoint and continued simulation keep inventories, deterministic diagnostics",()=>{
 const a=createIslandWorld({seed:2711});a.configure({season:"summer",weather:"clear",time:"auto"},{immediate:true});for(let i=0;i<90;i++)a.advance(1/30);
 const cp=a.saveState(),b=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(b.saveState(),cp);
 for(let i=0;i<30;i++){a.advance(1/30);b.advance(1/30);}assert.deepEqual(a.saveState(),b.saveState());assert(a.snapshot().core.audit.ok);
 const old=a.saveState();delete old.carbon.plantFluxes;const r=createIslandWorld({seed:old.seed,checkpoint:old});assert.equal(r.snapshot().ecology.carbon.total,a.snapshot().ecology.carbon.total);assert.deepEqual(r.snapshot().ecology.carbon.plantFluxes,{});a.dispose();b.dispose();r.dispose();
});
