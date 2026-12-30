import test from "node:test";
import assert from "node:assert/strict";
import {surfaceFluxPlan,hydraulicSubsteps,createLandHeat,FUSION,VAPORIZATION} from "../js/island-transport.js";
import {createIslandWorld} from "../js/island-world.js";
import {WORLD,CALENDAR_RATE} from "../js/island-core.js";
import {ENV,manningFlow,soilRoughness} from "../js/island-environment.js";
const make=(temp=13)=>Array.from({length:3},(_,i)=>({i,j:0,p:[i*.6,0],height:.25-i*.06,surfaceV:i===0?.014:0,temp,airTemp:temp,moisture:.4,wind:.1,sun:.5,snow:0,airCloud:.2,pondCell:false,neighbors:[]}));
function connect(c){for(let i=0;i<c.length;i++)c[i].neighbors=c.filter((_,j)=>Math.abs(i-j)===1);return c;}
const params=dt=>({dt,area:.36,pondLevel:0,edgeDistance:()=>5});
function simulate(dt,reverse=false){const c=connect(make()),initial=c.reduce((s,c)=>s+c.surfaceV,0);for(let t=0;t<Math.round(1/dt);t++){const book=surfaceFluxPlan(reverse?[...c].reverse():c,params(dt*16/CALENDAR_RATE));for(const d of book){assert(d.total<=d.src.surfaceV+1e-14);d.src.surfaceV-=d.total;}for(const d of book)for(const {dst,q} of d.targets)dst.surfaceV+=q;}assert(Math.abs(c.reduce((s,c)=>s+c.surfaceV,0)-initial)<1e-12);assert(c.every(c=>c.surfaceV>=-1e-12));return c.map(c=>c.surfaceV);}
test("synchronized hydraulic flux is donor-limited, conservative and independent of traversal order",()=>{
  assert.deepEqual(simulate(.1),simulate(.1,true));
  const a=simulate(.2),b=simulate(.1),c=simulate(.05),err=(x,y)=>x.reduce((s,v,i)=>s+Math.abs(v-y[i]),0);
  assert(c[2]>0);assert(err(b,c)<err(a,c));console.log("Surface timestep refinement L1 m3",{coarse:err(a,c),refined:err(b,c)});
});
test("runoff and infiltration use the same calendar time, and fast flow remains head bounded",()=>{
  assert.equal(ENV.hydraulicSecondsPerActiveSecond,CALENDAR_RATE);
  const cell={surfaceV:.014,height:.25,pondCell:false,p:[0,0],neighbors:[]};
  const sink={surfaceV:0,height:.19,pondCell:false,p:[.6,0],neighbors:[cell]};
  cell.neighbors=[sink];
  const dt=1e-7,depth=cell.surfaceV/WORLD.fieldArea;
  const flow=manningFlow({depthM:depth*WORLD.lengthMeters,slope:(cell.height+depth-sink.height)/WORLD.fieldSpacing,widthM:WORLD.fieldSpacing*WORLD.lengthMeters,roughness:soilRoughness(cell)});
  const demand=flow.discharge*dt*CALENDAR_RATE/WORLD.volumeM3;
  const actual=surfaceFluxPlan([cell,sink],{...params(dt),area:WORLD.fieldArea})[0].total;
  const expected=cell.surfaceV*(-Math.expm1(-1.5*Math.log1p(2*demand/cell.surfaceV/3)));
  assert(Math.abs(actual-expected)/expected<1e-10);
  const central={...cell,height:0,surfaceV:.014,neighbors:[]};
  const surrounding=Array.from({length:4},(_,i)=>({...sink,height:0,neighbors:[central],p:[i,1]}));central.neighbors=surrounding;
  const cells=[central,...surrounding],total=central.surfaceV;
  assert(hydraulicSubsteps(cells,params(.2))>2);
  for(let t=0;t<80;t++){const plan=surfaceFluxPlan(cells,params(.2));const min=Math.min(...cells.map(c=>c.surfaceV)),max=Math.max(...cells.map(c=>c.surfaceV));for(const e of plan)e.src.surfaceV-=e.total;for(const e of plan)for(const {dst,q} of e.targets)dst.surfaceV+=q;
    assert(cells.every(c=>c.surfaceV>=min-1e-12&&c.surfaceV<=max+1e-12));assert(Math.abs(cells.reduce((s,c)=>s+c.surfaceV,0)-total)<1e-12);}
  assert(cells.every(c=>Math.abs(c.surfaceV-total/5)<1e-6));
});
test("paired conduction, radiation and latent heat balance without creating energy",()=>{
  const c=connect(make()),heat=createLandHeat(c);c[0].surfaceTemp=22; // reset the test ledger to this explicit initial state
  c[0].temp=22;heat.reset(true);
  c[0].airTemp=22; c[0].sun=1; c[1].sun=0;c[2].sun=0;
  const initial=heat.stats(); const before=c[1].surfaceTemp;
  c[0].latentPending=-VAPORIZATION*.00002; c[2].latentPending=FUSION*.00001;
  for(let i=0;i<50;i++)heat.step(.2);
  const s=heat.stats();assert.equal(s.exchange.latent,-VAPORIZATION*.00002+FUSION*.00001);assert(c[1].surfaceTemp!==before);
  assert(c[0].surfaceTemp>c[2].surfaceTemp);assert(c.some(v=>Math.abs(v.surfaceTemp-v.soilTemp)>.1));
  assert(Math.abs(s.energy-initial.energy-s.net)<1e-4);assert(s.peakError<1e-4);
});
test("world couples rain evaporation, freezing, soil thermal inertia, and v2 checkpoint migration",()=>{
 const w=createIslandWorld({seed:71});w.configure({season:"summer",weather:"rain",intensity:"strong",time:"day"},{immediate:true});
 let maxError=0,wetLatent=0;for(let i=0;i<450;i++){w.advance(1/30);if(i%30===0){const h=w.snapshot().ecology.landHeat;maxError=Math.max(maxError,Math.abs(h.error));wetLatent=h.exchange.latent;}}
 const warm=w.snapshot().ecology.landHeat;assert(wetLatent<0);assert(warm.surfaceTemp>warm.soilTemp);
 w.configure({season:"winter",weather:"snow",intensity:"strong",time:"night"},{immediate:true});for(let i=0;i<900;i++){w.advance(1/30);if(i%30===0)maxError=Math.max(maxError,Math.abs(w.snapshot().ecology.landHeat.error));}
 const s=w.snapshot();assert(s.ecology.landHeat.surfaceTemp<warm.surfaceTemp);assert(s.fieldCells.every(c=>[c.surfaceTemp,c.soilTemp,c.latentPending].every(Number.isFinite)));assert(Math.abs(s.ecology.waterError)<1e-8&&Math.abs(s.ecology.nError)<1e-8&&Math.abs(s.ecology.sedimentError)<1e-8);assert(maxError<.02);
 const old=w.saveState();old.version=2;for(const b of old.state.buildingState){b.roofWater+=b.wallWater;delete b.wallWater;delete b.wallIce;delete b.structure;}old.hydrology.aquatic.waterTemp=-2;delete old.thermal;for(const k of ["column","groundwater","airField"])delete old.hydrology[k];for(const c of old.field){c.surfaceV+=c.groundV;c.nMass+=c.groundN;for(const k of ["surfaceTemp","soilTemp","latentPending","buildingHeat","groundV","groundN","waterTable","airWater","airCapacity"])delete c[k];}
 const migrated=createIslandWorld({seed:71,checkpoint:old});assert.equal(migrated.saveState().version,19);assert.equal(migrated.snapshot().seconds,s.seconds);assert.deepEqual(migrated.snapshot().config,s.config);assert.equal(migrated.snapshot().ecology.landHeat.error,0);assert.equal(migrated.snapshot().ecology.waterQuality.waterTemp,0);migrated.advance(1/30);assert(Math.abs(migrated.snapshot().ecology.waterError)<1e-8);console.log("Land heat peak residual J",maxError,"winter mean",s.ecology.landHeat.surfaceTemp);
});
