import test from "node:test";
import assert from "node:assert/strict";
import {createRegionalTerrain} from "../js/island-region-terrain.js";
import {createRegionalWorld} from "../js/island-regional-world.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {createRegionalDiversity,TAXA,WILD_FIELDS,migrateDiversityLedger} from "../js/island-regional-diversity.js";
import {initialFoodWeb} from "../js/island-regional-foodweb.js";
import {createRegionalHydrology} from "../js/island-regional-hydrology.js";
import {faceGraph,createFluxBatch,BOUNDARY} from "../js/island-control-volume.js";
import {encodeRegionalRecord,decodeRegionalRecord} from "../js/island-region-save.js";
const day=86400;
const id=Object.fromEntries(COLUMN_SCHEMA.map((x,i)=>[x.name,i]));
function fixture({hab=0,water=0.015,temp=20,pantry=0}={}){
 const count=9,terrain={seed:3,count,width:3,height:3,graph:faceGraph(3,3),cellGrid:Int32Array.from({length:count},(_,i)=>i),elevation:new Float64Array(count).fill(1),habitat:new Uint8Array(count).fill(hab),porosity:new Float64Array(count).fill(.45),hydraulicK:new Float64Array(count).fill(1e-5),poolCover:new Uint8Array(count),cellSizeM:1,biology:{plantC:new Float64Array(count).fill(.08)},buildings:[]},depth=new Float64Array(count).fill(water);
 const init=initialFoodWeb(count,depth,temp);if(pantry){init.pantryC=new Float64Array(count).fill(pantry);init.pantryWE=new Float64Array(count).fill(pantry*1.5);init.pantryN=new Float64Array(count).fill(pantry/25);init.pantryP=new Float64Array(count).fill(pantry/200);init.pantryChemical=new Float64Array(count).fill(pantry*39e6);init.pantryH=new Float64Array(count).fill(pantry*1.5*4186*temp);init.pantryG=new Float64Array(count).fill(9.81*2*(pantry*2.5+pantry/25+pantry/200));}
 const columns=makeColumns({count,initialTemp:temp,humidity:.65,waterDepths:{surface:depth,root:.145,vadose:.15,aquifer:.1},biology:{plantC:.08,litterC:.2,mineralN:.02,mineralP:.004},terrainGeometry:{elevation:terrain.elevation},foodWeb:true,builtInitial:init});
 const world=createRegionalDiversity({columns,schema:COLUMN_SCHEMA,terrain});columns.diversity=world;return {columns,terrain,world};
}
function check(x){const a=x.columns.ledger.audit(),b=x.world.audit();for(const g of Object.values(a.conserved))assert(Math.abs(g.residual)<Math.max(1e-6,Math.abs(g.initial)*2e-12),JSON.stringify(g));assert(b.maxRecordError<1e-7&&b.gravityError<1e-7,JSON.stringify(b));assert(x.columns.gravity.maxError()<1e-6);}
function C(x,name){return x.world.summary().taxa.find(t=>t.id===name).C;}
function light(x,kg=20000){const q=createFluxBatch(COLUMN_SCHEMA.length,9,9);for(let i=0;i<9;i++)q.add(BOUNDARY,i,[id.leafRadiation],[kg],"test-solar");x.columns.ledger.stepBatch(q);x.world.photo(3600);x.columns.bio.photosynthesize(3600);x.columns.gravity.reconcile({heat:"airH",only:["air","plant","root","mineral"]});}
function add(x,items,i=4){for(const [name,c] of items)x.world.introduce(name,i,c);x.world.flushIntroductions();}
function run(x,days,people=[]){for(let j=0;j<days*24;j++){if(j%24>=6&&j%24<18)light(x);x.world.step(3600,people);}check(x);}
test("species catalogue spans eight terrain habitats and functional trophic guilds without apex mammals",()=>{assert(TAXA.length>=30);assert(new Set(TAXA.flatMap(t=>t.hab)).size===9);assert(new Set(TAXA.map(t=>t.role)).size>=7);for(const t of TAXA)for(const p of t.food)if(p.startsWith("wild:"))assert(TAXA.some(x=>x.id===p.slice(5)),p);});
test("finite radiation and mineral competition lower per-plant growth",()=>{
 const a=fixture(),b=fixture();add(a,[["forb",.02]]);add(b,[["forb",.02],["meadowGrass",.03]]);light(a,250);light(b,250);check(a);check(b);assert(C(a,"forb")>C(b,"forb"));console.log("light competition forb gain",C(a,"forb")-.02,C(b,"forb")-.02);
});
test("predator addition changes actual aphid losses and producer pressure",()=>{
 const a=fixture(),b=fixture();for(const x of [a,b])add(x,[["forb",.03],["aphid",.0025]]);add(b,[["ladybird",.0015]]);run(a,6);run(b,6);const ar=C(a,"aphid"),br=C(b,"aphid"),af=C(a,"forb"),bf=C(b,"forb");console.log("cascade", {noPred:{aphid:ar,forb:af},pred:{aphid:br,forb:bf},links:b.world.summary().interactions.slice(0,4)});assert(br<ar&&bf>af);assert(b.world.summary().interactions.some(x=>x.edge==="aphid>ladybird"&&x.C>0));
});
test("drought suppresses aquatic grazers and triggers material return rather than resurrection",()=>{
 const a=fixture({hab:5,water:.25}),b=fixture({hab:5,water:.002});for(const x of [a,b])add(x,[["daphnia",.001],["minnow",.0025],["snail",.002]]);run(a,6);run(b,6);console.log("aquatic drought",C(a,"daphnia"),C(b,"daphnia"),C(a,"minnow"),C(b,"minnow"));assert(C(b,"daphnia")<C(a,"daphnia"));assert(b.world.summary().interactions.some(x=>x.edge==="daphnia>waterDetritus"&&x.C>0));
});
test("real fungal nutrient return and pollinator feeding occur only with living host",()=>{
 const a=fixture(),b=fixture();add(a,[["forb",.05],["bee",.0009],["mycorrhiza",.006]]);add(b,[["bee",.0009],["mycorrhiza",.006]]);run(a,7);run(b,7);const d=a.world.summary();console.log("mutualism",d.pollination,d.mutualism,"host absent",b.world.summary().pollination,b.world.summary().mutualism);assert(d.pollination>0&&d.mutualism>0);assert.equal(b.world.summary().pollination,0);assert.equal(b.world.summary().mutualism,0);
});
test("resident presence changes real pantry pest consumption and all stocks remain accounted",()=>{
 const a=fixture({hab:7,pantry:.025}),b=fixture({hab:7,pantry:.025});for(const x of [a,b])add(x,[["mouse",.008]]);run(a,5);run(b,5,[{kind:"resident",alive:true,away:false,cell:4}]);const a1=a.world.summary().pantryLoss,b1=b.world.summary().pantryLoss;console.log("pantry loss",a1,b1);assert(a1>b1&&b1>0);assert(a.columns.ledger.fields.pantryC[4]<b.columns.ledger.fields.pantryC[4]);
});
test("sparse biodiversity checkpoint preserves exact stocks and ecological trajectory",async()=>{
 const a=fixture();add(a,[["forb",.035],["aphid",.001],["ladybird",.0003]]);run(a,1);const state=a.world.save(),ledger=a.columns.ledger.save({typed:true});const r=await encodeRegionalRecord({version:2,count:9,seed:3,intervals:1,ledger,diversity:state});const b=fixture(),decoded=await decodeRegionalRecord(r);b.columns.ledger.restore(decoded.checkpoint.ledger);b.world.restore(decoded.checkpoint.diversity);run(a,1);run(b,1);assert.deepEqual(a.world.save(),b.world.save());assert.deepEqual(a.columns.ledger.save(),b.columns.ledger.save());
});
test("v1 ledger migration adds zero fields and never rewrites original baseline or boundaries",()=>{
 const x=fixture(),v=x.columns.ledger.save({typed:true}),names=WILD_FIELDS.map(s=>s.name);const old={...v,schema:v.schema.slice(0,-names.length),fields:{...v.fields},baseline:{...v.baseline},conversion:{...v.conversion},conversionCorrection:{...v.conversionCorrection}};for(const k of names){delete old.fields[k];delete old.baseline[k];delete old.conversion[k];delete old.conversionCorrection[k];}const m=migrateDiversityLedger(old,COLUMN_SCHEMA,9);for(const k of names)assert.equal(m.fields[k].reduce((a,b)=>a+b,0),0);for(const k of Object.keys(old.baseline))assert.equal(m.baseline[k],old.baseline[k]);x.columns.ledger.restore(m);check(x);
});

