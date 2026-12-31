// Geometry-derived gravitational stores for every represented mobile medium.
// Height datum is the regional terrain datum, not arbitrary per-layer zeros.
// Potential changes are work: boundary mass carries height energy, internal
// vertical phase/biochemical transfers exchange with an explicit heat node.
// Hydrostatic free-surface and unconfined-aquifer potential use integrated head.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=control-1";
import {aquaticMass,soilBioticMass} from "./island-regional-foodweb.js?v=control-1";
export const GRAVITY=9.81;
const RHO=1000;
export const GRAVITY_FIELDS=Object.freeze(["surface","root","vadose","aquifer","pool","air","cloud","plant","litter","mineral","roof","aquatic","microbe"].map(p=>({name:p+"G",group:"energy",nonnegative:false})));
const massSpecies=["dryAir","o2","co2C","co2O","vapor"];
export function geometryPotential(elevation,area,airDepth,{aquiferYield=.24,cloudHeight=800,roofHeight=null}={}){
 if(!Number.isFinite(area)||area<=0||!Number.isFinite(airDepth)||airDepth<=0||!(aquiferYield>0&&aquiferYield<=1)||!(cloudHeight>=airDepth/2)||!elevation?.length||Array.from(elevation).some(v=>!Number.isFinite(v)))throw Error("Invalid gravitational geometry");
 const medium=["surface","root","vadose","aquifer","pool","air","cloud","plant","litter","mineral","roof","aquatic","microbe"],at=(f,k,i)=>f[k]?.[i]??0;
 const water=(f,p,i)=>at(f,p+"Water",i)+at(f,p+"Ice",i),surfaceU=(m,z,A=area)=>GRAVITY*m*(z+m/(2*RHO*A));
 function value(f,i,p){const z=elevation[i];
  if(p==="surface"||p==="pool")return surfaceU(water(f,p,i),z);
  if(p==="root")return GRAVITY*water(f,p,i)*(z-.30);
  if(p==="vadose")return GRAVITY*water(f,p,i)*(z-1);
  if(p==="aquifer")return surfaceU(water(f,p,i),z-3,area*aquiferYield);
  if(p==="air"){let m=0;for(const k of massSpecies)m+=at(f,k,i);return GRAVITY*m*(z+airDepth/2);}
  if(p==="cloud")return GRAVITY*(at(f,"cloud",i)+at(f,"cloudIce",i))*(z+cloudHeight);
  if(p==="plant"||p==="litter")return GRAVITY*(at(f,p+"C",i)+at(f,p+"WE",i)+at(f,p+"N",i)+at(f,p+"P",i))*(z+(p==="plant"?.35:0));
  if(p==="aquatic")return GRAVITY*aquaticMass(f,i)*(z+water(f,"surface",i)/(2*RHO*area));
  if(p==="microbe")return GRAVITY*soilBioticMass(f,i)*(z-.15);
  if(p==="roof")return GRAVITY*water(f,p,i)*(z+(roofHeight?.[i]??0));
  if(p==="mineral")return GRAVITY*(at(f,"mineralN",i)+at(f,"mineralP",i))*(z-.3);
  throw Error("Unknown gravity medium");
 }
 function values(f,i){return medium.map(p=>value(f,i,p));}
 function initial(fields){const out=Object.fromEntries(medium.map(p=>[p+"G",new Float64Array(elevation.length)]));for(let i=0;i<elevation.length;i++){const v=values(fields,i);for(let j=0;j<medium.length;j++)out[medium[j]+"G"][i]=v[j];}return out;}
 return {elevation,area,airDepth,aquiferYield,cloudHeight,medium,value,values,initial,surfaceU};
}
export function createTerrainEnergy({geometry,ledger,schema}){
 const f=ledger.fields,count=geometry.elevation.length,k=Object.fromEntries(schema.map((s,i)=>[s.name,i])),batch=createFluxBatch(schema.length,Math.max(64,count),Math.max(128,count*4)),keys=[],q=[];
 function commit(){if(batch.view().size)ledger.stepBatch(batch);batch.reset();}
 // A derived potential delta is independent of the energy ledger residual.
 // When passive=true, the proposed transport is rejected if it would
 // require unresolved uphill work. Other processes (evaporation, moist air
 // pressure lifting, molecular/biological transport) explicitly exchange
 // this work with the corresponding internal enthalpy node.
 function reconcile({boundary=false,heat="airH",passive=false,only=null,cells=null}={}){
  let maxRise=0,netWork=0;
  const media=only??geometry.medium,fieldNames=media.map(p=>p+"G");
   for(let ii=0;ii<(cells?.length??count);ii++){const i=cells?cells[ii]:ii;keys.length=q.length=0;let d=0,norm=0;
   for(let j=0;j<media.length;j++){const p=media[j],name=fieldNames[j],v=geometry.value(f,i,p),change=v-f[name][i];norm+=Math.max(Math.abs(v),Math.abs(f[name][i]));if(change){keys.push(k[name]);q.push(change);d+=change;}}
   if(!keys.length)continue;const tol=1e-10*Math.max(1,norm);if(passive&&d>tol)throw Error("Passive water route would require uphill work "+d);
   maxRise=Math.max(maxRise,d);netWork+=d;
   if(boundary)batch.add(BOUNDARY,i,keys,q,"advective-gravity-boundary");
   else{keys.push(k[heat]);q.push(-d);batch.add(i,i,keys,q);}
  }
  commit();return {netWork,maxRise};
 }
 function maxError(){let max=0;for(let i=0;i<count;i++){const v=geometry.values(f,i);for(let j=0;j<v.length;j++)max=Math.max(max,Math.abs(v[j]-f[geometry.medium[j]+"G"][i]));}return max;}
 return {geometry,reconcile,maxError};
}
