import test from "node:test";
import assert from "node:assert/strict";
import {regionalSettings,regionWeather,regionalForcing,regionalMesoclimate,createCloudColumn,cloudColumnTarget,REGION_DEFAULTS} from "../js/island-region-weather.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {faceGraph} from "../js/island-control-volume.js";

for (const season of ["spring","summer","autumn","winter"]) test("regional seasonal cloud and precipitation: "+season,()=>{
 const cfg=regionalSettings(REGION_DEFAULTS,{season,weather:"snow",intensity:"strong",time:"day"},0),weather=regionWeather(0,cfg),n=16;
 assert.equal(weather.calendar.season,season);
 const t={count:n,habitat:new Uint8Array(n),elevation:new Float64Array(n).fill(2),x:new Float64Array(n),z:new Float64Array(n)};
 const columns=makeColumns({count:n,initialTemp:weather.regionalTemp,humidity:.65,terrainGeometry:{elevation:t.elevation},waterDepths:{surface:.02,root:.12,vadose:.2,aquifer:.1},mechanics:true});
 const flow=regionalForcing({terrain:t,columns},weather);
 columns.airMechanics.advectUniform(faceGraph(4,4),{dt:60,...flow});
 columns.advanceBatch(60,flow,{surfaceOnly:1});
 const rain=columns.precipitationLiquid.reduce((a,b)=>a+b,0),snow=columns.precipitationIce.reduce((a,b)=>a+b,0);
 if(season==="winter"){assert.equal(weather.name,"snow");assert(snow>0&&rain===0);}else{assert.equal(weather.name,"rain");assert(rain>0&&snow===0);}
 const a=columns.ledger.audit();for(const g of Object.values(a.conserved))assert(Math.abs(g.residual)<Math.max(1e-6,Math.abs(g.initial)*1e-12));
 assert(columns.gravity.maxError()<1e-6);columns.domainCheck();
 console.log({season,air:weather.regionalTemp,rainKg:rain,snowKg:snow});
});

test("regional hydraulic precision setting validates choices",()=>{
 const initial={...REGION_DEFAULTS};
 const d=regionalSettings(initial,{},0);assert.equal(d.hydraulicStep,"2");
 const fine=regionalSettings(d,{hydraulicStep:"0.25"},0);assert.equal(fine.hydraulicStep,"0.25");
 assert.throws(()=>regionalSettings(d,{hydraulicStep:"0.001"},0),/Invalid/);
});

test("moving wet fronts create finite spatially heterogeneous cloud boundaries without direct rainfall",()=>{
 const t={count:9,seed:13,x:Float64Array.from({length:9},(_,i)=>i%3*80),z:Float64Array.from({length:9},(_,i)=>Math.floor(i/3)*80),elevation:new Float64Array(9).fill(10)},settings=regionalSettings(REGION_DEFAULTS,{weather:"storm",intensity:"strong"},0),a=regionalMesoclimate(t,regionWeather(0,settings)),b=regionalMesoclimate(t,regionWeather(90,settings));assert(new Set(a.regionalCloudKg).size>1);assert(a.precipitationMaxRate.every(x=>x>=0&&x<=12/3600));assert.notDeepEqual(a.regionalCloudKg,b.regionalCloudKg);assert(a.regionalRH.every(r=>r>=0&&r<=1));assert(a.pressure.every(p=>p>900&&p<1100));
});

test("actual cloud altitude changes registered potential energy and is checkpointed",()=>{const geometry=createCloudColumn(1),w=makeColumns({count:1,initialTemp:18,humidity:.7,mechanics:true,terrainGeometry:{elevation:Float64Array.of(5),cloudHeight:geometry.height}});w.airMechanics.advectUniform(faceGraph(1,1),{dt:1,windX:5,windZ:0,regionalCloudKg:.3,regionalTemp:18,regionalRH:.8});const before=w.ledger.fields.cloudG[0];geometry.step(w,60,{liftW:Float64Array.of(.6)});assert.notEqual(w.ledger.fields.cloudG[0],before);assert(Math.abs(w.ledger.fields.cloudG[0]-9.81*(w.ledger.fields.cloud[0]+w.ledger.fields.cloudIce[0])*(5+geometry.height[0]))<1e-9);assert(w.gravity.maxError()<1e-7);const a=createCloudColumn(1);a.restore(geometry.save());assert.deepEqual(a.height,geometry.height);assert(cloudColumnTarget(20,.3,.2).base>cloudColumnTarget(20,.9,.2).base);});
