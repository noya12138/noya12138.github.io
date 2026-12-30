import test from 'node:test';import assert from 'node:assert/strict';
import {WORLD,CALENDAR_RATE,CADENCE} from '../js/island-core.js';
import {naturalPrecipitationMmHr,precipitationVolumeRate,precipitationDepthMm,createCloudCycle} from '../js/island-cloud-cycle.js';
import {calendarWeather,islandCalendar,DAY_SECONDS} from '../js/island-calendar.js';
import {saturationVaporPa,solarPosition} from '../js/island-environment.js';
import {surfaceFluxPlan,hydraulicSubsteps,createLandHeat,VAPORIZATION,landHeatCapacity,rootConductance} from '../js/island-transport.js';
import {compensatedAdd,emptyCorrection,restoreCorrection,stableSum} from '../js/island-numerics.js';
const near=(a,b,t=1e-9)=>assert(Math.abs(a-b)<=t,a+' != '+b);
test('precipitation SI conversion round trips a calendar-hour water equivalent and natural rate cannot exceed reference envelope',()=>{
 for(const rate of [0,.1,2.54,7.62,16.875]){
  const volume=precipitationVolumeRate(rate)*3600/CALENDAR_RATE;
  near(precipitationDepthMm(volume,1),rate,1e-12);
 }
 for(const front of [0,.5,1]){
  const dry=naturalPrecipitationMmHr({rain:0,snow:0,cloud:.1,storm:0},front);
  const rain=naturalPrecipitationMmHr({rain:1,cloud:1,storm:0},front);
  const storm=naturalPrecipitationMmHr({rain:1,cloud:1,storm:1},front);
  assert(dry===0&&storm>rain&&rain>0&&storm<=16.875);
 }
});
test('two-year regional forcing sensitivity across four seeds has plausible liquid-equivalent upper envelope, not fabricated observations',()=>{
 const results=[];
 for(const seed of [29571,718,20261228,89]){
  for(let year=0;year<2;year++){
   let total=0,max=0,snow=0;
   for(let day=0;day<365;day++)for(let h=0;h<24;h++){
    const t=(year*365+day+h/24)*DAY_SECONDS,c=islandCalendar(t),w=calendarWeather(c,.56,seed);
    let hourly=0;
    for(let j=0;j<8;j++){const q=naturalPrecipitationMmHr(w,.5+.5*Math.sin(j*Math.PI/4-t*.24));hourly+=q/8;max=Math.max(max,q);}
    total+=hourly;snow+=hourly*w.snow/(w.rain+w.snow||1);
    assert(c.season==='winter'||w.snow===0);
   }
   assert(total>700&&total<1900,'regional potential precipitation outside broad temperate analog');
   assert(snow>0&&max<=16.875);results.push({seed,year:year+1,potentialMm:Math.round(total)});
  }
 }
 console.log('Regional cap integral (not simulated deposited rain)',results);
});
test('FAO 56 reference vapor pressures and latent heat support physical SI inputs',()=>{
 for(const [t,ref] of [[0,.6108],[10,1.228],[20,2.338],[30,4.243],[40,7.376]])assert(Math.abs(saturationVaporPa(t)/1000-ref)/ref<.008);
 near(VAPORIZATION/1000,2.45e6,1);
 const summer=solarPosition({year:2026,month:6,day:21,phase:.5}),winter=solarPosition({year:2026,month:12,day:21,phase:.5});
 near(summer.altitudeDeg,71.44,.35);near(winter.altitudeDeg,24.56,.35);
});
test('persistent compensated accumulation prevents loss of small fluxes on large histories',()=>{
 const ledger={q:1e12},correction=emptyCorrection(['q']);let naive=1e12;
 for(let i=0;i<50000;i++){compensatedAdd(ledger,correction,'q',.00001);naive+=.00001;}
 const recovered=restoreCorrection(JSON.parse(JSON.stringify(correction)),['q']);
 for(let i=0;i<50000;i++){compensatedAdd(ledger,recovered,'q',.00001);naive+=.00001;}
 near(ledger.q,1e12+1,1e-6);assert.equal(naive,1e12);assert.equal(stableSum([1e16,1,-1e16]),1);assert.deepEqual(restoreCorrection(undefined,['q']),{q:0});
});
function grid(n,dt,T=.5,adaptive=false){
 const length=4.8,h=length/n,area=h*h,cells=Array.from({length:n*n},(_,k)=>{
  const i=k%n,j=Math.floor(k/n),x=(i+.5)*h,z=(j+.5)*h;
  return {i,j,p:[x,z],height:.35-.04*x,surfaceV:area*(.004+.016*Math.exp(-((x-1.2)**2)/.5)),neighbors:[],pondCell:false};
 });
 for(const c of cells)for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const i=c.i+di,j=c.j+dj;if(i>=0&&i<n&&j>=0&&j<n)c.neighbors.push(cells[j*n+i]);}
 const mass0=cells.reduce((s,c)=>s+c.surfaceV,0);for(const c of cells)c.surfaceV*=.188/mass0;
 const center=()=>cells.reduce((s,c)=>s+c.surfaceV*c.p[0],0)/.188,cen0=center();
 const opts={area,spacing:h,pondLevel:0,edgeDistance:()=>5};let maxSub=1;
 for(let k=0;k<Math.round(T/dt);k++){
  const sub=adaptive?hydraulicSubsteps(cells,{...opts,dt}):1;maxSub=Math.max(maxSub,sub);
  for(let i=0;i<sub;i++){
   const plan=surfaceFluxPlan(cells,{...opts,dt:dt/sub});
   for(const p of plan){assert(p.src.surfaceV+1e-13>=p.total);p.src.surfaceV-=p.total;}
   for(const p of plan)for(const q of p.targets)q.dst.surfaceV+=q.q;
  }
 }
 const mass=cells.reduce((s,c)=>s+c.surfaceV,0);near(mass,.188,2e-12);
 return {n,dt,maxSub,displacement:center()-cen0,downstream:cells.filter(c=>c.p[0]>length/2).reduce((s,c)=>s+c.surfaceV,0)/mass};
}
test('same physical slope and water mass converges across 6, 3, 1.5 and 0.75 m hydraulic grids',()=>{
 const a=grid(4,.001),b=grid(8,.001),c=grid(16,.001),d=grid(32,.001);
 for(const key of ['displacement','downstream']){
  assert(Math.abs(c[key]-d[key])<Math.abs(b[key]-d[key]));
  assert(Math.abs(b[key]-d[key])<Math.abs(a[key]-d[key]));
 }
 console.log('Grid convergence', [a,b,c,d]);
});
test('hydraulic timestep convergence and adaptive wet-flow substeps improve coarse solution',()=>{
 const a=grid(8,.1,1),b=grid(8,.05,1),c=grid(8,.025,1),ref=grid(8,.003125,1),adaptive=grid(8,.2,1,true);
 const err=x=>Math.abs(x.displacement-ref.displacement);
 assert(err(c)<err(b)&&err(b)<err(a));
 assert(adaptive.maxSub>2&&err(adaptive)<err(a));
 console.log('Timestep displacement errors',{coarse:err(a),half:err(b),quarter:err(c),adaptive:err(adaptive),substeps:adaptive.maxSub});
});
test('two-layer heat integrator converges toward analytical closed-column heat transfer',()=>{
 const run=dt=>{
  const c={p:[0,0],pondCell:false,neighbors:[],moisture:.5,wind:0,temp:13,airTemp:13,surfaceTemp:23,soilTemp:13,shortwaveWm2:0,longwaveWm2:0};
  const heat=createLandHeat([c]);c.temp=13;heat.reset(true);c.surfaceTemp=23;
  // establish true initial ledger from a 23 C surface / 13 C deep boundary
  const state=heat.saveState();state.initial=landHeatCapacity.surface*23+landHeatCapacity.root*13;heat.restoreState(state);
  for(let i=0;i<Math.round(10/dt);i++){c.airTemp=c.surfaceTemp;heat.step(dt);}
  near(heat.stats().error,0,1e-6);
  return c.surfaceTemp-c.soilTemp;
 };
 const truth=10*Math.exp(-rootConductance({moisture:.5})*(1/landHeatCapacity.surface+1/landHeatCapacity.root)*10);
 const errors=[.2,.1,.05].map(dt=>Math.abs(run(dt)-truth));
 assert(errors[2]<errors[1]&&errors[1]<errors[0]&&errors[0]/errors[1]>1.8);
 console.log('Heat analytical error C',errors);
});
