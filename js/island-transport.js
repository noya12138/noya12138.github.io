import {WORLD,VELOCITY_TO_MS,TRANSPORT_DT,CALENDAR_RATE,SOIL_PROFILE} from "./island-core.js?v=worker-1";
import {ENV,sensibleFlux,soilRoughness,manningFlow} from "./island-environment.js?v=worker-1";
import {pairFlux} from "./island-control-volume.js?v=control-1";
import {compensatedAdd,emptyCorrection,restoreCorrection,stableSum} from "./island-numerics.js?v=precision-7";
// Conservative surface transfers and a reduced-order land heat budget.
// Heat in J relative to 0 C; coefficients are accelerated effective rates,
// not a calibrated weather/soil model. External reservoirs are explicit.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const FUSION=334e6, VAPORIZATION=2.45e9; // J / m3 water equivalent
// Representative dry matrix and explicit variable pore/surface water sensible heat.
// All volumes retain the prior reference basis (geometric pore-volume calibration
// is a distinct task). The saturation reservoir shares the root thermal node.
const cellM2=WORLD.fieldArea*WORLD.lengthMeters**2, conversion=CALENDAR_RATE/WORLD.thermalJ;
export const WATER_CP=4.186e6,ICE_CP=1.93e6;
export const SOIL_THERMAL=Object.freeze({surfaceDepthM:.15,rootDepthM:SOIL_PROFILE.rootDepthM,volumetricHeatCapacity:1.2e6,snowConductivity:.25,poreFreezingC:-.5,boundLiquidFraction:.05});
const {surfaceDepthM:zs,rootDepthM:zd,volumetricHeatCapacity:cv}=SOIL_THERMAL;
const Cs=cellM2*zs*cv/WORLD.thermalJ,Cd=cellM2*zd*cv/WORLD.thermalJ;
export const landHeatCapacity=Object.freeze({surface:Cs,root:Cd});
export const soilLiquid=c=>Math.max(0,(c.soilV||0)-(c.soilIceV||0));
export const groundLiquid=c=>Math.max(0,(c.groundV||0)-(c.groundIceV||0));
export const vadoseLiquid=c=>Math.max(0,(c.vadoseV||0)-(c.vadoseIceV||0));
export const unfrozenFraction=c=>(c.soilV||0)>0?soilLiquid(c)/c.soilV:1;
const surfaceIce=c=>(c.snowV||0)+(c.iceV||0),rootIce=c=>(c.soilIceV||0)+(c.groundIceV||0)+(c.vadoseIceV||0);
export const surfaceCapacity=c=>Cs+WATER_CP*(c.surfaceV||0)+ICE_CP*surfaceIce(c);
export const rootCapacity=c=>Cd+WATER_CP*(soilLiquid(c)+groundLiquid(c)+vadoseLiquid(c))+ICE_CP*rootIce(c);
export const landEnthalpy=c=>surfaceCapacity(c)*c.surfaceTemp+rootCapacity(c)*c.soilTemp-FUSION*(surfaceIce(c)+rootIce(c));
const conductivity=wet=>.35+1.15*clamp(wet,0,1);
export function rootConductance(c){
 const depth=Math.max(0,c.snowV||0)/WORLD.fieldArea*WORLD.lengthMeters/.25;
 return cellM2*conversion/((zs+zd)/2/conductivity(c.moisture||0)+depth/SOIL_THERMAL.snowConductivity);
}
// A mass transfer carries donor sensible heat and, in the solid phase, latent
// enthalpy relative to liquid water at zero Celsius. Debits leave donor T
// unchanged. Credits mix exactly, without requiring a separate heat-source hack.
export function changeLandWater(c,key,delta,donorTemp){
 if(!delta)return 0;
 const old=c[key]||0,next=old+delta;
 if(!Number.isFinite(delta)||!Number.isFinite(next)||next< -1e-12)throw Error("Invalid water transfer "+key);
 const root=key==="soilV"||key==="groundV"||key==="vadoseV",frozen=key==="snowV"||key==="iceV",tempKey=root?"soilTemp":"surfaceTemp",cap=root?rootCapacity:surfaceCapacity,cp=frozen?ICE_CP:WATER_CP;
 if(c.pondCell||!Number.isFinite(c[tempKey])){c[key]=Math.max(0,next);return 0;}
 const t=c[tempKey],source=delta<0?t:(donorTemp??t);
 if(!Number.isFinite(source))throw Error("Invalid water source temperature");
 const actual=Math.max(0,next)-old,sensible=cp*actual*source,energy=cap(c)*t+sensible;
 c[key]=Math.max(0,next);c[tempKey]=energy/cap(c);
 const h=sensible-(frozen?FUSION*actual:0);
 c.advectivePending=(c.advectivePending||0)+h;
 return h;
}
// At phase equilibrium the enthalpy at freezing temperature is linear in
// ice volume. Solve directly; a dry reservoir simply retains sensible heat.
function phaseEquilibrium(t,capacity,oldIce,maxIce,freezeAt){
 const h=capacity*t-FUSION*oldIce;
 const liquidCapacity=capacity+(WATER_CP-ICE_CP)*oldIce;
 const ice=clamp((liquidCapacity*freezeAt-h)/(FUSION+(WATER_CP-ICE_CP)*freezeAt),0,maxIce);
 const newCapacity=liquidCapacity-(WATER_CP-ICE_CP)*ice;
 return {ice,temperature:(h+FUSION*ice)/newCapacity};
}
export function equilibrateSurfacePhase(c){
 const old=surfaceIce(c),total=old+(c.surfaceV||0);
 const e=phaseEquilibrium(c.surfaceTemp,surfaceCapacity(c),old,total,0);
 const snow=Math.min(c.snowV||0,e.ice);
 c.surfaceV=total-e.ice;c.snowV=snow;c.iceV=e.ice-snow;c.surfaceTemp=e.temperature;
 return FUSION*(e.ice-old);
}
export function equilibratePorePhase(c){
 const old=rootIce(c),soil=c.soilV||0,ground=c.groundV||0,vadose=c.vadoseV||0,oldSoil=c.soilIceV||0,oldVadose=c.vadoseIceV||0;
 const soilMax=Math.max(oldSoil,soil*(1-SOIL_THERMAL.boundLiquidFraction)),vadoseMax=Math.max(oldVadose,vadose*(1-SOIL_THERMAL.boundLiquidFraction)),max=soilMax+ground+vadoseMax;
 const e=phaseEquilibrium(c.soilTemp,rootCapacity(c),old,max,SOIL_THERMAL.poreFreezingC);
 // Treat the root and adjoining saturated store as one effective thermal node;
 // allocate phase changes by available pore water, not by order of cells.
 const d=e.ice-old;
 if(d>=0){const available=max-old;c.soilIceV=Math.min(soilMax,oldSoil+(available>0?d*(soilMax-oldSoil)/available:0));}
 else c.soilIceV=old>0?oldSoil*(e.ice/old):0;
 const vIce=d>=0?oldVadose+(max>old?d*(vadoseMax-oldVadose)/(max-old):0):old>0?oldVadose*e.ice/old:0;
 c.vadoseIceV=Math.max(0,Math.min(vadose,vadoseMax,e.ice-c.soilIceV,vIce));c.groundIceV=Math.min(ground,Math.max(0,e.ice-c.soilIceV-c.vadoseIceV));
 c.soilTemp=e.temperature;
 return FUSION*d;
}
const keys=["air","solar","longwave","building","intervention","latent","advection"];
const canopyKeys=["solar","longwave","latent","sensible"];
export function createLandHeat(cells){
  const land=cells.filter(c=>!c.pondCell),indices=new Map(land.map((c,i)=>[c,i]));
  const edges=[];for(let i=0;i<land.length;i++)for(const n of land[i].neighbors){const j=indices.get(n);if(j!==undefined&&j>i)edges.push([i,j]);}
  const total=()=>land.reduce((s,c)=>s+landEnthalpy(c),0);
  const pending=()=>stableSum(land.map(c=>c.advectivePending||0));
  let initial=0,exchange={},peakError=0,capacityRebase=0,correction=emptyCorrection(keys),canopy={},canopyCorrection=emptyCorrection(canopyKeys);
  function reset(fromSavedAir=false){
    for(const c of cells){const t=fromSavedAir?c.temp:13;c.surfaceTemp=t;c.soilTemp=t;c.latentPending=0;c.canopyLatentPending=c.canopySolarPending=c.canopyLongwavePending=0;c.advectivePending=0;c.soilIceV=0;c.groundIceV=0;c.vadoseIceV=0;}
    initial=total();exchange=Object.fromEntries(keys.map(k=>[k,0]));correction=emptyCorrection(keys);canopy=Object.fromEntries(canopyKeys.map(k=>[k,0]));canopyCorrection=emptyCorrection(canopyKeys);peakError=0;capacityRebase=0;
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
      let solar=physical?dt*ENV.referenceThermalFlux*c.shortwaveWm2:dt*165000*c.sun*(1-.70*c.snow);
      let longwave=physical?dt*ENV.referenceThermalFlux*c.longwaveWm2:-dt*(11000+22000*(1-c.sun))*(1-.55*c.airCloud);
      // Zero-storage canopy energy balance for the completed field interval.
      // Radiation assigned to the canopy and actual transpiration are paired
      // with sensible exchange, so none of this energy heats/cools the soil.
      const cs=c.canopySolarPending||0,cl=c.canopyLongwavePending||0,ct=c.canopyLatentPending||0,ch=cs+cl-ct;
      for(const [k,q] of Object.entries({solar:cs,longwave:cl,latent:ct,sensible:ch}))compensatedAdd(canopy,canopyCorrection,k,q);
      solar+=cs;longwave+=cl;air-=ch;c.canopyLatentPending=0;c.canopySolarPending=dt*ENV.referenceThermalFlux*(c.canopyShortwaveWm2||0);c.canopyLongwavePending=dt*ENV.referenceThermalFlux*(c.canopyLongwaveWm2||0);
      if(physical)c.airSensiblePending=(c.airSensiblePending||0)-air;
      const building=dt*ENV.referenceThermalFlux*12*(c.buildingHeat||0);
      const intervention=dt*ENV.referenceThermalFlux*12*(c.thermal||0);
      const latent=(c.latentPending||0)-ct;c.latentPending=0;
      const flux={air,solar,longwave,building,intervention,latent};
      for(const [k,q] of Object.entries(flux)){ds[i]+=q;compensatedAdd(exchange,correction,k,q);}
      compensatedAdd(exchange,correction,"advection",c.advectivePending||0);c.advectivePending=0;
    }
    for(const [i,j] of edges){
      const a=land[i],b=land[j],wet=(a.moisture+b.moisture)/2,insulation=1-.5*Math.max(a.snow,b.snow);
      const k=conductivity(wet)*conversion;const q=dt*k*zs*insulation*(a.surfaceTemp-b.surfaceTemp);
      pairFlux(ds,i,j,q);
      const qd=dt*k*zd*(a.soilTemp-b.soilTemp);
      pairFlux(dd,i,j,qd);
    }
    for(let i=0;i<land.length;i++){const c=land[i];c.surfaceTemp+=ds[i]/surfaceCapacity(c);c.soilTemp+=dd[i]/rootCapacity(c);equilibrateSurfacePhase(c);equilibratePorePhase(c);}
    for(const c of cells)if(c.pondCell){c.surfaceTemp=c.temp;c.soilTemp=c.temp;c.latentPending=0;}
    peakError=Math.max(peakError,Math.abs(total()-initial-stableSum(keys.map(k=>exchange[k]))));
  }
  function stats(){const energy=total(),advective=pending(),net=stableSum([...keys.map(k=>exchange[k]),advective]),n=Math.max(1,land.length);return {energy,initial,net,capacityRebase,canopy:{...canopy,error:stableSum([canopy.solar,canopy.longwave,-canopy.latent,-canopy.sensible]),pendingLatent:stableSum(land.map(c=>c.canopyLatentPending||0))},exchange:{...exchange,advection:exchange.advection+advective},error:energy-initial-net,peakError,surfaceTemp:land.reduce((s,c)=>s+c.surfaceTemp,0)/n,soilTemp:land.reduce((s,c)=>s+c.soilTemp,0)/n};}
  function saveState(){return {model:3,initial,capacityRebase,exchange:{...exchange},peakError,compensation:{...correction},canopy:{...canopy},canopyCompensation:{...canopyCorrection}};}
  function restoreState(s){
   if(!s||!Number.isFinite(s.initial)||!Number.isFinite(s.peakError)||s.peakError<0||keys.filter(k=>k!=="advection"||s.model===3).some(k=>!Number.isFinite(s.exchange?.[k])))throw Error("Invalid land heat ledger");
   if(s.model!==undefined&&s.model!==2&&s.model!==3)throw Error("Unknown land thermal model");
   for(const c of cells){if(![c.surfaceTemp,c.soilTemp,c.latentPending].every(Number.isFinite))throw Error("Invalid land heat field");for(const k of ["canopyLatentPending","canopySolarPending","canopyLongwavePending"])if(c[k]!==undefined&&!Number.isFinite(c[k]))throw Error("Invalid canopy energy pending");
    if(s.model!==3){c.soilIceV=c.groundIceV=c.vadoseIceV=c.advectivePending=0;}
    else {
      // Older SI -> reference conversion could overdraw an almost empty
      // liquid store by one floating-point ULP and leave the paired ice
      // equally negative at phase equilibrium. Recognize only that exact
      // signature below 1e-20 reference volume, preserving the combined
      // root/ground water and ice; reject non-roundoff corruption.
      if(c.groundV<0&&c.groundV>=-1e-20&&c.groundIceV===c.groundV&&c.soilIceV>=-c.groundV&&c.soilV>=-c.groundV){c.soilV+=c.groundV;c.soilIceV+=c.groundIceV;c.groundV=c.groundIceV=0;}
      if(![c.soilIceV,c.groundIceV,c.advectivePending].every(Number.isFinite)||c.soilIceV<0||c.soilIceV>(c.soilV||0)+1e-12||c.groundIceV<0||c.groundIceV>(c.groundV||0)+1e-12)throw Error("Invalid pore phase state");
    }
   }
   const legacy=s.model!==3,oldSurface=s.model===2?21600:450000,oldRoot=s.model===2?86400:900000;
   const delta=legacy?total()-land.reduce((sum,c)=>sum+oldSurface*c.surfaceTemp+oldRoot*c.soilTemp,0):0;
   capacityRebase=(s.capacityRebase??0)+delta;
   if(!Number.isFinite(capacityRebase))throw Error("Invalid land thermal rebase");
   initial=s.initial+delta;exchange=Object.fromEntries(keys.map(k=>[k,s.exchange[k]??0]));peakError=s.peakError;correction=restoreCorrection(s.compensation?{advection:0,...s.compensation}:undefined,keys);canopy=Object.fromEntries(canopyKeys.map(k=>[k,s.canopy?.[k]??0]));if(!canopyKeys.every(k=>Number.isFinite(canopy[k])))throw Error("Invalid canopy energy ledger");canopyCorrection=restoreCorrection(s.canopyCompensation,canopyKeys);
  }
  return {step,stats,saveState,restoreState,reset};
}
// Donor-limited simultaneous fluxes from hydraulic head. No grid traversal
// order decides where newly received water flows within one substep.
export function surfaceFluxPlan(cells,{dt,area,pondLevel,edgeDistance,spacing=WORLD.fieldSpacing}){
  if(!Number.isFinite(spacing)||spacing<=0||!Number.isFinite(area)||area<=0)throw Error("Invalid hydraulic mesh");
  const result=[],L=WORLD.lengthMeters,width=spacing*L,seconds=dt*ENV.hydraulicSecondsPerActiveSecond;
  for(const c of cells){const volume=c.surfaceV;if(volume<1e-12)continue;if(c.pondCell){result.push({src:c,targets:[{dst:c,q:volume,velocity:0,shearPa:0}],total:volume});continue;}
    const head=c.height+volume/area,depth=volume/area,rough=soilRoughness(c),targets=[];
    function route(dst,difference,face){if(difference<=1e-7)return;const slope=difference/spacing,n=dst&&!dst.pondCell?.5*(rough+soilRoughness(dst)):rough;const flow=manningFlow({depthM:depth*L,slope,widthM:width*face,roughness:n});const q=flow.discharge*seconds/WORLD.volumeM3,headLimit=area*difference*Math.min(.45,1/Math.max(c.neighbors.length+1,dst&&!dst.pondCell?dst.neighbors.length+1:1));if(q>1e-12)targets.push({dst,q,headLimit,velocity:flow.velocity,shearPa:flow.shearPa});}
    for(const n of c.neighbors)route(n,head-(n.pondCell?Math.max(n.height,pondLevel):n.height+n.surfaceV/area),1);
    if(c.neighbors.length<4&&edgeDistance(c.p)<.82&&volume>.00001)route(null,depth+.020,Math.max(1,4-c.neighbors.length));
    // Integrate dV/dt = -K*V^(5/3) over the flux interval while holding hydraulic gradients fixed.
    // The analytic donor limiter avoids one-step emptying at high Courant number.
    // Symmetric degree-aware head caps prevent a multi-face exchange from overstepping local head bounds.
    const demand=targets.reduce((s,e)=>s+e.q,0);if(demand>0){const ratio=demand/volume,drained=-Math.expm1(-1.5*Math.log1p(2*ratio/3)),scale=drained/ratio;for(const e of targets){e.q=Math.min(e.q*scale,e.headLimit);delete e.headLimit;}const total=targets.reduce((s,e)=>s+e.q,0);if(total>1e-12)result.push({src:c,targets,total});}
  }return result;
}

// A Courant-like transport constraint uses the current water head and local
// Manning velocity. Keep the former 0.10 s cap in calm conditions; subdivide
// wet, steep flow without changing the master clock or visual cadence.
// The work cap makes this a bounded reduced-order diffusive-wave solver;
// a capped interval may exceed the target Courant number, not a full SWE solver.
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
