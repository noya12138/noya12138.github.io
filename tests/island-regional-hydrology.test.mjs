import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {createRegionalHydrology} from "../js/island-regional-hydrology.js";
const n=9,terrain={count:n,cellSizeM:1,graph:faceGraph(3,3),porosity:new Float64Array(n).fill(.43),hydraulicK:new Float64Array(n).fill(1e-5),biology:{plantC:new Float64Array(n).fill(.3)},poolCover:new Uint8Array(n)},z=[5,4,3,4,3,2,3,2,1];
const columns=()=>makeColumns({count:n,terrainGeometry:{elevation:z},initialTemp:16,waterDepths:{surface:[.09,.03,.01,.04,.02,.01,.015,.01,.006],root:.14,vadose:.12,aquifer:.15}});
const check=w=>{assert(w.gravity.maxError()<1e-6);for(const a of Object.values(w.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-6,Math.abs(a.initial)*1e-12),JSON.stringify(a));w.domainCheck();};
test("closed hillside flow travels downhill and loses actual gravitational energy as heat",()=>{
 const w=columns(),h=createRegionalHydrology({columns:w,schema:COLUMN_SCHEMA,terrain}),f=w.ledger.fields,source=f.surfaceWater[0],priorG=f.surfaceG.reduce((a,b)=>a+b,0);
 let dissipated=0;for(let i=0;i<8;i++){const r=h.route("surface",2,{open:false});assert(r.frictionHeatJ>=-1e-7);dissipated+=r.frictionHeatJ;check(w);}
 assert(f.surfaceWater[0]<source);assert(f.surfaceWater[8]>6);assert(dissipated>0);assert(Math.abs(priorG-f.surfaceG.reduce((a,b)=>a+b,0)-dissipated)<1e-6);
});
test("vertical infiltration is bounded by pore volume; open outlet exports mass and enthalpy",()=>{
 const w=columns(),h=createRegionalHydrology({columns:w,schema:COLUMN_SCHEMA,terrain}),root=w.ledger.fields.rootWater[0];const a=h.step(30,{surfaceSubsteps:4});assert(a.infiltrationKg>0);assert(a.surface.runoffKg>0);assert(w.ledger.fields.rootWater[0]>=root);assert(w.ledger.fields.rootWater.every(x=>x<=.6*.43*1000+1e-9));check(w);assert(w.ledger.audit().ports["surface-out"].surfaceWater<0);assert(w.ledger.audit().ports["surface-out"].surfaceG<0);
});
test("groundwater moving in hydraulic head has an actual gravitational dissipation budget",()=>{
 const w=columns(),h=createRegionalHydrology({columns:w,schema:COLUMN_SCHEMA,terrain}),r=h.route("aquifer",600,{open:false});assert(r.transferredKg>0&&r.frictionHeatJ>0);check(w);
});

test("reducing the surface step converges toward the finely resolved hillside",()=>{
 function run(dt){const w=columns(),h=createRegionalHydrology({columns:w,schema:COLUMN_SCHEMA,terrain});for(let t=0;t<10;t+=dt)h.route("surface",dt,{open:false});check(w);return w.ledger.fields.surfaceWater;}
 const fine=run(.125),err=a=>a.reduce((s,v,i)=>s+Math.abs(v-fine[i]),0),coarse=err(run(10)),normal=err(run(2)),one=err(run(1)),half=err(run(.5)),quarter=err(run(.25));
 console.log("Hillside temporal refinement L1 water kg",{coarse,normal,one,half,quarter});
 assert(coarse>normal&&normal>one&&one>half&&half>quarter&&quarter<.01*coarse);
});
