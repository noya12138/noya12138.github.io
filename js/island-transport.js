import {WORLD,VELOCITY_TO_MS,TRANSPORT_DT,CALENDAR_RATE} from "./island-core.js?v=thermal-10b";
import {ENV,sensibleFlux,soilRoughness,manningFlow} from "./island-environment.js?v=thermal-10b";
import {compensatedAdd,emptyCorrection,restoreCorrection,stableSum} from "./island-numerics.js?v=precision-7";
// Conservative surface transfers and a reduced-order land heat budget.
// Heat in J relative to 0 C; coefficients are accelerated effective rates,
// not a calibrated weather/soil model. External reservoirs are explicit.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const FUSION=334e6, VAPORIZATION=2.45e9; // J / m3 water equivalent
// Fixed representative loam heat capacity; the two layers have specified representative
// dimensions, not arbitrary active-clock capacities. Moisture changes conductivity.
const cellM2=WORLD.fieldArea*WORLD.lengthMeters**2, conversion=CALENDAR_RATE/WORLD.thermalJ;
export const SOIL_THERMAL=Object.freeze({surfaceDepthM:.15,rootDepthM:.60,volumetricHeatCapacity:2.0e6,snowConductivity:.25});
const {surfaceDepthM:zs,rootDepthM:zd,volumetricHeatCapacity:cv}=SOIL_THERMAL;
const Cs=cellM2*zs*cv/WORLD.thermalJ,Cd=cellM2*zd*cv/WORLD.thermalJ;
export const landHeatCapacity=Object.freeze({surface:Cs,root:Cd});
const conductivity=wet=>.35+1.15*clamp(wet,0,1);
export function rootConductance(c){
 const depth=Math.max(0,c.snowV||0)/WORLD.fieldArea*WORLD.lengthMeters/.25;
 return cellM2*conversion/((zs+zd)/2/conductivity(c.moisture||0)+depth/SOIL_THERMAL.snowConductivity);
}
// A lumped surface control volume equilibrates pure water/ice at 0 C.
// Positive return is heat released by freezing; negative return is melt heat.
// No phase transfer is possible without the corresponding sensible energy.
export function equilibrateSurfacePhase(c,capacity=Cs){
 const t=c.surfaceTemp,liquid=Math.max(0,c.surfaceV||0),snow=Math.max(0,c.snowV||0),ice=Math.max(0,c.iceV||0);
 if(t>0&&snow+ice>0){const q=Math.min(snow+ice,capacity*t/FUSION),m=Math.min(snow,q);c.snowV=snow-m;c.iceV=ice-(q-m);c.surfaceV=liquid+q;c.surfaceTemp=Math.max(0,t-q*FUSION/capacity);return -q*FUSION;}
 if(t<0&&liquid>0){const q=Math.min(liquid,-capacity*t/FUSION);c.surfaceV=liquid-q;c.iceV=ice+q;c.surfaceTemp=Math.min(0,t+q*FUSION/capacity);return q*FUSION;}
 return 0;
}
const keys=["air","solar","longwave","building","intervention","latent"];
export function createLandHeat(cells){
  const land=cells.filter(c=>!c.pondCell),indices=new Map(land.map((c,i)=>[c,i]));
  const edges=[];for(let i=0;i<land.length;i++)for(const n of land[i].neighbors){const j=indices.get(n);if(j!==undefined&&j>i)edges.push([i,j]);}
  const total=()=>land.reduce((s,c)=>s+Cs*c.surfaceTemp+Cd*c.soilTemp,0);
  let initial=0,exchange={},peakError=0,capacityRebase=0,correction=emptyCorrection(keys);
  function reset(fromSavedAir=false){
    for(const c of cells){const t=fromSavedAir?c.temp:13;c.surfaceTemp=t;c.soilTemp=t;c.latentPending=0;}
    initial=total();exchange=Object.fromEntries(keys.map(k=>[k,0]));correction=emptyCorrection(keys);peakError=0;capacityRebase=0;
  }
  reset();
  function step(dt){
    // Evaluate pairwise conductive flux from the same initial state.
    const ds=new Float64Array(land.length),dd=new Float64Array(land.length);
    for(let i=0;i<land.length;i++){
      const c=land[i],t=c.surfaceTemp,d=c.soilTemp;
      const q=rootConductance(c)*(t-d)*dt;ds[i]-=q;dd[i]+=q;
      const physical=Number.isFinite(c.shortwaveWm2)&&Number.isFinite(c.longwaveWm2),speed=Math.hypot(c.windX||0,c.windZ||0)*VELOCITY_TO_MS;
      let air=physical?dt*ENV.referenceThermalFlux*sensibleFlux(c.airTemp,t,speed):(c.airTemp-t)*(57000+54000*c.wind)*dt;
      const solar=physical?dt*ENV.referenceThermalFlux*c.shortwaveWm2:dt*165000*c.sun*(1-.70*c.snow);
      const longwave=physical?dt*ENV.referenceThermalFlux*c.longwaveWm2:-dt*(11000+22000*(1-c.sun))*(1-.55*c.airCloud);
      // Canopy interception: the turf absorbs a portion of shortwave and
      // exchanges heat with the atmosphere rather than the soil. Carry the
      // energy through the paired air/land ledger (not lost radiation).
      if(physical){const cover=clamp((c.grassShoot||0)/.008,0,1)*(1-clamp(c.snow||0,0,1));air-=Math.max(0,solar)*.55*cover;c.airSensiblePending=(c.airSensiblePending||0)-air;}
      const building=dt*ENV.referenceThermalFlux*12*(c.buildingHeat||0);
      const intervention=dt*ENV.referenceThermalFlux*12*(c.thermal||0);
      const latent=c.latentPending||0;c.latentPending=0;
      const flux={air,solar,longwave,building,intervention,latent};
      for(const k of keys){ds[i]+=flux[k];compensatedAdd(exchange,correction,k,flux[k]);}
    }
    for(const [i,j] of edges){
      const a=land[i],b=land[j],wet=(a.moisture+b.moisture)/2,insulation=1-.5*Math.max(a.snow,b.snow);
      const k=conductivity(wet)*conversion;const q=dt*k*zs*insulation*(a.surfaceTemp-b.surfaceTemp);
      ds[i]-=q;ds[j]+=q;
      const qd=dt*k*zd*(a.soilTemp-b.soilTemp);
      dd[i]-=qd;dd[j]+=qd;
    }
    for(let i=0;i<land.length;i++){land[i].surfaceTemp+=ds[i]/Cs;land[i].soilTemp+=dd[i]/Cd;const phase=equilibrateSurfacePhase(land[i]);if(phase)compensatedAdd(exchange,correction,"latent",phase);}
    for(const c of cells)if(c.pondCell){c.surfaceTemp=c.temp;c.soilTemp=c.temp;c.latentPending=0;}
    peakError=Math.max(peakError,Math.abs(total()-initial-stableSum(keys.map(k=>exchange[k]))));
  }
  function stats(){const energy=total(),net=stableSum(keys.map(k=>exchange[k])),n=Math.max(1,land.length);return {energy,initial,net,capacityRebase,exchange:{...exchange},error:energy-initial-net,peakError,surfaceTemp:land.reduce((s,c)=>s+c.surfaceTemp,0)/n,soilTemp:land.reduce((s,c)=>s+c.soilTemp,0)/n};}
  function saveState(){return {model:2,initial,capacityRebase,exchange:{...exchange},peakError,compensation:{...correction}};}
  function restoreState(s){if(!s||!Number.isFinite(s.initial)||!Number.isFinite(s.peakError)||s.peakError<0||keys.some(k=>!Number.isFinite(s.exchange?.[k])))throw Error("Invalid land heat ledger");for(const c of cells)if(![c.surfaceTemp,c.soilTemp,c.latentPending].every(Number.isFinite))throw Error("Invalid land heat field");if(s.model!==undefined&&s.model!==2)throw Error("Unknown land thermal model");
   const legacy=s.model===undefined;capacityRebase=legacy?total()-land.reduce((sum,c)=>sum+450000*c.surfaceTemp+900000*c.soilTemp,0):s.capacityRebase;
   if(!Number.isFinite(capacityRebase))throw Error("Invalid land thermal rebase");
   initial=s.initial+(legacy?capacityRebase:0);exchange={...s.exchange};peakError=s.peakError;correction=restoreCorrection(s.compensation,keys);}
  return {step,stats,saveState,restoreState,reset};
}
// Donor-limited simultaneous fluxes from hydraulic head. No grid traversal
// order decides where newly received water flows within one substep.
export function surfaceFluxPlan(cells,{dt,area,pondLevel,edgeDistance,spacing=WORLD.fieldSpacing}){
  if(!Number.isFinite(spacing)||spacing<=0||!Number.isFinite(area)||area<=0)throw Error("Invalid hydraulic mesh");
  const result=[],L=WORLD.lengthMeters,width=spacing*L,seconds=dt*ENV.hydraulicSecondsPerActiveSecond;
  for(const c of cells){const volume=c.surfaceV;if(volume<1e-12)continue;if(c.pondCell){result.push({src:c,targets:[{dst:c,q:volume,velocity:0,shearPa:0}],total:volume});continue;}
    const head=c.height+volume/area,depth=volume/area,rough=soilRoughness(c),targets=[];
    function route(dst,difference,face){if(difference<=1e-7)return;const slope=difference/spacing,n=dst&&!dst.pondCell?.5*(rough+soilRoughness(dst)):rough;const flow=manningFlow({depthM:depth*L,slope,widthM:width*face,roughness:n});const q=flow.discharge*seconds/WORLD.volumeM3,headLimit=area*difference*(dst&&!dst.pondCell?.45:.85);if(q>1e-12)targets.push({dst,q,headLimit,velocity:flow.velocity,shearPa:flow.shearPa});}
    for(const n of c.neighbors)route(n,head-(n.pondCell?Math.max(n.height,pondLevel):n.height+n.surfaceV/area),1);
    if(c.neighbors.length<4&&edgeDistance(c.p)<.82&&volume>.00001)route(null,depth+.020,Math.max(1,4-c.neighbors.length));
    // Integrate dV/dt = -K*V^(5/3) over the flux interval while holding hydraulic gradients fixed.
    // The analytic donor limiter avoids one-step emptying at high Courant number; head caps prevent overshoot.
    const demand=targets.reduce((s,e)=>s+e.q,0);if(demand>0){const ratio=demand/volume,drained=-Math.expm1(-1.5*Math.log1p(2*ratio/3)),scale=drained/ratio;for(const e of targets){e.q=Math.min(e.q*scale,e.headLimit);delete e.headLimit;}const total=targets.reduce((s,e)=>s+e.q,0);if(total>1e-12)result.push({src:c,targets,total});}
  }return result;
}

