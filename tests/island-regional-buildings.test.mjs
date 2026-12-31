import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {createRegionalBuildings,buildingGeometry} from "../js/island-regional-buildings.js";
const width=12,height=12,count=width*height,g=faceGraph(width,height),terrain={count,width,height,graph:g,cellGrid:Int32Array.from({length:count},(_,i)=>i),elevation:new Float64Array(count).fill(4),buildings:[{cell:6*width+6,width:6,depth:7,height:5.5}]};
test("physical roof footprint exchanges measured indoor heat and precipitation with environment",()=>{
 const b=buildingGeometry(terrain,15);assert.equal(b.area,42);const w=makeColumns({count,initialTemp:15,humidity:.95,terrainGeometry:{elevation:terrain.elevation,roofHeight:b.roofHeight},builtInitial:b.initial,mechanics:true}),model=createRegionalBuildings({columns:w,schema:COLUMN_SCHEMA,geometry:b}),i=terrain.buildings[0].cell,initial=model.temperature(i);w.advanceBatch(600,{regionalTemp:15,regionalRH:1,shortwave:350,longwave:-45,windX:2,windZ:1,windSpeed:2},{roofCover:b.cover});assert(model.temperature(i)>initial);
 for(let j=0;j<4;j++){w.airMechanics.advectUniform(g,{dt:60,windX:2,windZ:1,regionalTemp:14,regionalRH:.99,regionalCloudKg:1});w.advanceBatch(600,{regionalTemp:14,regionalRH:.99,shortwave:50,longwave:-50,windSpeed:2},{roofCover:b.cover});const r=model.advance(600);assert(r.drainKg>=0&&r.cisternKg>0);assert(w.ledger.fields.pantryWater[i]>0);assert(w.gravity.maxError()<1e-6);for(const a of Object.values(w.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-6,Math.abs(a.initial)*1e-12),JSON.stringify(a));}
 assert(w.ledger.audit().ports["shortwave-roof"].buildingH>0);assert(w.ledger.fields.roofWater.some(x=>x>0));assert(w.ledger.fields.surfaceWater.some(x=>x>0));
});
