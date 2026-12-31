// Full-resolution regional simulation entry point (renderer-independent).
// The old compact/expanded/mosaic world modules and v19 saves are unchanged.
// SI physical time is explicit; a worker may advance fewer physical seconds
// than requested if computing budget cannot keep up, never skip physics.
import {createRegionalTerrain} from "./island-region-terrain.js?v=control-1";
import {makeColumns,COLUMN_SCHEMA} from "./island-column.js?v=diversity-1";
import {createRegionalHydrology} from "./island-regional-hydrology.js?v=diversity-1";
import {beamProperties} from "./island-mechanics.js?v=control-1";
import {buildingGeometry,createRegionalBuildings} from "./island-regional-buildings.js?v=control-1";
import {initialRegionalAgents,createRegionalAgents} from './island-regional-agents.js?v=diversity-1';
import {initialFoodWeb,createRegionalFoodWeb} from './island-regional-foodweb.js?v=control-1';
import {createRegionalItems} from './island-regional-items.js?v=control-1';
import {createRegionalDiversity,migrateDiversityLedger} from "./island-regional-diversity.js?v=diversity-1";
export const REGION_VERSION=2;
export function createRegionalWorld({seed=12138,terrain=null,checkpoint=null,initialTemp=15,enableBeams=true,enableDiversity=true}={}){
 const geom=terrain??createRegionalTerrain(seed),n=geom.count,waterDepths={...geom.waterDepths,surface:geom.waterDepths.surface.map((v,i)=>v+geom.waterDepths.pool[i]),pool:new Float64Array(n)};
 // The new world initializes physical woody biomass once. It is distributed
 // over the associated crown neighbourhood, not an extra unaccounted visual
 // tree. Beam inertia uses the same dimensional representative tree.
 const biology={...geom.biology,plantC:new Float64Array(geom.biology.plantC)},treeSpecs=[];
 for(const p of geom.trees){const mass=.5*550*Math.PI*p.radius*p.radius*p.height,carbon=mass*.50,grid=geom.cellGrid[p.cell],row=Math.floor(grid/geom.width),col=grid%geom.width,cells=[];
  for(let z=-2;z<=2;z++)for(let x=-2;x<=2;x++){if(x*x+z*z>6)continue;const c=geom.graph.ids[(row+z)*geom.width+col+x];if(c>=0&&!geom.poolCover[c])cells.push(c);}
  for(const c of cells)biology.plantC[c]+=carbon/cells.length;
  treeSpecs.push({cell:p.cell,properties:beamProperties({length:p.height,radius:p.radius,youngModulus:8e9,density:550,crownMass:mass*.12,dragArea:Math.max(1,p.height*.45),dampingRatio:.16})});
 }
 for(const p of geom.trees)p.plantBaseline=biology.plantC[p.cell];
 const built=buildingGeometry(geom,initialTemp),agentInitial=initialRegionalAgents(geom,initialTemp);
 const columns=makeColumns({count:n,area:1,airDepth:50,initialTemp,humidity:.65,waterDepths,biology,mechanics:true,terrainGeometry:{elevation:geom.elevation,cloudHeight:800,roofHeight:built.roofHeight},foodWeb:true,builtInitial:{...built.initial,...agentInitial.initial,...initialFoodWeb(n,waterDepths.surface,initialTemp)}}),hydrology=createRegionalHydrology({columns,schema:COLUMN_SCHEMA,terrain:geom,foodWeb:true}),buildings=createRegionalBuildings({columns,schema:COLUMN_SCHEMA,geometry:built});columns.buildingTemperature=buildings.temperature;const agents=createRegionalAgents({terrain:geom,columns,schema:COLUMN_SCHEMA,initial:agentInitial}),foodWeb=createRegionalFoodWeb({columns,schema:COLUMN_SCHEMA,terrain:geom}),items=createRegionalItems({terrain:geom,columns,schema:COLUMN_SCHEMA,agents});
 const diversity=createRegionalDiversity({columns,schema:COLUMN_SCHEMA,terrain:geom,enabled:enableDiversity});columns.diversity=diversity;
 if(enableBeams)columns.airMechanics.registerBeams(treeSpecs);
 let time=0,intervals=0,last=null;
 function advance(dt=60,forcing={},{surfaceSubsteps=Math.max(1,Math.ceil(dt/2)),mechanical=true,meanFlow=true}={}){
   if(!Number.isFinite(dt)||dt<=0||dt>300)throw Error("Regional physical interval must be 0..300 seconds");
   const windX=forcing.windX??2,windZ=forcing.windZ??.6,windSpeed=Math.hypot(windX,windZ);
   // Ordered flux phases: open mean advection, local atmosphere/land/biology,
   // water transport, then resolved elastic mechanics at physical substeps.
   const begin=performance.now();if(meanFlow)columns.airMechanics.advectUniform(geom.graph,{dt,windX,windZ,regionalTemp:forcing.regionalTemp??15,regionalRH:forcing.regionalRH??.65,regionalCO2ppm:forcing.regionalCO2ppm??420,regionalCloudKg:forcing.regionalCloudKg??0,regionalCloudIceFraction:forcing.regionalCloudIceFraction??0});
   const advectionMs=performance.now()-begin,startClimate=performance.now();columns.advanceBatch(dt,{...forcing,windX,windZ,windSpeed},{surfaceOnly:1,poolCover:geom.poolCover,conductivity:geom.conductivity,roofCover:built.cover,diversity});const building=buildings.advance(dt),food=foodWeb.step(dt);
   const climateMs=performance.now()-startClimate,startHydro=performance.now(),flow=hydrology.step(dt,{surfaceSubsteps}),hydrologyMs=performance.now()-startHydro,startMechanics=performance.now(),mechanics=enableBeams&&mechanical?columns.airMechanics.stepBeams(dt):null,mechanicsMs=performance.now()-startMechanics,startAgents=performance.now(),agentViews=agents.step(dt,forcing),itemViews=items.step(dt),diverse=diversity.step(dt,agentViews),agentsMs=performance.now()-startAgents;
   time+=dt;intervals++;last={flow,mechanics,building,food,agentViews,itemViews,performance:{advectionMs,climateMs,hydrologyMs,mechanicsMs,agentsMs,totalMs:performance.now()-begin}};return last;
 }
 function audit(){
   const a=columns.ledger.audit(),physical={gravityError:columns.gravity.maxError(),kineticError:columns.airMechanics.maxKineticError(),agents:agents.audit(),items:items.audit(),diversity:diversity.audit()};return {time,intervals,...a,physical};
 }
 function save({typed=false}={}){return {version:REGION_VERSION,seed,terrainSignature:geom.terrainSignature,count:n,time,intervals,enableBeams,ledger:columns.ledger.save({typed}),beams:columns.airMechanics.beamState(),agents:agents.save(),items:items.save(),diversity:diversity.save()};}
 function restore(s){if(!s||![1,REGION_VERSION].includes(s.version)||s.seed!==seed||s.terrainSignature!==geom.terrainSignature||s.count!==n||s.enableBeams!==enableBeams||!Number.isFinite(s.time)||s.time<0||!Number.isSafeInteger(s.intervals)||s.intervals<0)throw Error("Regional checkpoint mismatch");columns.ledger.restore(migrateDiversityLedger(s.ledger,COLUMN_SCHEMA,n));columns.airMechanics.restoreBeams(s.beams);agents.restore(s.agents);items.restore(s.items);if(s.diversity)diversity.restore(s.diversity);else diversity.seed();time=s.time;intervals=s.intervals;last=null;}
 if(checkpoint)restore(checkpoint);else diversity.seed();
 return {terrain:geom,columns,hydrology,buildings,agents,foodWeb,items,diversity,advance,audit,save,restore,get time(){return time;},get last(){return last;}};
}
