import test from "node:test";
import assert from "node:assert/strict";
import {WORLD,SOIL_PROFILE,rootWaterVolume,aquiferWaterVolume} from "../js/island-core.js";
import {springWaterProfile,rootCoverFraction,evapotranspirationPartition,landEvaporationEnvelope} from "../js/island-soil-water.js";
import {createGroundwater} from "../js/island-water-cycle.js";
import {createIslandWorld,terrainHeight,pondFactor,trailZ,treeSpecs,puddles,buildingZones} from "../js/island-world.js";
import {soilProfileAt} from "../js/island-soil-profile.js";
import {soilNutrientProfile} from "../js/island-soil-nutrients.js";
import {PN} from "../js/island-chemistry.js";
const near=(a,b,t=1e-8)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);

test("seasonal soil profile follows horizon, drainage and head without exceeding pore capacity",()=>{
 const c={height:.05,moisture:.415},dryProfile={horizons:[{code:"A",topM:0,bottomM:.20},{code:"E",topM:.20,bottomM:.40},{code:"B",topM:.40,bottomM:1.2}],drainageTendency:.08,parentMaterial:.5};
 const wetProfile={...dryProfile,horizons:[{code:"O",topM:0,bottomM:.08},{code:"A",topM:.08,bottomM:.30},{code:"B",topM:.30,bottomM:1.2}],drainageTendency:.8};
 const edge=springWaterProfile(c,{profile:dryProfile,edgeDistance:.15}),interior=springWaterProfile(c,{profile:dryProfile,edgeDistance:3}),wet=springWaterProfile(c,{profile:wetProfile,edgeDistance:3});
 assert(wet.theta>interior.theta&&interior.theta>edge.theta);assert(wet.groundFraction>interior.groundFraction&&interior.groundFraction>edge.groundFraction);
 for(const p of [edge,interior,wet]){assert(p.theta>=SOIL_PROFILE.wiltingPoint&&p.theta<=SOIL_PROFILE.fieldCapacity);assert(p.groundFraction>=0&&p.groundFraction<=1);assert(p.head<=c.height-SOIL_PROFILE.rootDepthM/WORLD.lengthMeters);near(p.moisture*SOIL_PROFILE.rootPorosity,p.theta);}
});

test("actual live canopy splits one finite evapotranspiration energy envelope",()=>{
 const bare=rootCoverFraction({grassShoot:0,mossC:0}),sparse=rootCoverFraction({grassShoot:.001,mossC:0}),dense=rootCoverFraction({grassShoot:.005,mossC:.001});
 assert.equal(bare,0);assert(dense>sparse&&sparse>0);assert(rootCoverFraction({grassShoot:.005,mossC:.001,snow:1})<dense*.1);
 assert(rootCoverFraction({grassShoot:0,mossC:0},.5)>.49);
 const a=evapotranspirationPartition(.003,bare),b=evapotranspirationPartition(.003,dense);
 near(a.rootBudget,0);assert(b.rootBudget>0&&b.soilBudget<a.soilBudget);near(b.rootBudget+b.soilBudget,.003);
 for(const c of [0,.2,.8,1]){const p=evapotranspirationPartition(0,c);assert.equal(p.rootBudget+p.soilBudget,0);}
 assert.throws(()=>evapotranspirationPartition(-.01,.5));
});

test("fresh aquifer initial volume is exactly captured; a legacy reset still starts empty",()=>{
 const cells=[{p:[0,0],height:.2,pondCell:false,neighbors:[]},{p:[.6,0],height:.12,pondCell:true,neighbors:[]}];
 const a=createGroundwater(cells,{area:WORLD.fieldArea,soilCap:rootWaterVolume(),edgeDistance:()=>5,pondFloor:-.5,initialGroundwater:()=>.45});
 near(a.stats().volume,aquiferWaterVolume()*.45);near(a.stats().budget.initial,a.stats().volume);near(a.stats().budget.error,0);near(cells[1].groundV,0);
 near((cells[0].height-cells[0].waterTable)*WORLD.lengthMeters,SOIL_PROFILE.rootDepthM+SOIL_PROFILE.aquiferDepthM*.55);
 a.reset();near(a.stats().volume,0);near(a.stats().budget.initial,0);
});

