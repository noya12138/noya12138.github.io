import test from "node:test";
import assert from "node:assert/strict";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {faceGraph} from "../js/island-control-volume.js";
import {initialTreeEcology,createTreeEcology} from "../js/island-region-trees.js";
function fixture(kind){
 const count=49,width=7,height=7,terrain={count,width,height,graph:faceGraph(width,height),cellGrid:Int32Array.from({length:count},(_,i)=>i),elevation:new Float64Array(count).fill(2),x:Float64Array.from({length:count},(_,i)=>i%width),z:Float64Array.from({length:count},(_,i)=>Math.floor(i/width)),porosity:new Float64Array(count).fill(.43),poolCover:new Uint8Array(count),trees:[{cell:24,x:3,z:3,height:7,radius:.15,kind}]};
 const g=initialTreeEcology(terrain,15),columns=makeColumns({count,initialTemp:15,humidity:.55,waterDepths:{root:.2},biology:{plantC:.1,litterC:.2,mineralN:.03,mineralP:.005},mechanics:true,terrainGeometry:{elevation:terrain.elevation},builtInitial:g.initial}),tree=createTreeEcology({terrain,columns,schema:COLUMN_SCHEMA,geometry:g});return {terrain,columns,tree};
}
function check(w){assert(w.tree.audit().gravityError<1e-7);assert(w.columns.gravity.maxError()<1e-7);for(const a of Object.values(w.columns.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-5,Math.abs(a.initial)*1e-12),JSON.stringify(a));}
test("deciduous leaves physically return to litter in winter; evergreen retains more canopy",()=>{
 const a=fixture("broadleaf"),b=fixture("conifer"),weather={calendar:{season:"winter",month:1,day:15}};const prior=a.tree.snapshot().foliage[0],l=a.columns.ledger.fields.litterC.reduce((s,x)=>s+x,0);
 for(let k=0;k<8;k++){a.tree.step(86400,weather);b.tree.step(86400,weather);}
 check(a);check(b);const x=a.tree.snapshot().foliage[0],y=b.tree.snapshot().foliage[0];assert(x<prior&&x<y);assert(a.columns.ledger.fields.litterC.reduce((s,x)=>s+x,0)>l);console.log("winter physical foliage",prior,x,y);
});
test("spring reserve translocation creates foliage without new carbon and photo captures finite light",()=>{
 const a=fixture("broadleaf"),winter={calendar:{season:"winter",month:1,day:15}},spring={calendar:{season:"spring",month:5,day:15}};for(let k=0;k<10;k++)a.tree.step(86400,winter);const prior=a.tree.snapshot().foliage[0];
 for(let k=0;k<3;k++)a.tree.step(86400,spring);assert(a.tree.snapshot().foliage[0]>prior);check(a);
 const before=a.columns.ledger.fields.treeLeafC.reduce((s,x)=>s+x,0);a.columns.advanceBatch(60,{regionalTemp:18,regionalRH:.5,shortwave:400,longwave:-35,windX:1,windZ:0,...spring},{surfaceOnly:1,trees:a.tree});check(a);assert(a.columns.ledger.fields.treeLeafC.reduce((s,x)=>s+x,0)>=before);
});
