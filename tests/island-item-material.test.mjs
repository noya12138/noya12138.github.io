import test from "node:test";import assert from "node:assert/strict";
import {createFluxBatch,faceGraph,BOUNDARY} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {initialRegionalAgents,createRegionalAgents} from "../js/island-regional-agents.js";
import {createRegionalItems} from "../js/island-regional-items.js";
import {buildingGeometry,createRegionalBuildings} from "../js/island-regional-buildings.js";
import {newMaterial,itemPhase,itemMass,itemMatrixCapacity,materialCapacity,phaseFatigue,updateMaterialShape,contactOffset,buoyantDraft} from "../js/island-item-material.js";
const CP=4186,CI=2100,LF=333700,LV=2450000,CV=1850,CA=1005,W=12,H=12,N=W*H;
function fixture({wet=false,house=false,slope=0}={}){
 const terrain={count:N,width:W,height:H,graph:faceGraph(W,H),cellGrid:Int32Array.from({length:N},(_,i)=>i),x:Float64Array.from({length:N},(_,i)=>i%W+.5-W/2),z:Float64Array.from({length:N},(_,i)=>Math.floor(i/W)+.5-H/2),elevation:Float64Array.from({length:N},(_,i)=>4+i%W*slope),porosity:new Float64Array(N).fill(.45),habitat:new Uint8Array(N),slope:new Float64Array(N).fill(Math.abs(slope)),poolCover:new Uint8Array(N),route:[],buildings:house?[{cell:78,width:6,depth:7,height:5.5}]:[]};terrain.poolCover[55]=1;
 const g=buildingGeometry(terrain,15);if(house){g.initial.roofWater[78]=.5;g.initial.roofH[78]=.5*CP*15;}
 const ai=initialRegionalAgents(terrain,15),surface=new Float64Array(N);if(wet){surface[12]=.025;surface[13]=.025;}
 const c=makeColumns({count:N,initialTemp:15,humidity:.8,waterDepths:{root:.18,surface},terrainGeometry:{elevation:terrain.elevation,roofHeight:g.roofHeight},builtInitial:{...ai.initial,...g.initial},mechanics:true}),building=createRegionalBuildings({columns:c,schema:COLUMN_SCHEMA,geometry:g}),agents=createRegionalAgents({terrain,columns:c,schema:COLUMN_SCHEMA,initial:ai}),items=createRegionalItems({terrain,columns:c,schema:COLUMN_SCHEMA,agents,buildings:building});return {c,terrain,building,agents,items};
}
function check(w){const a=w.c.ledger.audit(),b=w.items.audit();for(const [k,v] of Object.entries(a.conserved))assert(Math.abs(v.residual)<Math.max(1e-5,Math.abs(v.initial)*1e-12),k+JSON.stringify(v));assert(b.maxRecordError<1e-7&&b.mechanicalError<1e-7,JSON.stringify(b));assert(w.c.gravity.maxError()<1e-6);assert(w.building.audit().gravityError<1e-6);}
function environment(w,i,T){const f=w.c.ledger.fields,b=createFluxBatch(COLUMN_SCHEMA.length),idx=Object.fromEntries(COLUMN_SCHEMA.map((v,i)=>[v.name,i])),m=f.surfaceWater[i]+f.surfaceIce[i],cap=w.c.matrixCapacity?.("surface",i)??w.c.mat.surface,sensible=(cap+(T<0?CI:CP)*m)*T-(T<0?LF*m:0),air=(CA*w.c.dryMass(i)+CV*f.vapor[i])*T+LV*f.vapor[i];b.add(BOUNDARY,i,[idx.surfaceH,idx.airH],[sensible-f.surfaceH[i],air-f.airH[i]],"controlled-material-environment");w.c.ledger.stepBatch(b);w.c.equilibrate([i]);}
test("ellipsoid shape, capillary volume and submerged volume fractions use actual mass and orientation dimensions",()=>{
 for(const kind of ["stone","seed","leaf","flower","fruit"]){const o=newMaterial(kind,12),v=4*Math.PI/3*o.axes.reduce((a,b)=>a*b,1);assert(Math.abs(itemMass(o.stores)/v-o.density)<1e-8);assert(contactOffset(o,[0,1,0])===o.axes[1]);if(o.density<1000){const d=buoyantDraft(o),r=o.axes[1];assert(Math.abs(d*d*(3*r-d)/(4*r**3)-o.density/1000)<1e-8);}const before=[...o.axes];o.stores.itemLiquid=materialCapacity(o)*.8;o.stores.itemH+=o.stores.itemLiquid*CP*12;updateMaterialShape(o);assert(o.axes.some((v,i)=>v>before[i]));assert(itemPhase(o).T>11.99);}
});
test("real soil/puddle water is absorbed by leaf, freezes with latent energy, thaws and changes geometry/friction without resetting inventory",()=>{
 const w=fixture({wet:true}),cell=12;assert(w.items.drop(cell,"leaf",.3));w.items.step(3);let v=w.items.views()[0];assert(v.rest&&v.waterKg>0&&v.material.impactCount>0);for(let i=0;i<10;i++)w.items.step(300);const wet=w.items.views()[0];check(w);assert(wet.waterKg>v.waterKg&&wet.moisture>.20&&wet.axes[1]>v.axes[1]&&wet.density>v.density);
 environment(w,cell,-18);for(let i=0;i<15;i++){environment(w,cell,-18);w.items.step(300);}
 const frozen=w.items.views()[0];check(w);assert(frozen.iceKg>wet.waterKg*.45&&frozen.material.wasFrozen&&frozen.friction<wet.friction);
 environment(w,cell,24);for(let i=0;i<25;i++){environment(w,cell,24);w.items.step(300);}
 const thaw=w.items.views()[0];check(w);assert(thaw.material.freezeCycles>=1&&thaw.iceKg<1e-8&&thaw.material.damage>wet.material.damage);
 const next=fixture({wet:true});next.c.ledger.restore(w.c.ledger.save({typed:true}));next.agents.restore(w.agents.save());next.items.restore(w.items.save());assert.deepEqual(next.items.views(),w.items.views());check(next);
 console.log("material wet/ice/thaw",{waterKg:wet.waterKg,iceKg:frozen.iceKg,wetFriction:wet.friction,iceFriction:frozen.friction,freezeCycles:thaw.material.freezeCycles,damage:thaw.material.damage});
});
test("stone contact releases actual mineral fragments and pays fracture energy; roof leaf absorbs only actual roof water",()=>{
 const w=fixture({slope:.72}),i=56;assert(w.items.drop(i,"stone",.5));w.items.step(2);check(w);const debris=(w.c.ledger.fields.stoneWearMass??w.c.ledger.fields.detritusInert).reduce((a,b)=>a+b,0),fracture=w.c.ledger.fields.itemFracture.reduce((a,b)=>a+b,0);assert(debris>0&&fracture>0);
 const q=fixture({house:true}),roof=78,before=q.c.ledger.fields.roofWater[roof];assert(q.items.drop(roof,"leaf",.5));q.items.step(3);for(let j=0;j<3;j++)q.items.step(300);check(q);const leaf=q.items.views()[0];assert(leaf.onRoof&&leaf.rest&&leaf.waterKg>0&&q.c.ledger.fields.roofWater[roof]<before);assert(q.c.ledger.fields.rootWater[roof]===180);console.log("fragment and roof material",{debrisKg:debris,fractureJ:fracture,roofAbsorbedKg:leaf.waterKg});
});