test("new-world hydrology conserves initial spring storage, water uptake and thermal/boundary balances",()=>{
 const w=createIslandWorld({seed:19});
 try{
   const init=w.snapshot(),cells=init.fieldCells.filter(c=>!c.pondCell),g=init.ecology.groundwater;
   assert(g.volume>0&&g.volume<g.capacity);near(g.volume,g.budget.initial);near(init.ecology.initialWater,init.ecology.waterTotal);
   assert(cells.every(c=>c.moisture*SOIL_PROFILE.rootPorosity>=SOIL_PROFILE.wiltingPoint&&c.moisture*SOIL_PROFILE.rootPorosity<=SOIL_PROFILE.fieldCapacity+1e-9));
   near(init.ecology.waterIn,0);near(init.ecology.waterOut,0);
   for(let i=0;i<120;i++)w.advance(1/30);
   const e=w.snapshot(),p=e.ecology;
   assert(p.plantTranspired>0);near(p.waterError,0);near(p.groundwater.budget.error,0);assert(e.core.audit.ok);
   const terrestrial=e.fieldCells.filter(c=>!c.pondCell&&c.grassHabitat>0);
   const errors=terrestrial.map(c=>{
    const profile=soilProfileAt(c.p,{height:terrainHeight,pondFactor,trailZ,treeSpecs,puddles,buildingZones});
    const mass=soilNutrientProfile(c,profile).dryMass,unfrozen=c.soilV>0?Math.max(0,c.soilV-(c.soilIceV||0))/c.soilV:1;
    const mgKg=Math.min(c.nMass,c.soilP/PN)*unfrozen/mass*1e6;
    return Math.abs(c.nutrient-mgKg/(mgKg+12));
   });
   assert(Math.max(...errors)<.03,"derived fertility should track actual mineral concentration, not legacy .035 normalization");
   const cp=w.saveState(),resume=createIslandWorld({seed:19,checkpoint:cp});try{assert.deepEqual(resume.saveState(),cp);}finally{resume.dispose();}
 }finally{w.dispose();}
});

test("inundated bed cannot double-spend exposed-soil evaporation, but exposed bed retains its envelope",()=>{
 const c={pondCell:true,height:-.15,soilV:.005,surfaceV:.001},land={...c,pondCell:false},v=.0003;
 assert.equal(landEvaporationEnvelope(v,c,-.06,.5),0);
 assert.equal(landEvaporationEnvelope(v,c,-.18,.5),v);
 assert.equal(landEvaporationEnvelope(v,c,-.06,0),v,"dry bed silt height alone is not overlying water");
 assert.equal(landEvaporationEnvelope(v,land,-.06,.5),v);
 assert.equal(c.soilV,.005);assert.equal(c.surfaceV,.001);
 const w=createIslandWorld({seed:1818});
 try{
  w.configure({season:"summer",weather:"clear",time:"day",intensity:"strong"},{immediate:true});
  const init=w.snapshot(),under=init.fieldCells.filter(c=>c.pondCell&&c.height<init.ecology.pondLevel);assert(under.length>0);
  assert(under.every(c=>landEvaporationEnvelope(v,c,init.ecology.pondLevel,init.ecology.pondVolume)===0));
  for(let i=0;i<90;i++)w.advance(1/30);
  const s=w.snapshot(),e=s.ecology;
  assert(e.pondBudget.evaporation>0,"the actual exposed pond surface still evaporates");
  near(e.pondBudget.error,0);near(e.waterError,0);near(e.pondEnergy.error,0,.02);assert(s.core.audit.ok);
 }finally{w.dispose();}
});
