// Full-resolution regional simulation entry point (renderer-independent).
// SI physical time is explicit; a worker may advance fewer physical seconds
// than requested if computing budget cannot keep up, never skip physics.
import {createRegionalTerrain} from "./island-region-terrain.js?v=0.0.3.0";
import {makeColumns,COLUMN_SCHEMA} from "./island-column.js?v=0.0.3.0";
import {createRegionalHydrology} from "./island-regional-hydrology.js?v=0.0.3.0";
import {beamProperties} from "./island-mechanics.js?v=0.0.3.0";
import {buildingGeometry,createRegionalBuildings} from "./island-regional-buildings.js?v=0.0.3.0";
import {initialRegionalAgents,createRegionalAgents} from './island-regional-agents.js?v=0.0.3.0';
import {initialFoodWeb,createRegionalFoodWeb} from './island-regional-foodweb.js?v=0.0.3.0';
import {createRegionalItems} from './island-regional-items.js?v=0.0.3.0';
import {createRegionalDiversity} from "./island-regional-diversity.js?v=0.0.3.0";
import {initialTreeEcology,createTreeEcology,TREE_TYPES} from "./island-region-trees.js?v=0.0.3.0";
import {initialRegionalErosion,createRegionalErosion} from "./island-regional-erosion.js?v=0.0.3.0";
import {splitWaterDepths,initialLakeLayers,createRegionalLake} from "./island-regional-lake.js?v=0.0.3.0";
import {createCloudColumn} from "./island-region-weather.js?v=0.0.3.0";
import {runPhysicalStages,runParallelPhysicalStages} from "./island-region-parallel.js?v=0.0.3.0";
import {ISLAND_VERSION} from "./island-version.js?v=0.0.3.0";
export const REGION_VERSION=ISLAND_VERSION;
export function createRegionalWorld({seed=12138,terrain=null,checkpoint=null,initialTemp=15,enableBeams=true,enableDiversity=true}={}){
 const geom=terrain??createRegionalTerrain(seed),n=geom.count,waterDepths=splitWaterDepths(geom.waterDepths);
 const biology={...geom.biology,plantC:new Float64Array(geom.biology.plantC)},treeInitial=initialTreeEcology(geom,initialTemp),erosionInitial=initialRegionalErosion(geom,initialTemp),cloudColumns=createCloudColumn(n);
 const built=buildingGeometry(geom,initialTemp),agentInitial=initialRegionalAgents(geom,initialTemp,built);
 const columns=makeColumns({count:n,area:1,airDepth:50,initialTemp,humidity:.65,waterDepths,biology,mechanics:true,terrainGeometry:{elevation:geom.elevation,cloudHeight:cloudColumns.height,roofHeight:built.roofHeight,poolCover:geom.poolCover,porosity:geom.porosity},foodWeb:true,builtInitial:{...built.initial,...agentInitial.initial,...treeInitial.initial,...initialFoodWeb(n,waterDepths.surface,initialTemp),...initialLakeLayers(n,waterDepths,initialTemp),...erosionInitial.initial}});
 const erosion=createRegionalErosion({columns,schema:COLUMN_SCHEMA,terrain:geom,geometry:erosionInitial}),hydrology=createRegionalHydrology({columns,schema:COLUMN_SCHEMA,terrain:geom,foodWeb:true,erosion}),buildings=createRegionalBuildings({columns,schema:COLUMN_SCHEMA,geometry:built});
 columns.buildingTemperature=buildings.indoorTemperature;const agents=createRegionalAgents({terrain:geom,columns,schema:COLUMN_SCHEMA,initial:agentInitial}),foodWeb=createRegionalFoodWeb({columns,schema:COLUMN_SCHEMA,terrain:geom}),items=createRegionalItems({terrain:geom,columns,schema:COLUMN_SCHEMA,agents,buildings}),lake=createRegionalLake({columns,schema:COLUMN_SCHEMA,terrain:geom});columns.lake=lake;columns.buildings=buildings;
 const diversity=createRegionalDiversity({columns,schema:COLUMN_SCHEMA,terrain:geom,enabled:enableDiversity});columns.diversity=diversity;const treeEcology=createTreeEcology({terrain:geom,columns,schema:COLUMN_SCHEMA,geometry:treeInitial});columns.treeEcology=treeEcology;
 function beamSpecs(){return enableBeams?treeEcology.beamSpecs().filter(p=>p.alive&&p.radius>0&&p.height>0).map(p=>({cell:p.cell,properties:beamProperties({length:p.height,radius:p.radius,youngModulus:p.E,density:p.density,crownMass:p.crownMass,dragArea:p.dragArea,dampingRatio:.16})})):[];}
 if(enableBeams)columns.airMechanics.registerBeams(beamSpecs());
 function beamView(){const beam=columns.airMechanics.beamState(),cells=columns.airMechanics.beamCells(),index=new Map(cells.map((c,i)=>[c,i])),x=new Float32Array(geom.trees.length),z=new Float32Array(x.length);for(let i=0;i<x.length;i++){const j=index.get(geom.trees[i].cell);if(j!==undefined){x[i]=beam.x[j];z[i]=beam.z[j];}}return {x,z};}
 let time=0,intervals=0,last=null;
 function* advanceStages(dt=60,forcing={},{surfaceSubsteps=Math.max(1,Math.ceil(dt/2)),mechanical=true,meanFlow=true}={}){
   if(!Number.isFinite(dt)||dt<=0||dt>300)throw Error("Regional physical interval must be 0..300 seconds");
   const windX=forcing.windX??2,windZ=forcing.windZ??.6,windSpeed=Math.hypot(windX,windZ),local=forcing.localAtmosphere,localForcing=local?{...forcing,regionalTemp:local.regionalTemp,regionalRH:local.regionalRH,windX:local.windX,windZ:local.windZ,windSpeed:local.windSpeed,precipitationMaxRate:local.precipitationMaxRate,cloudLift:local.liftW,cloudHeight:cloudColumns.height,calendar:forcing.calendar}:{...forcing,windX,windZ,windSpeed};
   // Climate and the water boundary are solved first, then actual bed geometry,
   // structural supports, and all organism/contact/elastic substeps.
   const begin=performance.now(),frames=[],frame=(at)=>{const beam=beamView();return {time:at,agents:agents.views(),items:items.views({motion:true}),bendX:beam.x,bendZ:beam.z};};frames.push(frame(time));cloudColumns.step(columns,dt,local);
   if(meanFlow)columns.airMechanics.advectUniform(geom.graph,{dt,windX,windZ,regionalTemp:forcing.regionalTemp??15,regionalRH:forcing.regionalRH??.65,regionalCO2ppm:forcing.regionalCO2ppm??420,regionalCloudKg:forcing.regionalCloudKg??0,regionalCloudIceFraction:forcing.regionalCloudIceFraction??0,localAtmosphere:local});
   const advectionMs=performance.now()-begin,startClimate=performance.now();
   yield* columns.advanceBatchStages(dt,localForcing,{surfaceOnly:1,poolCover:geom.poolCover,conductivity:geom.conductivity,roofCover:built.cover,diversity,trees:treeEcology});
   const treeLife=treeEcology.step(dt,forcing),building=buildings.advance(dt,forcing,agents.views()),lakeFlux=lake.step(dt,localForcing),food=foodWeb.step(dt);columns.matric.reconcile();
   const climateMs=performance.now()-startClimate,startHydro=performance.now();erosion.beginInterval(dt);const flow=yield* hydrology.stepStages(dt,{surfaceSubsteps}),erosionState=erosion.finishInterval(dt);lake.rebalance();const hydrologyMs=performance.now()-startHydro;
   if(erosionState.changedCells.length){buildings.syncGeometry();treeEcology.reconcileGeometry();diversity.reconcileGeometry();agents.reconcilePantrySupport();items.refreshTerrain();}
   agents.settleSupport();if(enableBeams)columns.airMechanics.reconfigureBeams(beamSpecs());
   // True fast agent/contact stages at <= 2 s. All visual samples are actual
   // accepted states. The full-field global interval is still counted once.
   const substeps=Math.ceil(dt/2),sub=dt/substeps;let mechanics=null,mechanicsMs=0,agentsMs=0,agentViews,itemViews;
   for(let j=0;j<substeps;j++){
    let stamp=performance.now();if(enableBeams&&mechanical){const m=columns.airMechanics.stepBeams(sub);mechanics=mechanics?{maxStress:Math.max(mechanics.maxStress,m.maxStress),maxDeflection:Math.max(mechanics.maxDeflection,m.maxDeflection),invalidSmallDeflectionSteps:mechanics.invalidSmallDeflectionSteps+m.invalidSmallDeflectionSteps,maxWorkResidual:Math.max(mechanics.maxWorkResidual,m.maxWorkResidual)}:m;let fallen=false;for(const x of m.rootStress)fallen=treeEcology.mechanicalDamage(x.cell,x.stressPa,sub)||fallen;if(fallen)columns.airMechanics.reconfigureBeams(beamSpecs());}mechanicsMs+=performance.now()-stamp;
    stamp=performance.now();const subForcing={...forcing,precipitationInterval:dt,...(forcing.calendar?{calendar:{...forcing.calendar,phase:(forcing.calendar.phase+(j+.5-substeps/2)*sub/86400+1)%1}}:{})};
    agentViews=agents.step(sub,subForcing);buildings.repair(sub,subForcing,agents);itemViews=items.step(sub);agentsMs+=performance.now()-stamp;frames.push(frame(j===substeps-1?time+dt:time+(j+1)*sub));
   }
   const startDiversity=performance.now();diversity.step(dt,agentViews,forcing);lake.rebalance();erosion.settleSupport();buildings.settleSupport();agents.settleSupport();columns.matric.reconcile();agentViews=agents.views();frames[frames.length-1]=frame(time+dt);agentsMs+=performance.now()-startDiversity;
   time+=dt;intervals++;last={flow,erosion:erosionState,lake:lakeFlux,atmosphere:local,mechanics,building,food,treeLife,agentViews,itemViews,motionFrames:frames,intervalSeconds:dt,performance:{advectionMs,climateMs,hydrologyMs,mechanicsMs,agentsMs,totalMs:performance.now()-begin}};return last;
 }
 function advance(dt,forcing,options){return runPhysicalStages(advanceStages(dt,forcing,options));}
 async function advanceParallel(dt,forcing,options,pool){if(!pool)return advance(dt,forcing,options);const result=await runParallelPhysicalStages(advanceStages(dt,forcing,options),pool);Object.assign(result.performance,pool.stats());return result;}
 function audit(){
   const a=columns.ledger.audit(),physical={gravityError:columns.gravity.maxError(),kineticError:columns.airMechanics.maxKineticError(),agents:agents.audit(),items:items.audit(),diversity:diversity.audit(),trees:treeEcology.audit(),erosion:erosion.audit(),lake:lake.audit(),buildings:buildings.audit(),beams:columns.airMechanics.auditBeams(),matric:columns.matric.audit(),plantAllocation:columns.bio.audit()};return {time,intervals,...a,physical};
 }
 function save({typed=false}={}){return {version:REGION_VERSION,seed,terrainSignature:geom.terrainSignature,count:n,time,intervals,enableBeams,ledger:columns.ledger.save({typed}),beams:columns.airMechanics.beamState(),agents:agents.save(),items:items.save(),diversity:diversity.save(),trees:treeEcology.save(),buildings:buildings.save(),erosionRevision:erosion.geometryRevision,cloudGeometry:cloudColumns.save(),hydrology:hydrology.save({typed:false}),erosionShear:Array.from(geom.surfaceShearPa)};}
 function restore(s){if(!s||s.version!==REGION_VERSION||s.seed!==seed||s.terrainSignature!==geom.terrainSignature||s.count!==n||s.enableBeams!==enableBeams||!Number.isFinite(s.time)||s.time<0||!Number.isSafeInteger(s.intervals)||s.intervals<0)throw Error("Regional checkpoint mismatch");erosion.restoreGeometry(s.ledger.fields,s.erosionRevision);cloudColumns.restore(s.cloudGeometry);columns.ledger.restore(s.ledger);hydrology.restore(s.hydrology);erosion.restoreHydraulicShear(s.erosionShear);treeEcology.restore(s.trees);buildings.restore(s.buildings);columns.airMechanics.reconfigureBeams(beamSpecs(),{restore:true});columns.airMechanics.restoreBeams(s.beams);agents.restore(s.agents);items.refreshTerrain();items.restore(s.items);diversity.restore(s.diversity);time=s.time;intervals=s.intervals;last=null;}
 if(checkpoint)restore(checkpoint);else diversity.seed();
 return {terrain:geom,columns,cloudColumns,hydrology,erosion,buildings,agents,foodWeb,lake,items,diversity,treeEcology,beamView,advance,advanceParallel,audit,save,restore,get time(){return time;},get last(){return last;}};
}
