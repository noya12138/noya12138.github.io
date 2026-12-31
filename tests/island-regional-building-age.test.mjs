import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph,createFluxBatch,BOUNDARY} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {createRegionalBuildings,buildingGeometry} from "../js/island-regional-buildings.js";
import {initialRegionalAgents,createRegionalAgents} from "../js/island-regional-agents.js";
import {createRegionalItems} from "../js/island-regional-items.js";
const width=12,height=12,count=width*height,home=6*width+6,CP=4186,LF=333700;
function fixture({temp=15,wallWet=0,moistGround=false}={}){
 const terrain={count,width,height,graph:faceGraph(width,height),cellGrid:Int32Array.from({length:count},(_,i)=>i),x:Float64Array.from({length:count},(_,i)=>i%width+.5-width/2),z:Float64Array.from({length:count},(_,i)=>Math.floor(i/width)+.5-height/2),elevation:new Float64Array(count).fill(4),porosity:new Float64Array(count).fill(.45),habitat:new Uint8Array(count),slope:new Float64Array(count),poolCover:new Uint8Array(count),route:[],buildings:[{cell:home,width:6,depth:7,height:5.5}]};
 const b=buildingGeometry(terrain,temp),ai=initialRegionalAgents(terrain,temp),depth=new Float64Array(count).fill(.16);if(moistGround)for(let i=0;i<count;i++)if(i%width<6)depth[i]=.267;
 for(let i=0;i<count;i++){if(b.wallCapacity[i]>0&&wallWet){const m=b.wallCapacity[i]*wallWet;b.initial.wallWater[i]=m;b.initial.buildingH[i]+=m*CP*temp;b.initial.wallG[i]=m*9.81*(4+2.75);}}
 const columns=makeColumns({count,initialTemp:temp,humidity:.72,waterDepths:{root:depth},terrainGeometry:{elevation:terrain.elevation,roofHeight:b.roofHeight},builtInitial:{...ai.initial,...b.initial},mechanics:true}),model=createRegionalBuildings({columns,schema:COLUMN_SCHEMA,geometry:b}),agents=createRegionalAgents({terrain,columns,schema:COLUMN_SCHEMA,initial:ai}),items=createRegionalItems({terrain,columns,schema:COLUMN_SCHEMA,agents,buildings:model});
 return {terrain,b,c:columns,model,agents,items};
}
const verify=({c,model})=>{for(const [name,a] of Object.entries(c.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-5,Math.abs(a.initial)*1e-12),name+JSON.stringify(a));const a=model.audit();assert(a.gravityError<1e-6&&a.phaseError<1e-7&&a.maxSaturation<1.001,JSON.stringify(a));assert(c.gravity.maxError()<1e-6);};
function heat(w,target){const key=COLUMN_SCHEMA.findIndex(s=>s.name==="buildingH"),batch=createFluxBatch(COLUMN_SCHEMA.length);for(const i of w.model.cells){const m=w.c.ledger.fields.wallWater[i]+w.c.ledger.fields.wallIce[i],mass=w.c.ledger.fields.buildingMass[i],H=(mass*880+(target<0?2100:CP)*m)*target-(target<0?LF*m:0),d=H-w.c.ledger.fields.buildingH[i];batch.add(BOUNDARY,i,[key],[d],"controlled-environment-thermal-test");}w.c.ledger.stepBatch(batch);}
test("actual wet masonry freeze/thaw, capillary absorption, differential foundation consolidation, corrosion and mortar return conserve SI stocks",()=>{
 const w=fixture({wallWet:.68,moistGround:true}),v0=w.model.views()[0];w.model.advance(300,{windSpeed:3},w.agents.views());verify(w);assert(w.model.views()[0].wallSaturation>0);
 heat(w,-15);w.model.advance(60,{windSpeed:3},w.agents.views());verify(w);const frozen=w.model.views()[0];assert(frozen.wallIce>1&&frozen.wasFrozen);
 const before=frozen.crack;heat(w,16);w.model.advance(60,{windSpeed:5},w.agents.views());verify(w);const thaw=w.model.views()[0];assert.equal(thaw.cycles,1);assert(thaw.crack>before&&thaw.wallIce<1e-7);
 // Focused constitutive stress test: extended exposure in six-hour intervals
 // bypasses no stock limits and uses externally accounted thermal forcing.
 for(let j=0;j<40;j++){heat(w,19);w.model.advance(21600,{windSpeed:8},w.agents.views());}
 const v=w.model.views()[0];verify(w);assert(v.settlement>0&&Math.abs(v.tiltZ)>1e-7&&v.corrosion>0&&v.mortarLossKg>0&&v.debrisMass>0);assert(Math.abs(v.mortarLossKg-v.debrisMass)<1e-8);
 assert(v.wallSaturation>=0&&Number.isFinite(v.interiorTemp)&&v.ppm>0);
 console.log("freeze/thaw masonry", {before:v0.crack,after:v.crack,settlementM:v.settlement,tiltZ:v.tiltZ,cycles:v.cycles,corrosion:v.corrosion,spalledKg:v.debrisMass});
});
test("window/ventilation transfers actual gas and vapor, wall dew keeps total water+enthalpy, indoor and envelope temperatures distinguishable",()=>{
 const w=fixture(),i=home,k=Object.fromEntries(COLUMN_SCHEMA.map((s,j)=>[s.name,j])),f=w.c.ledger.fields,initial=w.model.views()[0],batch=createFluxBatch(COLUMN_SCHEMA.length),extraC=.35,extraVapor=4;
 // Inject measured chamber CO2 and humid air with their own boundary accounts.
 batch.add(BOUNDARY,i,[k.roomCO2C,k.roomCO2O,k.roomVapor,k.buildingInteriorH],[extraC,extraC*32/12,extraVapor,extraVapor*(2450000+1850*15)],"controlled-occupied-chamber-gas");w.c.ledger.stepBatch(batch);w.model.settleSupport();
 const gasBefore=f.roomCO2C[i],wallBefore=w.model.views().reduce((a,v)=>a+v.wallWater,0);heat(w,2);
 const r=w.model.advance(1200,{name:"clear",windSpeed:1},w.agents.views()),v=w.model.views()[0];verify(w);
 assert(v.windowOpen&&v.ach>1&&f.roomCO2C[i]<gasBefore);assert(r.condensateKg>0&&v.wallWater>wallBefore);assert(v.interiorTemp>v.wallTemp+2);assert(Number.isFinite(v.ppm)&&v.ppm>initial.ppm);
 console.log("indoor control volume", {ppm:v.ppm,humidity:v.humidity,vent:v.ach,dewKg:r.condensateKg,indoorC:v.interiorTemp,wallC:v.wallTemp});
});
test("real ballistic roof impact dissipates contact energy into fracture stock, shared roof slope and checkpoint replay preserve states",()=>{
 const w=fixture(),x=w.terrain.x[home],z=w.terrain.z[home],roof=w.model.roofAt(x,z);assert(Math.abs(roof.height-9.8)<1e-12);
 assert(w.items.drop(home,"stone",.9));assert(w.items.views()[0].y>roof.height+.3);w.items.step(2);const item=w.items.views()[0],b=w.model.views()[0];
 assert(item.rest&&item.onRoof&&Math.abs(item.y-item.radius-roof.height)<1e-7&&b.impactCount>0&&b.fractureJ>0&&b.crack>0&&b.impactEnergy>b.fractureJ);
 assert(w.items.audit().mechanicalError<1e-7);verify(w);
 const next=fixture();next.c.ledger.restore(w.c.ledger.save({typed:true}));next.model.restore(w.model.save());next.agents.restore(w.agents.save());next.items.restore(w.items.save());assert.deepEqual(next.model.views(),w.model.views());assert.deepEqual(next.items.views(),w.items.views());
 console.log("roof impact", {heatJ:b.impactEnergy,fractureJ:b.fractureJ,collisions:b.impactCount,roofY:roof.height});
});
test("dynamic terrain refresh changes support for an existing grounded object without adding mass or hiding potential work",()=>{
 const w=fixture(),cell=0;assert(w.items.drop(cell,"stone",.5));w.items.step(3);assert(w.items.views()[0].rest);const y=w.items.views()[0].y;
 // Mimic the terrain module's committed sediment deformation.
 w.terrain.elevation[0]+=.04;w.terrain.geometryRevision=1;w.c.gravity.reconcile({heat:"surfaceH"});w.model.settleSupport();w.items.step(2);
 const moved=w.items.views()[0];assert(moved.y>y);assert(w.items.audit().mechanicalError<1e-7);verify(w);
});
test("resident pays finite chemical energy and consumes stored repair mortar; no magic crack reset or material replenishment",()=>{
 const w=fixture({wallWet:.65}),f=w.c.ledger.fields;heat(w,-15);w.model.advance(60,{windSpeed:1},w.agents.views());heat(w,20);w.model.advance(60,{windSpeed:1},w.agents.views());const before=w.model.views()[0],chemical=f.animalChemical[home],o2=f.roomO2[home],mass=w.model.cells.reduce((n,c)=>n+f.buildingMass[c],0);
 assert(before.crack>.012&&before.wallIce<1e-7&&before.wallSaturation<.8);
 const blocked=w.model.repair(600,{name:"rain",solar:{cosZenith:.5}},w.agents);assert.equal(blocked.kg,0);
 const r=w.model.repair(600,{name:"clear",solar:{cosZenith:.5}},w.agents),after=w.model.views()[0];
 assert(r.kg>0&&r.workJ>0&&after.crack<before.crack&&after.crack>=.008&&after.corrosion===before.corrosion&&after.settlement===before.settlement);
 assert(Math.abs(before.mortarReserveKg-after.mortarReserveKg-r.kg)<1e-8);assert(Math.abs(w.model.cells.reduce((n,c)=>n+f.buildingMass[c],0)-mass-r.kg)<1e-8);assert(Math.abs(chemical-f.animalChemical[home]-r.workJ)<1e-5&&f.roomO2[home]<o2);
 verify(w);const a=w.agents.audit();assert(a.gravityError<1e-7&&a.maxRecordError<1e-5);
 console.log("paid masonry repair", {materialKg:r.kg,workJ:r.workJ,crackBefore:before.crack,crackAfter:after.crack,reserveKg:after.mortarReserveKg});
});
test("measured solar roof absorption charges a bounded battery once; lights consume finite actual electricity and heat occupied rooms",()=>{
 const w=fixture(),f=w.c.ledger.fields,base=f.buildingElectric[home],dt=600,people=w.agents.views();
 w.c.advanceBatch(dt,{regionalTemp:15,regionalRH:.65,shortwave:500,longwave:0,windSpeed:1},{roofCover:w.b.cover});
 const panels=w.b.houses[0].panelOffsets,measured=panels.reduce((n,p)=>n+w.c.roofShortwave[p.cell]*.81,0);assert(measured>0);
 const day=w.model.advance(dt,{name:"clear",calendar:{phase:.5},solar:{cosZenith:.8}},people),v=w.model.views()[0],charged=f.buildingElectric[home];verify(w);
 assert(v.panelAreaM2===3.24&&v.batteryCapacityJ===7200000&&day.pvStoredJ>0&&day.pvStoredJ<=measured*.22*.94+1e-7);assert(Math.abs(charged-base-day.pvStoredJ)<1e-7);assert(panels.every(p=>w.c.roofShortwave[p.cell]===0));assert(v.lightingLevel===0);
 // Calling again without a new physical radiation step cannot charge again.
 const repeat=w.model.advance(dt,{name:"clear",calendar:{phase:.5},solar:{cosZenith:.8}},people);assert.equal(repeat.pvStoredJ,0);assert.equal(w.model.views()[0].lightingW,0);
 const night=w.model.advance(dt,{name:"clear",calendar:{phase:.82},solar:{cosZenith:0}},people),lit=w.model.views()[0];verify(w);assert(lit.lightingW===18&&lit.lightingLevel===1&&night.batteryDischargeJ>night.lightingJ);assert(Math.abs(f.buildingElectric[home]-(charged-night.batteryDischargeJ))<1e-7);
 // Test a bounded low state of charge with an explicitly accounted export.
 const batch=createFluxBatch(COLUMN_SCHEMA.length),idx=COLUMN_SCHEMA.findIndex(s=>s.name==="buildingElectric");batch.add(home,BOUNDARY,[idx],[f.buildingElectric[home]-100],"controlled-low-charge-test");w.c.ledger.stepBatch(batch);
 const dim=w.model.advance(dt,{name:"clear",calendar:{phase:.84},solar:{cosZenith:0}},people),dark=w.model.advance(dt,{name:"clear",calendar:{phase:.85},solar:{cosZenith:0}},people);verify(w);assert(dim.lightingJ>0&&dim.lightingJ<100&&dark.lightingJ===0&&f.buildingElectric[home]===0);
 console.log("finite PV lighting",{measuredRoofJ:measured,storedJ:day.pvStoredJ,lightingW:lit.lightingW,dischargeJ:night.batteryDischargeJ,lowChargeLightingJ:dim.lightingJ,emptyLightingJ:dark.lightingJ});
});
