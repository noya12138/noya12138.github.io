import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {createRegionalItems,regionGroundSampler} from "../js/island-regional-items.js";
import {initialRegionalAgents,createRegionalAgents} from "../js/island-regional-agents.js";
const w=10,h=10,count=w*h,graph=faceGraph(w,h),terrain={count,width:w,height:h,graph,cellGrid:Int32Array.from({length:count},(_,i)=>i),x:Float64Array.from({length:count},(_,i)=>i%w+.5-w/2),z:Float64Array.from({length:count},(_,i)=>Math.floor(i/w)+.5-h/2),elevation:new Float64Array(count).fill(5),habitat:new Uint8Array(count),slope:new Float64Array(count),poolCover:new Uint8Array(count),buildings:[],route:[]};
terrain.poolCover[55]=1;
function setup(){const initial=initialRegionalAgents(terrain),c=makeColumns({count,initialTemp:18,waterDepths:{root:.13},mechanics:true,terrainGeometry:{elevation:terrain.elevation},builtInitial:initial.initial}),agents=createRegionalAgents({terrain,columns:c,schema:COLUMN_SCHEMA,initial}),items=createRegionalItems({terrain,columns:c,schema:COLUMN_SCHEMA,agents});return {c,agents,items};}
const check=w=>{const a=w.c.ledger.audit(),b=w.items.audit(),p=w.agents.audit();for(const [k,x] of Object.entries(a.conserved))assert(Math.abs(x.residual)<Math.max(1e-6,Math.abs(x.initial)*1e-12),k+JSON.stringify(x));assert(b.maxRecordError<1e-7&&b.mechanicalError<1e-7,JSON.stringify(b));assert(p.maxRecordError<1e-5&&p.gravityError<1e-7,JSON.stringify(p));};
test("actual stone drop falls, dissipates impact energy and can be carried by autonomous duck",()=>{
 const w=setup(),cell=w.agents.views().find(a=>a.kind==="duck").cell,h0=w.c.ledger.fields.surfaceH[cell];assert(w.items.drop(cell,"stone",.7));const a=w.items.views()[0];assert(a.y>5.3);w.items.step(3);check(w);assert(w.items.views()[0].rest);assert(w.c.ledger.fields.surfaceH[cell]>h0);w.items.step(6);check(w);assert(w.items.views()[0].held);assert(w.agents.views()[0].action==="Carrying an object");const saved=w.items.save(),b=setup();b.c.ledger.restore(w.c.ledger.save({typed:true}));b.agents.restore(w.agents.save());b.items.restore(saved);assert.deepEqual(b.items.views(),w.items.views());check(b);
});
test("actual seed stock germinates to plant and leaf transfers into litter without artificial mass",()=>{
 const a=setup();assert(a.items.drop(0,"seed",.2));assert(a.items.drop(1,"leaf",.2));a.items.step(2);for(let i=0;i<300;i++)a.items.step(300);check(a);assert.equal(a.items.views().length,0);assert(a.c.ledger.fields.plantC[0]>0);assert(a.c.ledger.fields.litterC[1]>0);
});

test("sloped terrain collision and slide obey energy and horizontal momentum",()=>{
 const slope={...terrain,elevation:Float64Array.from({length:count},(_,i)=>5+(i%w)*.8),slope:new Float64Array(count).fill(.8)},initial=initialRegionalAgents(slope),c=makeColumns({count,initialTemp:18,waterDepths:{root:.13},mechanics:true,terrainGeometry:{elevation:slope.elevation},builtInitial:initial.initial}),agents=createRegionalAgents({terrain:slope,columns:c,schema:COLUMN_SCHEMA,initial}),items=createRegionalItems({terrain:slope,columns:c,schema:COLUMN_SCHEMA,agents});
 assert(items.drop(56,"stone",.6));items.step(3);check({c,agents,items});assert(items.views()[0]?.x<slope.x[56]||items.views().length===0);
});
