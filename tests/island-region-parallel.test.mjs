import test from "node:test";
import assert from "node:assert/strict";
import {Worker} from "node:worker_threads";
import {createPhysicalPool,runParallelPhysicalStages,evaluatePhysicalChunk} from "../js/island-region-parallel.js";
import {poreHydraulicState,poreMatricEnergy} from "../js/island-soil-hydraulics.js";
import {createRegionalHydrology} from "../js/island-regional-hydrology.js";
import {faceGraph} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {regionWeather,regionalSettings,regionalForcing,parallelRegionalForcing,REGION_DEFAULTS} from "../js/island-region-weather.js";
const factory=()=>new Worker(new URL("../js/island-region-parallel-task.js",import.meta.url),{execArgv:[]});
test("matric-energy-only path is bit-identical to the full hydraulic state",()=>{
 for(const area of [.25,1,4])for(const depth of [.6,.8])for(const porosity of [.21,.43,.76])for(const liquid of [0,1e-12,1,47.15,140,380])for(const ice of [0,1e-7,4,75,280]){
  const input={area,depth,porosity,liquid,ice};assert(Object.is(poreMatricEnergy(input),poreHydraulicState(input).matricEnergyJ),JSON.stringify(input));
 }
});
test("real Float64 workers preserve each coupled climate and hydraulic checkpoint bit for bit",async()=>{
 const width=48,height=48,n=width*height;
 function setup(){
  const graph=faceGraph(width,height),range=fn=>Float64Array.from({length:n},(_,i)=>fn(i)),
   t={count:n,seed:12138,width,height,graph,cellGrid:Int32Array.from({length:n},(_,i)=>i),x:range(i=>i%width),z:range(i=>Math.floor(i/width)),elevation:range(i=>12+(i%width)*.01+Math.sin(i/11)*.1),porosity:range(i=>.36+.08*(i%5)/4),hydraulicK:range(i=>1.2e-5+1e-6*(i%7)),cellSizeM:1,poolCover:Uint8Array.from({length:n},(_,i)=>i%13===0?1:0),habitat:new Uint8Array(n)};
  const columns=makeColumns({count:n,area:1,airDepth:50,initialTemp:8,humidity:.9,mechanics:true,terrainGeometry:{elevation:t.elevation,porosity:t.porosity,poolCover:t.poolCover},waterDepths:{surface:range(i=>i%8===0?.04:.004),root:range(i=>.07+(i%10)*.015),vadose:range(i=>.08+(i%7)*.02),aquifer:.15}});
  // Establish finite condensate/enthalpy for the full dense cloudy case using
  // the real ledger boundary rather than overwriting the conservation baseline.
  const h=createRegionalHydrology({columns,schema:COLUMN_SCHEMA,terrain:t});
  return {terrain:t,columns,hydrology:h};
 }
 const serial=setup(),parallel=setup(),pool=createPhysicalPool({workers:4,makeWorker:factory});
 try{
  const cfg=regionalSettings(REGION_DEFAULTS,{weather:"storm",intensity:"strong",time:"day"},0),weather=regionWeather(5,cfg),
   a=regionalForcing(serial,weather),b=await parallelRegionalForcing(parallel,weather,pool);
  assert.deepEqual(a,b);
  const prepare=w=>{w.columns.airMechanics.advectUniform(w.terrain.graph,{dt:10,...a});return {...a,regionalTemp:a.localAtmosphere.regionalTemp,regionalRH:a.localAtmosphere.regionalRH,windSpeed:a.localAtmosphere.windSpeed,cloudLift:a.localAtmosphere.liftW,cloudHeight:new Float64Array(n).fill(700),precipitationMaxRate:a.localAtmosphere.precipitationMaxRate};};
  const ac=prepare(serial),bc=prepare(parallel),geo={surfaceOnly:1,poolCover:serial.terrain.poolCover};
  serial.columns.advanceBatch(10,ac,geo);await runParallelPhysicalStages(parallel.columns.advanceBatchStages(10,bc,geo),pool);
  assert.deepEqual(serial.columns.ledger.save({typed:true}),parallel.columns.ledger.save({typed:true}));
  assert.deepEqual(serial.columns.precipitationLiquid,parallel.columns.precipitationLiquid);
  const ah=serial.hydrology.step(10,{surfaceSubsteps:5,open:false}),bh=await runParallelPhysicalStages(parallel.hydrology.stepStages(10,{surfaceSubsteps:5,open:false}),pool);
  assert.deepEqual(ah,bh);assert.deepEqual(serial.hydrology.save(),parallel.hydrology.save());
  assert.deepEqual(serial.columns.ledger.save({typed:true}),parallel.columns.ledger.save({typed:true}));
  const stats=pool.stats();assert.equal(stats.parallelWorkers,4);assert.equal(stats.parallelFallback,false);assert(stats.parallelDispatches>=5);
  for(const g of Object.values(parallel.columns.ledger.audit().conserved))assert(Math.abs(g.residual)<Math.max(1e-6,Math.abs(g.initial)*1e-12));
 }finally{pool.close();}
});
test("every supported worker count computes the exact dense cloud and soil buffers, not a fallback",async()=>{
 const n=2503,arr=fn=>Float64Array.from({length:n},(_,i)=>fn(i)),fields={rootWater:arr(i=>80+i%47),rootIce:arr(i=>i%23===0?7:0),vadoseWater:arr(i=>160+i%13),vadoseIce:arr(i=>i%19===0?10:0),porosity:arr(i=>.36+.01*(i%8)),hydraulicK:arr(i=>.00001+(i%5)*.000002),subsurfaceElevation:arr(i=>12+Math.sin(i/22)),soilEngineers:arr(i=>.001*(i%3)),dryAir:arr(i=>59),co2C:arr(i=>.013),co2O:arr(i=>.034),o2:arr(i=>13.88),vapor:arr(i=>.8+i%9*.025),airH:arr(i=>2.1e6+i%31*1200),cloud:arr(i=>.1+i%29*.025),cloudIce:arr(i=>i%8===0?.2:0),cloudH:arr(i=>i%8===0?-18000:600),cloudHeight:arr(i=>600+i%43),cloudLift:arr(i=>.1+(i%13)*.04),precipitationMaxRate:arr(i=>.003)};
 const tasks=[{kind:"hydro-root-vadose",count:n,fields:{rootWater:fields.rootWater,rootIce:fields.rootIce,vadoseWater:fields.vadoseWater,vadoseIce:fields.vadoseIce,porosity:fields.porosity,hydraulicK:fields.hydraulicK,subsurfaceElevation:fields.subsurfaceElevation,soilEngineers:fields.soilEngineers},params:{area:1,dt:10,aqYield:.25} },...["cloud-condense","cloud-evaporate","cloud-precipitate"].map(kind=>({kind,count:n,fields,params:{dt:10,area:1,airVolume:50,scalar:{}}}))];
 for(const workers of [4,8,16]){
  const pool=createPhysicalPool({workers,makeWorker:factory});
  try{for(const t of tasks)assert.deepEqual(await pool.run(t),evaluatePhysicalChunk(t.kind,t.fields,t.params),t.kind);
   const stats=pool.stats();assert.equal(stats.parallelWorkers,workers);assert.equal(stats.parallelDispatches,4);assert.equal(stats.parallelFallback,false);
  }finally{pool.close();}
 }
});