test("daily dispersal allocates living parent biomass, inherits bounded traits and does not invent recruits",()=>{
 const a=fixture();add(a,[["meadowGrass",.22]]);const before=a.world.summary().imports;
 run(a,4);const records=a.world.records.filter(r=>TAXA[r.tax].id==="meadowGrass");
 console.log("grass dispersal",records.map(r=>({cell:r.cell,C:r.s[0],trait:r.trait})));
 assert(records.length>1&&records.every(r=>r.trait===1||r.trait===-1));assert.equal(a.world.summary().imports,before);assert(a.world.summary().interactions.some(x=>x.edge==="meadowGrass>meadowGrass:dispersal"));
});

test("wetland animal metamorphosis creates adult trophic links at the expense of real juvenile stocks",()=>{
 const a=fixture({hab:4,water:.20});add(a,[["tadpole",.003],["mosquito",.001],["dragonfly",.0008]]);
 run(a,4);const t=a.world.summary();console.log("life stage transitions",t.interactions.filter(p=>p.edge.includes(":life-stage")));
 assert(C(a,"frog")>0&&C(a,"mosquitoAdult")>0&&C(a,"dragonflyAdult")>0);assert(t.lifeStages>t.richness);check(a);
});
test("earthworm habitat engineering changes actual vertical water flux, not a decorative score",()=>{
 const a=fixture({water:.025}),b=fixture({water:.025});add(b,[["worm",.003]]);
 const ha=createRegionalHydrology({columns:a.columns,schema:COLUMN_SCHEMA,terrain:a.terrain,foodWeb:true}),hb=createRegionalHydrology({columns:b.columns,schema:COLUMN_SCHEMA,terrain:b.terrain,foodWeb:true});
 const ra=ha.step(60,{surfaceSubsteps:30}),rb=hb.step(60,{surfaceSubsteps:30});
 console.log("infiltration worms",ra.infiltrationKg,rb.infiltrationKg);assert(rb.infiltrationKg>ra.infiltrationKg);check(a);check(b);
});

test("complete regional v1 checkpoint upgrades with every previous stock unchanged",()=>{
 const options={width:100,height:80,target:5600},old=createRegionalWorld({terrain:createRegionalTerrain(12138,options),enableDiversity:false}),s=old.save({typed:true}),names=WILD_FIELDS.map(q=>q.name);
 s.version=1;delete s.diversity;s.ledger.schema=s.ledger.schema.slice(0,-names.length);for(const n of names){delete s.ledger.fields[n];delete s.ledger.baseline[n];delete s.ledger.conversion[n];delete s.ledger.conversionCorrection[n];for(const a of Object.values(s.ledger.ports))delete a[n];for(const a of Object.values(s.ledger.corrections))delete a[n];}
 const w=createRegionalWorld({terrain:createRegionalTerrain(12138,options),checkpoint:s});
 assert(w.diversity.summary().richness>0);assert.equal(w.time,s.time);
 for(const [n,a] of Object.entries(s.ledger.fields))assert(a.every((v,i)=>v===w.columns.ledger.fields[n][i]),n);
 assert.equal(w.audit().physical.diversity.maxRecordError,0);
});
