import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph,createFluxBatch,BOUNDARY} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA} from "../js/island-column.js";
import {initialFoodWeb,createRegionalFoodWeb} from "../js/island-regional-foodweb.js";
import {createRegionalLake,splitWaterDepths,initialLakeLayers,carbonateEquilibrium,liquidDensity} from "../js/island-regional-lake.js";
import {createRegionalHydrology} from "../js/island-regional-hydrology.js";
const OX=32/12,CP=4186;
function setup({T=20,deepT=T,elev=[1,1,1,1,1,1],depth=[1.5,1.4,.1,.04,.03,0],aquifer=.2,mutate=null}={}){
 const n=depth.length,terrain={count:n,cellSizeM:1,elevation:Float64Array.from(elev),graph:faceGraph(3,2),porosity:new Float64Array(n).fill(.43),hydraulicK:new Float64Array(n).fill(1e-5),poolCover:Uint8Array.from(depth,x=>x>.1?1:0),biology:{plantC:new Float64Array(n).fill(.1)}};
 const water=splitWaterDepths({surface:Float64Array.from(depth),pool:new Float64Array(n),root:.1,vadose:.15,aquifer}),initial={...initialFoodWeb(n,water.surface,T),...initialLakeLayers(n,water,T)};
 if(deepT!==T)initial.poolH=water.pool.map(m=>m*1000*CP*deepT);
 mutate?.(initial,water);
 const c=makeColumns({count:n,initialTemp:T,humidity:.65,waterDepths:water,biology:{plantC:.1,litterC:.1,mineralN:.01,mineralP:.001},foodWeb:true,mechanics:true,terrainGeometry:{elevation:terrain.elevation,poolCover:terrain.poolCover},builtInitial:initial});
 const lake=createRegionalLake({columns:c,schema:COLUMN_SCHEMA,terrain}),hydro=createRegionalHydrology({columns:c,schema:COLUMN_SCHEMA,terrain,foodWeb:true}),food=createRegionalFoodWeb({columns:c,schema:COLUMN_SCHEMA,terrain});c.lake=lake;
 return {c,lake,hydro,food,terrain,f:c.ledger.fields,water};
}
const check=w=>{for(const [name,v] of Object.entries(w.c.ledger.audit().conserved))assert(Math.abs(v.residual)<Math.max(1e-6,Math.abs(v.initial)*1e-12),name+" "+JSON.stringify(v));assert(w.c.gravity.maxError()<1e-6,String(w.c.gravity.maxError()));assert(w.lake.audit().maxReferenceError<1e-10,JSON.stringify(w.lake.audit()));w.c.domainCheck();};
test("carbonate equilibrium solves temperature-dependent charge and all carbon species",()=>{
 const a=carbonateEquilibrium(.024,1.75,1,20,.04),b=carbonateEquilibrium(.024,2.25,1,20,.04),c=carbonateEquilibrium(.034,1.75,1,20,.04);
 assert(a.pH>6&&a.pH<9);assert(Math.abs(a.co2Kg+a.bicarbonateKgC+a.carbonateKgC-.024)<1e-12);assert(Math.abs(a.chargeResidual)<1e-12);assert(b.pH>a.pH&&c.pH<a.pH);assert(liquidDensity(4)>liquidDensity(0)&&liquidDensity(4)>liquidDensity(20));
});
test("density stratification suppresses mixing; convective overturn transfers real heat and dissolved oxygen",()=>{
 const stable=setup({T:24,deepT:6,mutate:a=>{a.deepO2[0]=0;a.deepO2[1]=0;}}),unstable=setup({T:8,deepT:24,mutate:a=>{a.deepO2[0]=0;a.deepO2[1]=0;}});
 const a=stable.lake.mixing(3600,{windSpeed:0}),b=unstable.lake.mixing(3600,{windSpeed:0});
 assert(a.exchangeKg>0&&b.exchangeKg>a.exchangeKg*10,JSON.stringify({a,b}));assert(stable.f.deepO2[0]>0&&unstable.f.deepO2[0]>stable.f.deepO2[0]);assert(stable.c.local("pool",0).T<stable.c.local("surface",0).T);check(stable);check(unstable);
});
test("surface runoff uses total water head, transports real dissolved C/Ca/alkalinity, and deep seepage reaches soil/aquifer",()=>{
 const w=setup({elev:[3,2,1,3,2,1]});const old=w.f.soilCa[0],before=w.f.waterC[0],source=w.f.poolWater[0];let flux=w.hydro.route("surface",2,{open:false});
 assert(flux.transferredKg>0&&w.f.waterC[0]<before);const oldTop=w.f.surfaceWater[0];w.hydro.vertical(60);assert(w.f.poolWater[0]<source);assert(w.f.soilCa[0]>old||w.f.vadoseCa[0]>0);assert(w.f.surfaceWater[0]<=oldTop+1);
 for(let i=0;i<5;i++){w.hydro.step(60,{surfaceSubsteps:5});w.lake.step(60,{windSpeed:2});check(w);}
 assert(Object.keys(w.c.ledger.audit().ports).includes("surface-out"));
});
test("zero oxygen inhibits aerobic oxidation and produces stoichiometric methane; oxygen addition consumes methane",()=>{
 const w=setup({mutate:a=>{a.deepO2[0]=0;a.deepN[0]=0;}}),before=w.f.deepDOCC[0];
 const r=w.lake.organic(86400);assert(r.methaneC>0&&w.f.deepMethaneC[0]>0,JSON.stringify(r));check(w);
 const k=Object.fromEntries(COLUMN_SCHEMA.map((v,i)=>[v.name,i])),batch=createFluxBatch(COLUMN_SCHEMA.length);batch.add(BOUNDARY,0,[k.deepO2],[.2],"test-oxygen-in");w.c.ledger.stepBatch(batch);w.c.gravity.reconcile({only:["aquatic"],heat:"surfaceH",cells:[0]});
 const m=w.f.deepMethaneC[0];const next=w.lake.organic(86400);assert(next.oxidizedC>0&&w.f.deepMethaneC[0]<m);check(w);
});
test("calcite dissolves undersaturated deep water and precipitates supersaturated water with finite elemental reserves",()=>{
 const w=setup({mutate:a=>{a.deepC[0]=.012;a.deepCO2O[0]=OX*.012;a.deepAlk[0]=.0001;a.deepCa[0]=.0001;a.deepAlk[1]=10;a.deepCa[1]=1;}});const a=w.f.lakeCalciteC[0],b=w.f.lakeCalciteC[1];const q=w.lake.minerals(3600);assert(q.dissolvedC>0&&q.precipitatedC>0&&w.f.lakeCalciteC[0]<a&&w.f.lakeCalciteC[1]>b,JSON.stringify(q));check(w);
});
test("frozen dense-layer reservoir rises to actual ice cover with water, enthalpy and dissolved stocks retained",()=>{
 const w=setup({T:-2});const initial=w.f.poolIce[0]+w.f.surfaceIce[0],d=w.f.deepC[0]+w.f.waterC[0];assert(w.f.poolIce[0]>0);w.lake.rebalance();assert(w.f.poolIce[0]<1e-10&&Math.abs(w.f.surfaceIce[0]-initial)<1e-8);assert(Math.abs(w.f.deepC[0]+w.f.waterC[0]-d)<1e-10);check(w);
});
test("layered weather, stratified chemistry, food-web and finite bottom seep conserve the combined SI accounts",()=>{
 const w=setup({T:24,deepT:8});
 for(let i=0;i<12;i++){const force={regionalTemp:24,regionalRH:.75,windSpeed:2,shortwave:630,longwave:-45,precipitationMaxRate:.01};w.c.advanceBatch(300,force,{surfaceOnly:1,poolCover:w.terrain.poolCover});w.lake.step(300,force);w.food.step(300);w.hydro.step(300,{surfaceSubsteps:3,open:false});w.lake.rebalance();check(w);}
 const s=w.lake.summary();assert(s.bottomVolumeM3>0&&s.pH>5&&s.pH<10&&s.topTemp>=8&&s.topTemp<=24&&s.bottomTemp>=8&&s.bottomTemp<=24);console.log("Lake stratified integration",s);
 const saved=w.c.ledger.save(),v=setup({T:24,deepT:8});v.c.ledger.restore(saved);assert.deepEqual(w.lake.summary(),v.lake.summary());check(v);
});
test("rain capped by physical rate and unsaturated lower atmosphere removes real cloud water as virga",()=>{
 const w=setup({T:20,mutate:a=>{a.cloud=new Float64Array(6).fill(20);a.cloudH=new Float64Array(6).fill(20*CP*20);a.vapor=new Float64Array(6).fill(.05);}});const dry=w.f.vapor[0],cloud=w.f.cloud[0];w.c.advanceBatch(60,{regionalTemp:20,regionalRH:.08,windSpeed:0,shortwave:0,longwave:0,precipitationMaxRate:.0001},{surfaceOnly:1,poolCover:w.terrain.poolCover});assert(w.c.precipitationLiquid[0]+w.c.precipitationIce[0]<=.006000001&&w.f.cloud[0]<cloud&&w.f.vapor[0]>dry);w.lake.rebalance();check(w);
});

