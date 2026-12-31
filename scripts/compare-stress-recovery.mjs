import fs from "node:fs";
import {createIslandWorld} from "../js/island-world.js";
import {createIslandPhysics} from "../js/island-physics.js";
import {ACTIVE_LAYOUT} from "../js/island-layout.js";
import {MOSAIC_CONTROL} from "../js/island-mosaic.js";
import {WORLD,CADENCE,regionGeometry} from "../js/island-core.js";
import {precipitationDepthMm} from "../js/island-cloud-cycle.js";
import assert from "node:assert/strict";
const days=6,seed=Number(process.env.ISLAND_COMPARISON_SEED??2711),out=process.argv[2],clearOnly=process.argv.includes("--clear");if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error("Invalid comparison seed");if(!out||fs.existsSync(out))throw Error("Choose new comparison output");
const label=ACTIVE_LAYOUT.mosaic?(MOSAIC_CONTROL?"mosaic-control":"mosaic-diverse"):"expanded",w=createIslandWorld({seed,physics:await createIslandPhysics()}),area=regionGeometry(ACTIVE_LAYOUT.outline,ACTIVE_LAYOUT.cellCount).gridAreaM2;
const organs=xs=>Object.fromEntries(["leaf","root","stem","reserve","fruit"].map(k=>[k,xs.reduce((n,b)=>n+(b[k]||0),0)]));
const emit=o=>{fs.appendFileSync(out,JSON.stringify(o)+"\n");console.log(JSON.stringify(o));};
const initial=w.snapshot(),base=Object.values(initial.ecology.habitats.guilds).reduce((s,c)=>s+c,0)+initial.ecology.grassCarbon;
try{w.configure({season:"summer",weather:"clear",intensity:"strong",time:"auto"},{immediate:true});
 for(let d=0;d<=days;d++){
  const s=w.snapshot(),e=s.ecology,h=e.habitats,a=s.core.audit,plant=Object.values(h.guilds).reduce((n,c)=>n+c,0)+e.grassCarbon;
  assert(a.ok,JSON.stringify(a.currentFailed));assert.equal(s.physics.steps,2*s.stepCount);const fields=s.fieldCells.filter(c=>!c.pondCell),meanPAW=fields.reduce((n,c)=>n+c.plantAvailableWater,0)/fields.length;
  emit({label,clearOnly,seed,day:d,area,canopyEnergy:e.landHeat?.canopy??null,radiation:e.radiation,landHeat:{surface:e.landHeat.surfaceTemp,soil:e.landHeat.soilTemp,error:e.landHeat.error},airHeat:{error:e.airHeat.error,landPair:e.airHeat.landPairError},allometry:e.allometry??null,lowAllometry:e.lowAllometry??null,oxygen:{stock:e.chemistry.oxygen,input:e.chemistry.oxygenIn,output:e.chemistry.oxygenOut,respired:e.chemistry.respirationO2,nitrification:e.chemistry.nitrificationO2,nitrified:e.chemistry.nitrified,denitrified:e.chemistry.denitrified,sources:e.chemistry.respirationSources??null,rootInternalO2:e.chemistry.rootInternalO2??null,ammonium:e.chemistry.ammonium,nitrate:e.chemistry.nitrate,error:e.chemistry.oxygenError},treeN:e.treeN,nutrientN:e.nutrients?.humusN??null,plantFluxes:e.carbon.plantFluxes,airC:e.carbon.air,targetAirC:e.carbon.targetAir,photosynthesis:e.carbon.photosynthesis,plantRespiration:e.carbon.plantRespiration,plantTranspired:e.plantTranspired,trees:organs(s.treeBiomass),herbs:organs(s.worldItems.filter(o=>o.stage==="planted").map(o=>o.biomass)),juveniles:organs(s.worldItems.filter(o=>o.stage==="woody").map(o=>o.biomass)),grassC:e.grassCarbon,organicLitter:e.nutrients,actualPrecipMm:precipitationDepthMm(e.precipitation,s.fieldCells.length),water:e.waterTotal,carbon:e.carbon.total,N:e.nTotal,P:e.chemistry.total,plantC:plant,plantKgM2:plant*WORLD.massKg/area,relativePlantC:plant/base,richness:h.richness,effective:h.effective,refugeFraction:h.moistRefuges/Math.max(1,Object.values(h.types).reduce((n,m)=>n+m,0)),wetlandM2:e.wetland.inundatedAreaM2,meanPAW,meanRootOxygen:fields.reduce((n,c)=>n+c.rootOxygen,0)/fields.length,lowOxygen:fields.filter(c=>c.rootOxygen<.15).length,saturated:fields.filter(c=>c.soilSaturation>=.95).length,availableFauna:e.foodWeb.accessible,pond:e.pondLiquid,duckHealth:s.duckHealth,hydration:e.hydration,faunaC:e.foodWeb.detritivores+e.foodWeb.arthropods+(e.foodWeb.shore||0),seedMovedC:e.mosaic.seedMovedC,faunaMovedC:e.mosaic.faunaMovedC,auditSamples:a.samples,maxFraction:Math.max(...Object.keys(a.accounts).map(k=>a.peaks[k]/a.accounts[k].tolerance)),auditOK:a.ok});
  if(d===days)break;if(d===2&&!clearOnly)w.configure({weather:"rain",intensity:"strong",time:"auto"},{immediate:true});if(d===4)w.configure({weather:"clear",intensity:"strong",time:"auto"},{immediate:true});
  for(let i=0;i<CADENCE.masterHz*WORLD.activeSecondsPerDay;i++)w.advance(1/CADENCE.masterHz);
 }
}finally{w.dispose();}
