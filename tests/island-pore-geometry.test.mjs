import test from "node:test";
import assert from "node:assert/strict";
import {createIslandWorld,random01} from "../js/island-world.js";
import {WORLD,SOIL_PROFILE,rootWaterVolume,aquiferWaterVolume} from "../js/island-core.js";
import {landEnthalpy} from "../js/island-transport.js";
const near=(a,b,t=1e-8)=>assert(Math.abs(a-b)<t,String(a)+" != "+String(b));
const sum=(cells,k)=>cells.reduce((s,c)=>s+c[k],0);
test("root pore volume uses layer thickness and dimensionless porosity, not a scene depth",()=>{
 const a=WORLD.fieldArea*WORLD.lengthMeters**2;
 near(rootWaterVolume()*WORLD.volumeM3,a*SOIL_PROFILE.rootDepthM*SOIL_PROFILE.rootPorosity);
 near(aquiferWaterVolume()*WORLD.volumeM3,a*SOIL_PROFILE.aquiferDepthM*SOIL_PROFILE.specificYield);
 assert(SOIL_PROFILE.residualWater<SOIL_PROFILE.wiltingPoint&&SOIL_PROFILE.wiltingPoint<SOIL_PROFILE.fieldCapacity&&SOIL_PROFILE.fieldCapacity<SOIL_PROFILE.rootPorosity&&SOIL_PROFILE.rootPorosity<1);
 const world=createIslandWorld({seed:1901});const v=world.snapshot();
 assert(v.fieldCells.every(c=>c.soilV<=rootWaterVolume()&&c.plantAvailableWater>=0&&c.plantAvailableWater<=1));
 for(const c of v.fieldCells.filter(c=>!c.pondCell&&!c.groundV))near((c.height-c.waterTable)*WORLD.lengthMeters,SOIL_PROFILE.rootDepthM+SOIL_PROFILE.aquiferDepthM,1e-8);
 world.dispose();
});
test("overfilled legacy soil redistributes both liquid and frozen water without destroying energy or inventories",()=>{
 const seed=1902,w=createIslandWorld({seed}),cp=w.saveState();
 const reference=cp.field.filter(c=>!c.pondCell).reduce((s,c)=>s+landEnthalpy(c),0);
 // Construct a real pre-profile synthetic fixture: the old root-zone
 // moisture seed and empty aquifer predate the modern spring initialization.
 for(const c of cp.field){c.moisture=.35+.13*random01(41700+c.i*23+c.j);c.soilV=WORLD.fieldArea*.15*c.moisture;c.groundV=0;c.groundIceV=0;c.groundN=0;c.waterTable=c.height-(SOIL_PROFILE.rootDepthM+SOIL_PROFILE.aquiferDepthM)/WORLD.lengthMeters;}
 cp.hydrology.groundwater.budget.initial=0;
 const frozen=cp.field.find(c=>!c.pondCell&&c.soilV>rootWaterVolume()*1.1);assert(frozen);
 frozen.soilIceV=frozen.soilV*.95;frozen.soilTemp=-5;
 const oldHeat=cp.field.filter(c=>!c.pondCell).reduce((s,c)=>s+landEnthalpy(c),0);
 cp.thermal.initial+=oldHeat-reference;
 const oldSoil=sum(cp.field,"soilV"),oldSurface=sum(cp.field,"surfaceV"),oldIce=sum(cp.field,"iceV"),oldGround=sum(cp.field,"groundV");
 delete cp.hydrology.soilGeometry;delete cp.hydrology.initialWater;
 const restored=createIslandWorld({seed,checkpoint:cp}),v=restored.snapshot();
 assert(v.fieldCells.every(c=>c.soilV<=rootWaterVolume()+1e-10));
 near(v.ecology.waterError,0);near(v.ecology.carbon.error,0);near(v.ecology.nError,0);
 const fields=v.fieldCells;near(sum(fields,"soilV")+sum(fields,"surfaceV")+sum(fields,"iceV")+sum(fields,"groundV"),oldSoil+oldSurface+oldIce+oldGround);
 assert(sum(fields,"groundV")>oldGround&&sum(fields,"iceV")>oldIce);
 near(v.ecology.landHeat.energy,oldHeat,1e-6);near(v.ecology.landHeat.error,0,1e-5);
 const saved=restored.saveState(),b=createIslandWorld({seed,checkpoint:saved});assert.deepEqual(b.saveState(),saved);
 for(let i=0;i<30;i++){restored.advance(1/30);b.advance(1/30);}assert.deepEqual(restored.saveState(),b.saveState());assert(restored.snapshot().core.audit.ok);
 w.dispose();restored.dispose();b.dispose();
});
