import test from "node:test";
import assert from "node:assert/strict";
import {faceGraph} from "../js/island-control-volume.js";
import {makeColumns,COLUMN_SCHEMA,waterEnthalpy} from "../js/island-column.js";
import {createRegionalHydrology} from "../js/island-regional-hydrology.js";
import {poreHydraulicState,matricHead,mualemConductivity,greenAmptAccepted,boundedHeadFlux} from "../js/island-soil-hydraulics.js";
const cap=.43*600,OX=32/12;
function setup({surface=0,root=.10,vadose=.20,aquifer=.30,T=15,iceKg=0,pool=false,builtInitial={}}={}){
 const terrain={count:1,cellSizeM:1,elevation:[3],graph:faceGraph(1,1),porosity:new Float64Array([.43]),hydraulicK:new Float64Array([1e-5]),poolCover:new Uint8Array([pool?1:0]),biology:{plantC:new Float64Array([.1])}};
 const initial={...builtInitial};if(iceKg){initial.rootWater=new Float64Array([root*1000-iceKg]);initial.rootIce=new Float64Array([iceKg]);initial.rootH=new Float64Array([waterEnthalpy(root*1000-iceKg,iceKg,0)]);}
 const c=makeColumns({count:1,initialTemp:T,waterDepths:{surface,root,vadose,aquifer},biology:{mineralN:.01,mineralP:.001},foodWeb:true,terrainGeometry:{elevation:terrain.elevation,porosity:terrain.porosity,poolCover:terrain.poolCover},builtInitial:initial});
 const h=createRegionalHydrology({columns:c,schema:COLUMN_SCHEMA,terrain,foodWeb:true});return {c,h,f:c.ledger.fields,terrain};
}
function check(w){assert(w.c.gravity.maxError()<1e-6);assert(w.c.matric.audit().maxError<1e-7,JSON.stringify(w.c.matric.audit()));for(const [g,a] of Object.entries(w.c.ledger.audit().conserved))assert(Math.abs(a.residual)<Math.max(1e-6,Math.abs(a.initial)*1e-12),g+JSON.stringify(a));w.c.domainCheck();}
test("matric stock derivative equals the exact tabulated suction head; wetter soil has lower free energy and higher conductivity",()=>{
 const fn=liquid=>poreHydraulicState({liquid,ice:0,porosity:.43,depth:.6,conductivity:1e-5}),a=fn(85),b=fn(200);
 assert(a.pressureHeadM<b.pressureHeadM&&b.pressureHeadM<0&&a.matricEnergyJ>b.matricEnergyJ&&a.conductivityMS<b.conductivityMS);
 for(const m of [10,46,75,85,127,170,200,250]){const epsilon=.0001,derivative=(fn(m+epsilon).matricEnergyJ-fn(m-epsilon).matricEnergyJ)/(2*epsilon);assert(Math.abs(derivative-9.81*fn(m).pressureHeadM)<1e-5,JSON.stringify({m,derivative,head:fn(m).pressureHeadM}));}
 assert.equal(fn(cap).pressureHeadM,0);assert.equal(fn(cap).matricEnergyJ,0);assert.equal(mualemConductivity(0),0);assert.equal(mualemConductivity(1),1);
});
test("dry root draws actual vadose water/carbon and high water table supplies vadose via capillary head; uphill gravity uses matric free energy",()=>{
 const w=setup({root:.075,vadose:.23,aquifer:.38,builtInitial:{vadoseDIC:[.01],vadoseCO2O:[OX*.01],vadoseDissN:[.0005],aquiferDIC:[.02],aquiferCO2O:[OX*.02]}}),root=w.f.rootWater[0],aq=w.f.aquiferWater[0];
 const q=w.h.vertical(3600);console.log("Capillary budget",q);assert(q.capillaryKg>0&&w.f.rootWater[0]>root&&w.f.aquiferWater[0]<aq&&w.f.soilDIC[0]>0);assert(q.gravityWorkJ>0&&q.matricWorkJ<0&&q.dissipatedJ>=0&&Math.abs(q.dissipatedJ+q.gravityWorkJ+q.matricWorkJ)<1e-6);check(w);
});
test("wet root recharges a drier vadose and the finite Darcy packet cannot cross hydraulic equilibrium",()=>{
 const w=setup({root:.245,vadose:.16,aquifer:.15}),root=w.f.rootWater[0],q=w.h.vertical(3600);assert(q.rootRechargeKg>0&&w.f.rootWater[0]<root&&q.dissipatedJ>=0);assert(w.f.rootWater[0]+w.f.rootIce[0]<=cap+1e-8);check(w);
 const exact=boundedHeadFlux({gap:q=>10-q,conductivityMS:1,areaM2:1,distanceM:1,seconds:3600,minKg:-100,maxKg:100});assert(exact<=10&&exact>9.99999999);
});
test("Green-Ampt integrated wetting-front memory decreases infiltration at identical drive as wetting proceeds; checkpoint replays",()=>{
 const opts={capillaryDriveM:.10,conductivityMS:1e-5,seconds:60,maxM:.3},a=greenAmptAccepted({...opts,frontM:0}),b=greenAmptAccepted({...opts,frontM:.10});assert(a>b&&b>0);assert(Math.abs(a-.10*Math.log1p(a/.10)-.0006)<1e-12);
 const w=setup({surface:.08,root:.09,vadose:.13,aquifer:.18});const q1=w.h.vertical(60);assert(q1.infiltrationKg>0);const state=w.h.save();assert(state.rows.length===1&&state.rows[0][2]>0);
 const copy=setup({surface:.08,root:.09,vadose:.13,aquifer:.18});copy.c.ledger.restore(w.c.ledger.save());copy.h.restore(JSON.parse(JSON.stringify(state)));const a1=w.h.vertical(60),b1=copy.h.vertical(60);assert.deepEqual(a1,b1);assert.deepEqual(w.h.save(),copy.h.save());assert.deepEqual(w.c.ledger.save(),copy.c.ledger.save());check(w);check(copy);
});
test("ice blocks connected pores and coupled latent/matric energy phase equilibrium is exact",()=>{
 const warm=setup({surface:.05,root:.19,vadose:.23,aquifer:.35}),frozen=setup({surface:.05,root:.19,vadose:.23,aquifer:.35,iceKg:150}),q1=warm.h.vertical(60),q2=frozen.h.vertical(60);
 assert(q1.infiltrationKg>0&&q2.infiltrationKg<q1.infiltrationKg*.1,JSON.stringify({q1,q2}));check(warm);check(frozen);
 frozen.c.radiation(0,"root",500,0,7200);frozen.c.equilibrate();assert(frozen.f.rootIce[0]<150);check(frozen);
});
test("old clay lake bed caps high Green-Ampt demand with physical sediment resistance rather than fixed moisture drain",()=>{
 const land=setup({surface:.08,root:.09,vadose:.15,aquifer:.18}),bed=setup({surface:.08,root:.09,vadose:.15,aquifer:.18,pool:true}),a=land.h.vertical(60),b=bed.h.vertical(60);
 assert(a.infiltrationKg>0&&b.infiltrationKg>0&&b.infiltrationKg<a.infiltrationKg*.1,JSON.stringify({a,b}));check(land);check(bed);
});
