// Initial seasonal water conditions and conservative cover-based separation
// of soil evaporation from plant transpiration. These functions do not add
// any water or energy: allocation and all transfers remain in hydrology.
import {WORLD,SOIL_PROFILE} from "./island-core.js?v=0.1.10.1";
const C=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));

// Effective field capacity estimates by representative horizon, used ONLY
// for spring initialization, not to introduce unsupported dynamic layers.
const HORIZON_FC=Object.freeze({O:.34,A:.30,E:.23,B:.28,C:.24,R:.12});
export function springWaterProfile(c,{profile=null,edgeDistance=2.5,pondLevel=-.025}={}){
 const {rootDepthM,rootPorosity,fieldCapacity,wiltingPoint,aquiferDepthM}=SOIL_PROFILE;
 let horizonFc=fieldCapacity;
 if(Array.isArray(profile?.horizons)){
   let active=0,weight=0;
   for(const h of profile.horizons){const thick=Math.max(0,Math.min(rootDepthM,h.bottomM)-Math.max(0,h.topM));if(thick>0&&Number.isFinite(HORIZON_FC[h.code])){active+=thick*HORIZON_FC[h.code];weight+=thick;}}
   if(weight>0)horizonFc=C(active/weight,.23,.32);
 }
 // The terrain profile labels low, poorly drained/gley-prone locations
 // with the larger drainageTendency. Spring upland soil still remains below
 // field capacity; sheltered hollows and pond margins are initially wetter.
 const wetness=C(profile?.drainageTendency??c.low??0);
 const interior=C(edgeDistance/2.2),texture=C(((profile?.parentMaterial??.5)-.2)/.6),heterogeneity=C(((c.moisture??.415)-.35)/.13);
 const relativeAvailable=C(.69+.19*wetness+.09*interior+.05*(heterogeneity-.5)+.10*(horizonFc-fieldCapacity)/(fieldCapacity-wiltingPoint),.60,1.00);
 const theta=C(wiltingPoint+(fieldCapacity-wiltingPoint)*relativeAvailable,wiltingPoint,Math.min(fieldCapacity,rootPorosity));
 // Regional water-table head is an elevation field, not an arbitrary fraction
 // per column. The cutaway edge drains toward a lower external head, while
 // the basin interior begins with an appreciable seasonal saturated thickness.
 // Pond remains naturally losing where its stage exceeds the aquifer head.
 const top=c.height-rootDepthM/WORLD.lengthMeters,bottom=top-aquiferDepthM/WORLD.lengthMeters;
 const regionalHead=pondLevel-(.18+.22*(1-interior))+.035*wetness+.014*(texture-.5);
 const head=C(regionalHead,bottom,top),groundFraction=C((head-bottom)/(top-bottom));
 return {theta,moisture:theta/rootPorosity,groundFraction,head,horizonFc,wetness};
}

// Living canopy, not the optical display's grass-density exaggeration.
// Use a Beer-Lambert canopy fraction from reference shoot C, 40 m2 leaf
// area/kg-C (roughly 18 m2/kg dry foliage, carbon fraction ~0.45).
// Moss presents flatter, lower-SLA living cover. Additional cover represents
// actual live woody/herb leaf biomass over this cell's root footprint.
export function rootCoverFraction(c,additional=0){
 const areaM2=WORLD.fieldArea*WORLD.lengthMeters**2,carbonScale=WORLD.massKg/areaM2;
 const grassLai=Math.max(0,c.grassShoot||0)*carbonScale*40;
 const grass=1-Math.exp(-.55*grassLai),moss=1-Math.exp(-.65*Math.max(0,c.mossC||0)*carbonScale*18);
 const living=1-(1-grass)*(1-moss)*(1-C(additional||0));
 return C(living*(1-.92*C(c.snow||0))*(1-.75*C(c.water||0)));
}

// FAO-56 dual-coefficient principle (Ch. 7): exposed soil and living canopy
// compete for one finite weather/energy-limited ET envelope. This reduced
// partition is not a complete FAO56 daily Penman-Monteith crop calculation.
// Water stress and plant-specific demand remain in the living root demand and transpire().
export function evapotranspirationPartition(potentialVolume,cover){
 if(!Number.isFinite(potentialVolume)||potentialVolume<0||!Number.isFinite(cover))throw Error("Invalid evapotranspiration envelope");
 const canopy=C(cover),rootBudget=potentialVolume*canopy,soilBudget=potentialVolume-rootBudget;
 return {cover:canopy,rootBudget,soilBudget};
}

// Pond-bed proxy water remains a finite stored pool. Under an actual pond
// surface it cannot evaporate independently through the overlying water;
// only an exposed bed may use a land-surface ET envelope.
export function landEvaporationEnvelope(potentialVolume,c,pondLevel,pondWater){
 if(!Number.isFinite(potentialVolume)||potentialVolume<0)throw Error("Invalid evaporation envelope");
 return c.pondCell&&pondWater>1e-12&&c.height<pondLevel?0:potentialVolume;
}