test("when saturated groundwater head overtops the basin, actual deep water and dissolved mass discharge uphill without energy creation",()=>{
 const low=setup(),high=setup({aquifer:[2,.2,.2,.2,.2,.2],mutate:a=>{a.aquiferDIC[0]=.02;a.aquiferCO2O[0]=OX*.02;a.aquiferCa[0]=.05;a.aquiferAlk[0]=3;}});
 assert.equal(low.hydro.baseflow(3600).baseflowKg,0);
 const C=high.f.aquiferDIC[0],W=high.f.poolWater[0]+high.f.surfaceWater[0],r=high.hydro.baseflow(3600);assert(r.baseflowKg>0&&high.f.aquiferDIC[0]<C&&high.f.poolWater[0]+high.f.surfaceWater[0]>W);check(high);
});
test("wind-driven bed shear resuspends an actual finite organic bed stock, while a calm lake settles",()=>{
 const a=setup(),b=setup(),calm=a.lake.organic(3600,{windSpeed:0}),storm=b.lake.organic(3600,{windSpeed:20});assert.equal(calm.resuspendedC,0);assert(storm.resuspendedC>0&&storm.settledC>0);check(a);check(b);
});
test("subsurface dissolved organic carbon decays anoxically into methane and reoxygenation oxidizes that real stock",()=>{
 const w=setup({mutate:a=>{const C=.005;a.aquiferDOCC[0]=C;a.aquiferDOCWE[0]=1.5*C;a.aquiferDOCN[0]=C/20;a.aquiferDOCP[0]=C/180;a.aquiferDOCChemical[0]=39e6*C;a.aquiferDOCH[0]=1.5*C*CP*20;}});
 const r=w.lake.subsurfaceOrganic(86400);assert(r.subsurfaceMethaneC>0&&w.f.aquiferMethaneC[0]>0);check(w);
 const k=Object.fromEntries(COLUMN_SCHEMA.map((v,i)=>[v.name,i])),batch=createFluxBatch(COLUMN_SCHEMA.length);batch.add(BOUNDARY,0,[k.aquiferO2],[.2],"test-aquifer-oxygen");w.c.ledger.stepBatch(batch);w.c.gravity.reconcile({only:["aquiferSolute"],heat:"aquiferH",cells:[0]});
 const m=w.f.aquiferMethaneC[0],next=w.lake.subsurfaceOrganic(86400);assert(next.subsurfaceMethaneOxidizedC>0&&w.f.aquiferMethaneC[0]<m);check(w);
});