// A Courant-like transport constraint uses the current water head and local
// Manning velocity. Keep the former 0.10 s cap in calm conditions; subdivide
// wet, steep flow without changing the master clock or visual cadence.
export function hydraulicSubsteps(cells,{dt,area,pondLevel,edgeDistance,spacing=WORLD.fieldSpacing,maxSteps=16,targetCourant=.25}){
 let maxVelocity=0;const L=WORLD.lengthMeters;
 for(const c of cells){if(c.pondCell||c.surfaceV<1e-8)continue;
  const depth=c.surfaceV/area,head=c.height+depth;let slope=0;
  for(const n of c.neighbors){const other=n.pondCell?Math.max(n.height,pondLevel):n.height+n.surfaceV/area;slope=Math.max(slope,(head-other)/spacing);}
  if(c.neighbors.length<4&&edgeDistance(c.p)<.82&&c.surfaceV>.00001)slope=Math.max(slope,(depth+.020)/spacing);
  if(slope>0){const flow=manningFlow({depthM:depth*L,slope,widthM:spacing*L,roughness:soilRoughness(c)});maxVelocity=Math.max(maxVelocity,flow.velocity);}
 }
 const courant=maxVelocity*dt*ENV.hydraulicSecondsPerActiveSecond/(spacing*L);
 return Math.max(1,Math.min(maxSteps,Math.max(Math.ceil(dt/TRANSPORT_DT),Math.ceil(courant/targetCourant))));
}
