import {validFauna} from "../js/island-food-web.js";
import {validForestCell} from "../js/island-forest.js";
import {validSeedBank,validHerbViability} from "../js/island-habitat.js";
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createIslandWorld,free} from '../js/island-world.js';
import {createIslandPhysics} from '../js/island-physics.js';
import {ACCOUNT_NAMES,CADENCE,WORLD,rootWaterVolume,aquiferWaterVolume} from '../js/island-core.js';
import {precipitationDepthMm} from '../js/island-cloud-cycle.js';

const args=process.argv.slice(2);
function option(name,def){const i=args.indexOf('--'+name);return i<0?def:args[i+1];}
const requested=Number(option('days','7')),seed=Number(option('seed','29571'));
const mode=option('mode','natural'),onlySeason=option('season',null);
if(onlySeason!==null&&(mode!=='windows'||!['spring','summer','autumn','winter'].includes(onlySeason)))throw Error('A single season is valid only in windows mode');
const out=path.resolve(option('output','island-validation.ndjson'));
const ck=out+'.checkpoint.json';
const stride=Number(option('checkpoint-days','7'));
const stepsPerDay=CADENCE.masterHz*WORLD.activeSecondsPerDay;
if(!Number.isSafeInteger(requested)||requested<1||!Number.isSafeInteger(stride)||stride<1||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||!['natural','windows'].includes(mode))throw new Error('Invalid validation arguments');
const resume=args.includes('--resume');
if(resume&&mode!=='natural')throw Error('Resume is only supported for a continuous run');
if(!resume&&fs.existsSync(out))throw new Error('Output already exists; choose another path or --resume');
const massFields=['vadoseV','vadoseIceV','vadoseN','vadoseDIC','vadoseDOC','vadoseDON','vadoseCH4','vadoseAlk','vadoseCa','vadoseP','wetDays','dryDays','soilV','soilIceV','groundIceV','surfaceV','snowV','iceV','nMass','groundV','groundN','airWater','cloudWater','soilCarbon','soilDOC','soilDIC','surfaceDOC','surfaceDIC','surfacePOC','groundDOC','groundDIC','groundDON','groundCH4','soilDON','soilCH4','surfaceDON','surfacePON','surfaceCH4','microbeC','microbeN','mossC','mossN','grassShoot','grassRoot','grassN','grassSeedC','grassSeedN','humusC','humusN','freshLeafC','freshLeafN','agedLeafC','agedLeafN','soilP','surfaceP','groundP','surfacePOP','pSorbed','pOrganic','pBiota','pMineral','soilO2','ammoniumN','sediment','erodible'];
const boundedFields=['hydroperiod','moisture','water','snow','ice','compaction','rootOxygen','airHumidity','cloudIce','redox'];
const log=event=>{fs.appendFileSync(out,JSON.stringify(event)+'\n');console.log(JSON.stringify(event));};
function atomic(filename,obj){const temp=filename+'.tmp';fs.writeFileSync(temp,JSON.stringify(obj));fs.renameSync(temp,filename);}
function validate(v){
 const e=v.ecology,a=v.core.audit;
 for(const k of ACCOUNT_NAMES){const val=a.accounts[k];assert(Number.isFinite(val.residual),k+' residual is nonfinite');assert(Number.isFinite(a.peaks[k]),k+' peak is nonfinite');}
 assert(e.refuge.water>=0&&e.refuge.foodC>=0&&e.refuge.foodN>=0&&Math.abs(e.refuge.waterError)<1e-8&&Math.abs(e.refuge.foodCError)<1e-8&&Math.abs(e.refuge.foodNError)<1e-8&&Math.abs(e.refuge.roofError)<1e-8,'Refuge stock ledger failed');
 assert(Number.isFinite(e.moistEnergy.itemVaporUptake)&&e.moistEnergy.itemVaporUptake>=0,'Invalid item vapor uptake ledger');
 assert(a.ok,'Conservation audit failed: '+a.currentFailed.join(',')+' historical violations='+a.violations+' last='+a.lastFailed.join(','));
 assert.equal(a.samples,Math.floor(v.stepCount/CADENCE.masterHz));
 assert.equal(v.physics.steps,2*v.stepCount);
 assert(free(v.duckPos),'Duck left the accessible domain');
 assert(v.duckHealth>=0&&v.duckHealth<=1&&(v.duckLifecycle?.phase==="alive"?v.duckCoreTemp>20&&v.duckCoreTemp<55:v.duckCoreTemp>=-60&&v.duckCoreTemp<=80));
 assert(v.residents.every(r=>Number.isFinite(r.distance)&&r.distance>=0),'Invalid resident state');
 const ids=v.worldItems.map(o=>o.id);if(v.held)ids.push(v.held.id);if(v.carried&&v.carried.id!==v.held?.id)ids.push(v.carried.id);
 assert.equal(new Set(ids).size,ids.length,'Duplicate object identity');
 for(const c of v.fieldCells){assert(validSeedBank(c),"Invalid herb seed bank");assert(validForestCell(c),"Invalid forest cell stock");assert(validFauna(c),"Invalid animal food-web stock");
  for(const [k,n] of Object.entries(c))if(typeof n==='number')assert(Number.isFinite(n),'Nonfinite field '+k+' at '+c.i+','+c.j);
  for(const k of massFields)assert(Number.isFinite(c[k])&&c[k]>=-1e-9,'Negative or nonfinite stock '+k+'='+c[k]+' at '+c.i+','+c.j);
  for(const k of boundedFields)assert(c[k]>=-1e-9&&c[k]<=1+1e-9,'Out of range '+k+'='+c[k]);
  assert(c.soilPH>=3&&c.soilPH<=10);
  assert(c.soilV>=0&&c.groundV>=0&&c.soilIceV>=0&&c.groundIceV>=0,"Negative pore stock at "+c.i+","+c.j);
  assert(c.soilV<=rootWaterVolume()+1e-10,"Root pore capacity exceeded");assert(c.groundV+c.vadoseV<=aquiferWaterVolume()+1e-9,"Below-root shared pore capacity exceeded");
  assert(c.vadoseIceV<=c.vadoseV+1e-12&&c.soilIceV<=c.soilV+1e-12&&c.groundIceV<=c.groundV+1e-12,"Pore ice exceeds total water");
  // Broad hard physical sanity envelope, not a temperature clamp or
  // calibration target: reject impossible natural land temperatures.
  if(!c.pondCell)assert(c.surfaceTemp>=-70&&c.surfaceTemp<=90&&c.soilTemp>=-65&&c.soilTemp<=65,"Nonphysical land temperature at "+c.i+","+c.j+": "+c.surfaceTemp+" / "+c.soilTemp);
 }
 assert(e.pondVolume>=0&&e.pondLiquid>=0&&e.pondIce>=0&&e.waterQuality.oxygen>=0,'Invalid pond');
 assert(v.worldItems.filter(o=>o.stage==="planted").every(o=>validHerbViability(o.viability)),"Invalid active herb viability");
 assert(v.worldItems.every(o=>!o.physics||[o.physics.y,...o.physics.quaternion,...o.physics.velocity].every(Number.isFinite)));
 return v;
}
function record(v,label,day,elapsed){
 const e=v.ecology,a=v.core.audit;
 const total=k=>v.fieldCells.reduce((s,c)=>s+c[k],0);
 const mean=k=>total(k)/v.fieldCells.length;
 const ratios=Object.fromEntries(ACCOUNT_NAMES.map(k=>[k,a.peaks[k]/a.accounts[k].tolerance]));
 return {kind:'day',label,day,tick:v.stepCount,date:v.calendar.date,season:v.calendar.season,weather:v.weatherName,
  elapsedSeconds:Math.round(elapsed*100)/100,accountPeaks:a.peaks,maxAuditFraction:Math.max(...Object.values(ratios)),auditSamples:a.samples,
  groundwater:e.groundwater,wetland:e.wetland,succession:e.succession,forest:e.forest,foodWeb:e.foodWeb,habitats:e.habitats,households:e.households,pondBudget:e.pondBudget,pondEnergy:e.pondEnergy,pondSurfaceTemp:e.waterQuality.surfaceTemp,pondDeepTemp:e.waterQuality.deepTemp,moistEnergy:e.moistEnergy,plantTranspired:e.plantTranspired,duckWaterTurnover:e.duckWaterTurnover,duckLifecycle:v.duckLifecycle,treeLifecycle:v.treeLifecycle,water:e.waterTotal,waterIn:e.waterIn,waterOut:e.waterOut,pond:e.pondVolume,ice:e.iceCover,precipitation:e.precipitation,precipitationMm:precipitationDepthMm(e.precipitation,v.fieldCells.length),evaporation:e.evaporation,
  carbon:e.carbon.total,nitrogen:e.nTotal,phosphorus:e.chemistry.total,grassCarbon:e.grassCarbon,treeCarbon:e.treeCarbon,
  soilOxygen:e.chemistry.oxygen,soilTemp:e.landHeat.soilTemp,surfaceTemp:e.landHeat.surfaceTemp,soilMin:Math.min(...v.fieldCells.filter(c=>!c.pondCell).map(c=>c.soilTemp)),soilMax:Math.max(...v.fieldCells.filter(c=>!c.pondCell).map(c=>c.soilTemp)),surfaceMin:Math.min(...v.fieldCells.filter(c=>!c.pondCell).map(c=>c.surfaceTemp)),surfaceMax:Math.max(...v.fieldCells.filter(c=>!c.pondCell).map(c=>c.surfaceTemp)),airTemp:v.airTemperature,soilMoisture:mean('moisture'),soilIce:e.soilIce,groundIce:e.groundIce,advectiveHeat:e.landHeat.exchange.advection,pH:e.waterQuality.pH,pondOxygen:e.waterQuality.oxygen,
  plantCarbon:e.plantCarbon,humus:e.nutrients.humusC,soilCarbon:e.carbon.soil,carbonIn:e.carbon.input,carbonOut:e.carbon.output,soilRespiration:e.carbon.soilRespiration,nInput:e.nInput,nExport:e.nOutput,pExport:e.chemistry.exportP,ecosystemInputs:e.ecosystemInputs,refuge:e.refuge,
  herbs:v.worldItems.filter(o=>o.stage==="planted").map(o=>({id:o.id,species:o.species,ageDays:o.plantAge/WORLD.activeSecondsPerDay,phase:o.phase,growth:o.growth,quality:o.quality,stress:o.stress,biomass:o.biomass,viability:o.viability,origin:o.origin})),births:e.births,germinations:e.germinations,
  hydration:e.hydration,drinks:e.drinks,duckFuel:v.duckMetabolism.reserve,duckBody:v.duckMetabolism.body,duckGut:v.duckMetabolism.gut,duckIngested:v.duckMetabolism.ingested,duckMetabolism:v.duckMetabolism,plants:e.plants,residentHealth:e.residents.meanHealth,duckHealth:v.duckHealth,duckEnergy:v.duckEnergy,duckCoreTemp:v.duckCoreTemp,duckPos:v.duckPos,duckDecision:v.brain.decision,duckAction:v.actionText,grassShoot:total('grassShoot'),grassRoot:total('grassRoot'),grassSeedC:total('grassSeedC'),grassSeedN:total('grassSeedN'),items:v.worldItems.length,groundSnow:total('snowV'),leaf:v.treeBiomass.map(x=>x.leaf)};
}
async function run(label,season,checkpoint){
 const physics=await createIslandPhysics(),w=createIslandWorld({seed,physics,checkpoint});
 const started=performance.now();let lastDay=Math.floor(w.snapshot().stepCount/stepsPerDay);
 try{
  if(season)w.configure({season},{immediate:true});
  validate(w.snapshot());
  for(let day=lastDay+1;day<=requested;day++){
   const startTick=w.snapshot().stepCount,target=day*stepsPerDay;
   const envelope={samples:0,surfaceMin:Infinity,surfaceMax:-Infinity,rootMin:Infinity,rootMax:-Infinity};
   for(let tick=startTick;tick<target;tick++){
    assert.equal(w.advance(1/CADENCE.masterHz),1);
    if((tick+1)%CADENCE.masterHz===0){
     const cells=w.snapshot().fieldCells;
     for(const c of cells){if(c.pondCell)continue;
      assert(c.surfaceTemp>=-70&&c.surfaceTemp<=90&&c.soilTemp>=-65&&c.soilTemp<=65,"Nonphysical land temperature at tick "+(tick+1)+" cell "+c.i+","+c.j+": "+c.surfaceTemp+" / "+c.soilTemp);
      envelope.surfaceMin=Math.min(envelope.surfaceMin,c.surfaceTemp);envelope.surfaceMax=Math.max(envelope.surfaceMax,c.surfaceTemp);envelope.rootMin=Math.min(envelope.rootMin,c.soilTemp);envelope.rootMax=Math.max(envelope.rootMax,c.soilTemp);
     }
     envelope.samples++;
    }
   }
   const v=validate(w.snapshot());
   log({...record(v,label,day,(performance.now()-started)/1000),thermalEnvelope:envelope});
   if(mode==='natural'&&(day%stride===0||day===requested))atomic(ck,w.saveState());
   lastDay=day;
  }
  log({kind:'complete',label,days:requested,date:w.snapshot().calendar.date,elapsedSeconds:(performance.now()-started)/1000});
 }catch(err){
  const v=w.snapshot();
  atomic(out+'.failure.json',w.saveState());
  log({kind:'failure',label,day:lastDay+1,tick:v.stepCount,date:v.calendar.date,error:String(err.stack||err),currentFailed:v.core.audit.currentFailed,previousFailed:v.core.audit.lastFailed,peaks:v.core.audit.peaks});
  throw err;
 }finally{w.dispose();}
}
log({kind:'start',mode,seed,days:requested,resume,accounts:ACCOUNT_NAMES,stepsPerDay,physics:'Rapier',startedAt:new Date().toISOString()});
if(mode==='natural')await run('natural',null,resume?JSON.parse(fs.readFileSync(ck,'utf8')):null);
else for(const season of onlySeason?[onlySeason]:['spring','summer','autumn','winter'])await run(season,season,null);