// Transport can leave relative round-off in trace concentrations much larger
// than 8 epsilon (while their absolute inventory is far below 1e-15 kg).
// Every reactive compartment must still balance its *own* reaction exactly.
test("trace DOC methane reactions preserve actual H and O at 1e-27 kg despite nonideal substrate ratios",()=>{
 const names=["water","deep","soil","vadose","aquifer"],C=2.503475882964582e-23,
    w=setup({mutate:a=>{a.mineralN=new Float64Array(6);for(const p of names){a[p+"O2"][0]=0;if(p==="water"||p==="deep")a[p+"N"][0]=0;const d=p+"DOC";a[d+"C"][0]=C;a[d+"WE"][0]=1.5*C*(1-1.25e-14);a[d+"N"][0]=C/20;a[d+"P"][0]=C/180;a[d+"Chemical"][0]=39e6*C;a[d+"H"][0]=1.5*C*CP*20;}for(const p of ["lakeBed","waterDetritus"]){for(const k of ["C","WE","N","P","Chemical","H"])a[p+k][0]=0;}}});
 for(let t=0;t<4;t++){w.lake.organic(600);w.lake.subsurfaceOrganic(600);for(const p of names){const m=w.f[p+"MethaneC"][0];assert(m>0,p);assert(Math.abs(w.f[p+"MethaneWE"][0]-3*m)<=10*Number.EPSILON*3*m,p+" hydrogen equivalent");assert(Math.abs(w.f[p+"MethaneOReference"][0]+OX*m)<=10*Number.EPSILON*OX*m,p+" oxygen reference");}check(w);}
});
test("trace aerobic DOC and methane reoxidation constrain both actual substrate ratios and oxygen",()=>{
 const names=["water","deep","soil","vadose","aquifer"],C=2.503475882964582e-27,
    w=setup({mutate:a=>{for(const p of names){const d=p+"DOC",m=p+"Methane";a[p+"O2"][0]=.01;a[d+"C"][0]=C;a[d+"WE"][0]=1.5*C*(1+1.5e-13);a[d+"N"][0]=C/20;a[d+"P"][0]=C/180;a[d+"Chemical"][0]=39e6*C;a[d+"H"][0]=1.5*C*CP*20;a[m+"C"][0]=C;a[m+"WE"][0]=3*C*(1-1.5e-13);a[m+"OReference"][0]=-OX*C*(1-3e-13);a[m+"Chemical"][0]=66.8e6*C;a[m+"H"][0]=3*C*CP*20;}for(const p of ["lakeBed","waterDetritus"]){for(const k of ["C","WE","N","P","Chemical","H"])a[p+k][0]=0;}}});
 const before=names.map(p=>w.f[p+"MethaneC"][0]);for(let t=0;t<5;t++){w.lake.organic(86400);w.lake.subsurfaceOrganic(86400);check(w);}for(const [i,p] of names.entries()){assert(w.f[p+"MethaneC"][0]<before[i],p);assert(w.f[p+"MethaneWE"][0]>=0&&w.f[p+"MethaneOReference"][0]<=0,p);}
});

