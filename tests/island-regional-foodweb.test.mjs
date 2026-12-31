import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph} from "../js/island-control-volume.js";
import {createRegionalHydrology} from "../js/island-regional-hydrology.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {initialFoodWeb,createRegionalFoodWeb} from "../js/island-regional-foodweb.js";
const n=8,depth=new Float64Array([.5,.8,.1,0,0,0,.2,.1]),terrain={count:n,porosity:new Float64Array(n).fill(.43),poolCover:Uint8Array.from(depth,x=>x>.05?1:0)};
function setup(){const c=makeColumns({count:n,initialTemp:18,humidity:.65,waterDepths:{surface:depth,root:.14},biology:{plantC:.1,litterC:.2,mineralN:.015,mineralP:.003},mechanics:true,foodWeb:true,terrainGeometry:{elevation:new Float64Array(n).fill(5)},builtInitial:initialFoodWeb(n,depth,18)});return {c,b:createRegionalFoodWeb({columns:c,schema:COLUMN_SCHEMA,terrain})};}
function check(w){const a=w.c.ledger.audit();for(const [k,x] of Object.entries(a.conserved))assert(Math.abs(x.residual)<Math.max(1e-6,Math.abs(x.initial)*1e-12),k+JSON.stringify(x));assert(w.c.gravity.maxError()<1e-7);w.c.domainCheck();}
test("actual aquatic light, dissolved gas/food web and oxygen-limited soil microbes stay conserved",()=>{
 const w=setup(),f=w.c.ledger.fields,C0=f.algaeC[0],p0=f.preyC[0],m0=f.soilMicrobeC[3];
 for(let i=0;i<24;i++){w.c.advanceBatch(900,{regionalTemp:19,regionalRH:.7,shortwave:i<12?520:0,longwave:-45,windSpeed:2},{surfaceOnly:1,poolCover:terrain.poolCover});w.b.step(900);check(w);}
 assert(f.algaeC[0]!==C0);assert(f.preyC[0]!==p0);assert(f.soilMicrobeC[3]!==m0);assert(f.waterO2[0]>=0&&f.soilO2[3]>=0);assert(f.aquaticRadiation.every(v=>v<1e-9));
});

test("actual dissolved nutrients and aquatic biomass follow shared face water and root infiltration",()=>{
 const t={count:9,cellSizeM:1,graph:faceGraph(3,3),porosity:new Float64Array(9).fill(.43),hydraulicK:new Float64Array(9).fill(1e-5),biology:{plantC:new Float64Array(9).fill(.3)},poolCover:new Uint8Array(9)},depth=new Float64Array([.09,.03,.01,.04,.02,.01,.015,.01,.006]);
 const c=makeColumns({count:9,initialTemp:16,waterDepths:{surface:depth,root:.12},terrainGeometry:{elevation:[5,4,3,4,3,2,3,2,1]},foodWeb:true,builtInitial:initialFoodWeb(9,depth,16)}),h=createRegionalHydrology({columns:c,schema:COLUMN_SCHEMA,terrain:t,foodWeb:true}),f=c.ledger.fields,oldN=f.waterN[0],oldRoot=f.mineralN[0],algae=f.algaeC[0];h.route("surface",2,{open:false});assert(f.waterN[0]<oldN);assert(f.algaeC[0]<algae);assert(f.waterN[1]>.00003);h.vertical(60);assert(f.mineralN[0]>oldRoot);check({c});
});
