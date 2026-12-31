import test from "node:test";
import assert from "node:assert/strict";
import {regionalSettings,regionWeather,regionalForcing,REGION_DEFAULTS} from "../js/island-region-weather.js";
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

test("regional hydraulic precision setting preserves older saves and validates new choices",()=>{
 const old={season:"auto",weather:"auto",time:"auto",intensity:"auto",offsetDays:0};
 const d=regionalSettings(old,{},0);assert.equal(d.hydraulicStep,"2");
 const fine=regionalSettings(d,{hydraulicStep:"0.25"},0);assert.equal(fine.hydraulicStep,"0.25");
 assert.throws(()=>regionalSettings(d,{hydraulicStep:"0.001"},0),/Invalid/);
});