// Counter-directed physical fluxes must be independently balanced, even when
// net changes are three orders smaller than either gross phosphorus transfer.
test("nearly cancelling sediment settling and resuspension conserve phosphorus without relaxing the reaction audit",()=>{
 const i=2,dt=10,bedP=.00010002000000000001,detritusP=.00020295459244078958;
 const w=setup({T:20,mutate:a=>{
  for(const p of ["lakeBed","waterDetritus"])for(const [suffix,value] of Object.entries({C:.012,WE:.018,N:.001,P:p==="lakeBed"?bedP:detritusP,Chemical:468000,H:.018*4186*20}))a[p+suffix][i]=value;
 }});
 w.terrain.surfaceShearPa=new Float64Array(6);w.terrain.surfaceShearPa[i]=5;
 const f=w.f,settle=-Math.expm1(-dt*.00004/.1),hydro=-Math.expm1(-dt/86400*.07),resusp=-Math.expm1(-dt*.00002*(5/.12-1)),bury=-Math.expm1(-dt/(365*86400)*.20),release=-Math.expm1(-dt/86400*.04);
 const before=Object.fromEntries(["waterDetritusP","lakeBedP","lakeBuriedP","waterDOCP","waterP"].map(k=>[k,f[k][i]]));
 w.lake.organic(dt,{windSpeed:0});
 const expected={waterDetritusP:detritusP-detritusP*settle-detritusP*hydro+bedP*resusp,lakeBedP:bedP+detritusP*settle-bedP*(resusp+bury+release),lakeBuriedP:before.lakeBuriedP+bedP*bury};
 for(const [k,v] of Object.entries(expected))assert(Math.abs(f[k][i]-v)<=8*Number.EPSILON*Math.abs(v),k);
 const p0=Object.values(before).reduce((a,b)=>a+b,0),p1=Object.keys(before).reduce((a,k)=>a+f[k][i],0);
 assert(Math.abs(p1-p0)<=8*Number.EPSILON*p0);check(w);
});

test("reusing diagnostics in the same verified snapshot is numerically identical",()=>{
 const w=setup({T:24,deepT:8});w.lake.step(120,{windSpeed:3});
 const original=w.lake.summary(),samples=new Map([[0,w.lake.sample(0)],[1,w.lake.sample(1)]]);
 assert.deepEqual(w.lake.summary(samples),original);
 assert.deepEqual(w.lake.summary(new Map()),original);
 check(w);
});
