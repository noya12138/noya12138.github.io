// Full-resolution regional simulation entry point (renderer-independent).
// SI physical time is explicit; a worker may advance fewer physical seconds
// than requested if computing budget cannot keep up, never skip physics.
import {createRegionalTerrain} from "./island-region-terrain.js?v=0.0.1.0";
import {makeColumns,COLUMN_SCHEMA} from "./island-column.js?v=0.0.1.0";
import {createRegionalHydrology} from "./island-regional-hydrology.js?v=0.0.1.0";
import {beamProperties} from "./island-mechanics.js?v=0.0.1.0";
import {buildingGeometry,createRegionalBuildings} from "./island-regional-buildings.js?v=0.0.1.0";
import {initialRegionalAgents,createRegionalAgents} from './island-regional-agents.js?v=0.0.1.0';
import {initialFoodWeb,createRegionalFoodWeb} from './island-regional-foodweb.js?v=0.0.1.0';
import {createRegionalItems} from './island-regional-items.js?v=0.0.1.0';
import {createRegionalDiversity} from "./island-regional-diversity.js?v=0.0.1.0";
import {initialTreeEcology,createTreeEcology,TREE_TYPES} from "./island-region-trees.js?v=0.0.1.0";
import {ISLAND_VERSION} from "./island-version.js?v=0.0.1.0";
export const REGION_VERSION=ISLAND_VERSION;
export function createRegionalWorld({seed=12138,terrain=null,checkpoint=null,initialTemp=15,enableBeams=true,enableDiversity=true}={}){
 const geom=terrain??createRegionalTerrain(seed),n=geom.count,waterDepths={...geom.waterDepths,surface:geom.waterDepths.surface.map((v,i)=>v+geom.waterDepths.pool[i]),pool:new Float64Array(n)};
 const biology={...geom.biology,plantC:new Float64Array(geom.biology.plantC)},treeSpecs=[],treeInitial=initialTreeEcology(geom,initialTemp);
 for(const p of geom.trees){const t=TREE_TYPES[p.kind]??TREE_TYPES.broadleaf,mass=p.woodMass??1;treeSpecs.push({cell:p.cell,properties:beamProperties({length:p.height,radius:p.radius,youngModulus:t.E,density:t.density,crownMass:mass*.12,dragArea:Math.max(1,p.height*.45*t.drag),dampingRatio:.16})});}
 const built=buildingGeometry(geom,initialTemp),agentInitial=initialRegionalAgents(geom,initialTemp);
 const columns=makeColumns({count:n,area:1,airDepth:50,initialTemp,humidity:.65,waterDepths,biology,mechanics:true,terrainGeometry:{elevation:geom.elevation,cloudHeight:800,roofHeight:built.roofHeight},foodWeb:true,builtInitial:{...built.initial,...agentInitial.initial,...treeInitial.initial,...initialFoodWeb(n,waterDepths.surface,initialTemp)}}),hydrology=createRegionalHydrology({columns,schema:COLUMN_SCHEMA,terrain:geom,foodWeb:true}),buildings=createRegionalBuildings({columns,schema:COLUMN_SCHEMA,geometry:built});columns.buildingTemperature=buildings.temperature;const agents=createRegionalAgents({terrain:geom,columns,schema:COLUMN_SCHEMA,initial:agentInitial}),foodWeb=createRegionalFoodWeb({columns,schema:COLUMN_SCHEMA,terrain:geom}),items=createRegionalItems({terrain:geom,columns,schema:COLUMN_SCHEMA,agents});
 const diversity=createRegionalDiversity({columns,schema:COLUMN_SCHEMA,terrain:geom,enabled:enableDiversity});columns.diversity=diversity;const treeEcology=createTreeEcology({terrain:geom,columns,schema:COLUMN_SCHEMA,geometry:treeInitial});
 if(enableBeams)columns.airMechanics.registerBeams(treeSpecs);
 let time=0,intervals=0,last=null;
 function advance(dt=60,forcing={},{surfaceSubsteps=Math.max(1,Math.ceil(dt/2)),mechanical=true,meanFlow=true}={}){
   if(!Number.isFinite(dt)||dt<=0||dt>300)throw Error("Regional physical interval must be 0..300 seconds");
   const windX=forcing.windX??2,windZ=forcing.windZ??.6,windSpeed=Math.hypot(windX,windZ);
   // Ordered flux phases: open mean advection, local atmosphere/land/biology,
   // water transport, then resolved elastic mechanics at physical substeps.
   const begin=performance.now(),frames=[],frame=(at)=>{const beam=columns.airMechanics.beamState();return {time:at,agents:agents.views(),items:items.views({motion:true}),bendX:Float32Array.from(beam.x),bendZ:Float32Array.from(beam.z)};};frames.push(frame(time));if(meanFlow)columns.airMechanics.advectUniform(geom.graph,{dt,windX,windZ,regionalTemp:forcing.regionalTemp??15,regionalRH:forcing.regionalRH??.65,regionalCO2ppm:forcing.regionalCO2ppm??420,regionalCloudKg:forcing.regionalCloudKg??0,regionalCloudIceFraction:forcing.regionalCloudIceFraction??0});
   const advectionMs=performance.now()-begin,startClimate=performance.now();columns.advanceBatch(dt,{...forcing,windX,windZ,windSpeed},{surfaceOnly:1,poolCover:geom.poolCover,conductivity:geom.conductivity,roofCover:built.cover,diversity,trees:treeEcology});const treeLife=treeEcology.step(dt,forcing),building=buildings.advance(dt),food=foodWeb.step(dt);
   const climateMs=performance.now()-startClimate,startHydro=performance.now(),flow=hydrology.step(dt,{surfaceSubsteps}),hydrologyMs=performance.now()-startHydro;
   // Coupled fast agents/contact/elastic stages use real <=10 s intervals.
   // This records actual accepted states for continuous presentation, while
   // retaining the full-grid atmosphere and hydrology physical interval.
   const substeps=Math.ceil(dt/10),sub=dt/substeps;let mechanics=null,mechanicsMs=0,agentsMs=0,agentViews,itemViews;
   for(let j=0;j<substeps;j++){
    let stamp=performance.now();if(enableBeams&&mechanical){const m=columns.airMechanics.stepBeams(sub);mechanics=mechanics?{maxStress:Math.max(mechanics.maxStress,m.maxStress),maxDeflection:Math.max(mechanics.maxDeflection,m.maxDeflection),invalidSmallDeflectionSteps:mechanics.invalidSmallDeflectionSteps+m.invalidSmallDeflectionSteps,maxWorkResidual:Math.max(mechanics.maxWorkResidual,m.maxWorkResidual)}:m;}mechanicsMs+=performance.now()-stamp;
    stamp=performance.now();const subForcing=forcing.calendar?{...forcing,calendar:{...forcing.calendar,phase:(forcing.calendar.phase+(j+.5-substeps/2)*sub/86400+1)%1}}:forcing;
    agentViews=agents.step(sub,subForcing);itemViews=items.step(sub);agentsMs+=performance.now()-stamp;frames.push(frame(j===substeps-1?time+dt:time+(j+1)*sub));
   }
   const startDiversity=performance.now();diversity.step(dt,agentViews);agents.settleSupport();agentViews=agents.views();frames[frames.length-1]=frame(time+dt);agentsMs+=performance.now()-startDiversity;
   time+=dt;intervals++;last={flow,mechanics,building,food,treeLife,agentViews,itemViews,motionFrames:frames,intervalSeconds:dt,performance:{advectionMs,climateMs,hydrologyMs,mechanicsMs,agentsMs,totalMs:performance.now()-begin}};return last;
 }
 function audit(){
   const a=columns.ledger.audit(),physical={gravityError:columns.gravity.maxError(),kineticError:columns.airMechanics.maxKineticError(),agents:agents.audit(),items:items.audit(),diversity:diversity.audit(),trees:treeEcology.audit()};return {time,intervals,...a,physical};
 }
 function save({typed=false}={}){return {version:REGION_VERSION,seed,terrainSignature:geom.terrainSignature,count:n,time,intervals,enableBeams,ledger:columns.ledger.save({typed}),beams:columns.airMechanics.beamState(),agents:agents.save(),items:items.save(),diversity:diversity.save()};}
 function restore(s){if(!s||s.version!==REGION_VERSION||s.seed!==seed||s.terrainSignature!==geom.terrainSignature||s.count!==n||s.enableBeams!==enableBeams||!Number.isFinite(s.time)||s.time<0||!Number.isSafeInteger(s.intervals)||s.intervals<0)throw Error("Regional checkpoint mismatch");columns.ledger.restore(s.ledger);columns.airMechanics.restoreBeams(s.beams);agents.restore(s.agents);items.restore(s.items);diversity.restore(s.diversity);time=s.time;intervals=s.intervals;last=null;}
 if(checkpoint)restore(checkpoint);else diversity.seed();
 return {terrain:geom,columns,hydrology,buildings,agents,foodWeb,items,diversity,treeEcology,advance,audit,save,restore,get time(){return time;},get last(){return last;}};
}
