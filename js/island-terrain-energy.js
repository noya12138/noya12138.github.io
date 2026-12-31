// Geometry-derived gravitational stores for every represented mobile medium.
// Height datum is the regional terrain datum, not arbitrary per-layer zeros.
// Potential changes are work: boundary mass carries height energy, internal
// vertical phase/biochemical transfers exchange with an explicit heat node.
// Hydrostatic free-surface and unconfined-aquifer potential use integrated head.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.3.0";
import {aquaticMass,soilBioticMass,AQUATIC_MASS_FIELDS} from "./island-regional-foodweb.js?v=0.0.3.0";
import {LAKE_TOP_EXTRA_MASS,LAKE_DEEP_MASS,LAKE_BED_MASS,LAKE_SOIL_MASS,LAKE_VADOSE_MASS,LAKE_AQUIFER_MASS} from "./island-regional-lake.js?v=0.0.3.0";
export const GRAVITY=9.81;
const RHO=1000;
export const GRAVITY_FIELDS=Object.freeze(["surface","root","vadose","aquifer","pool","air","cloud","plant","litter","mineral","roof","aquatic","microbe","vadoseSolute","aquiferSolute"].map(p=>({name:p+"G",group:"energy",nonnegative:false})));
const massSpecies=["dryAir","o2","co2C","co2O","vapor"];
export function geometryPotential(elevation,area,airDepth,{aquiferYield=.24,cloudHeight=800,roofHeight=null}={}){
 if(!Number.isFinite(area)||area<=0||!Number.isFinite(airDepth)||airDepth<=0||!(aquiferYield>0&&aquiferYield<=1)||!(typeof cloudHeight==="number"?Number.isFinite(cloudHeight)&&cloudHeight>=airDepth/2:cloudHeight?.length===elevation?.length&&Array.from(cloudHeight).every(v=>Number.isFinite(v)&&v>=airDepth/2))||!elevation?.length||Array.from(elevation).some(v=>!Number.isFinite(v)))throw Error("Invalid gravitational geometry");
 const subsurfaceElevation=Float64Array.from(elevation),cloudHeightAt=i=>typeof cloudHeight==="number"?cloudHeight:cloudHeight[i];
 const medium=["surface","root","vadose","aquifer","pool","air","cloud","plant","litter","mineral","roof","aquatic","microbe","vadoseSolute","aquiferSolute"],at=(f,k,i)=>f[k]?.[i]??0;
 const water=(f,p,i)=>at(f,p+"Water",i)+at(f,p+"Ice",i),surfaceU=(m,z,A=area)=>GRAVITY*m*(z+m/(2*RHO*A));
 function value(f,i,p){const z=elevation[i];
  if(p==="surface")return surfaceU(water(f,p,i),z+water(f,"pool",i)/(RHO*area));
  if(p==="pool")return surfaceU(water(f,p,i),z);
  if(p==="root")return GRAVITY*water(f,p,i)*(subsurfaceElevation[i]-.30);
  if(p==="vadose")return GRAVITY*water(f,p,i)*(subsurfaceElevation[i]-1);
  if(p==="aquifer")return surfaceU(water(f,p,i),subsurfaceElevation[i]-3,area*aquiferYield);
  if(p==="air"){let m=0;for(const k of massSpecies)m+=at(f,k,i);return GRAVITY*m*(subsurfaceElevation[i]+airDepth/2);}
  if(p==="cloud")return GRAVITY*(at(f,"cloud",i)+at(f,"cloudIce",i))*(subsurfaceElevation[i]+cloudHeightAt(i));
  if(p==="plant"||p==="litter")return GRAVITY*(at(f,p+"C",i)+at(f,p+"WE",i)+at(f,p+"N",i)+at(f,p+"P",i))*(z+(p==="plant"?.35:0));
  if(p==="aquatic"){const sum=keys=>keys.reduce((v,k)=>v+at(f,k,i),0),d=water(f,"pool",i)/(RHO*area);return GRAVITY*((aquaticMass(f,i)+sum(LAKE_TOP_EXTRA_MASS))*(z+d+water(f,"surface",i)/(2*RHO*area))+sum(LAKE_DEEP_MASS)*(z+d/2)+sum(LAKE_BED_MASS)*z);}
  if(p==="microbe")return GRAVITY*(soilBioticMass(f,i)+LAKE_SOIL_MASS.reduce((v,k)=>v+at(f,k,i),0))*(subsurfaceElevation[i]-.15);
  if(p==="vadoseSolute")return GRAVITY*LAKE_VADOSE_MASS.reduce((v,k)=>v+at(f,k,i),0)*(subsurfaceElevation[i]-1);
  if(p==="aquiferSolute")return GRAVITY*LAKE_AQUIFER_MASS.reduce((v,k)=>v+at(f,k,i),0)*(subsurfaceElevation[i]-3+water(f,"aquifer",i)/(2*RHO*area*aquiferYield));
  if(p==="roof")return GRAVITY*water(f,p,i)*(z+(roofHeight?.[i]??0));
  if(p==="mineral")return GRAVITY*(at(f,"mineralN",i)+at(f,"mineralP",i))*(subsurfaceElevation[i]-.3);
  throw Error("Unknown gravity medium");
 }
 // Prebind the same extensive stocks for repeated geometry evaluation.
 // Missing fields are zero only for deliberately reduced standalone fixtures.
 function bind(f){
  const zero=new Float64Array(elevation.length),a=k=>f[k]??zero,
    pair=p=>{const w=a(p+"Water"),ice=a(p+"Ice");return i=>w[i]+ice[i];},
    sum=names=>{const arrays=names.map(a);return i=>{let m=0;for(let j=0;j<arrays.length;j++)m+=arrays[j][i];return m;};},
    tissue=p=>{const c=a(p+"C"),we=a(p+"WE"),n=a(p+"N"),ph=a(p+"P");return i=>c[i]+we[i]+n[i]+ph[i];},
    surface=pair("surface"),pool=pair("pool"),root=pair("root"),vadose=pair("vadose"),aquifer=pair("aquifer"),roof=pair("roof"),
    air=sum(massSpecies),cloud=a("cloud"),cloudIce=a("cloudIce"),plant=tissue("plant"),litter=tissue("litter"),
    aquatic=sum([...AQUATIC_MASS_FIELDS,...LAKE_TOP_EXTRA_MASS]),deepMass=sum(LAKE_DEEP_MASS),bedMass=sum(LAKE_BED_MASS),microbe=sum(["soilDIC","soilCO2O","soilO2","soilMicrobeC","soilMicrobeWE","soilMicrobeN","soilMicrobeP",...LAKE_SOIL_MASS]),vadoseMass=sum(LAKE_VADOSE_MASS),aquiferMass=sum(LAKE_AQUIFER_MASS),
    n=a("mineralN"),ph=a("mineralP");
  return {surface:i=>surfaceU(surface(i),elevation[i]+pool(i)/(RHO*area)),pool:i=>surfaceU(pool(i),elevation[i]),root:i=>GRAVITY*root(i)*(subsurfaceElevation[i]-.30),vadose:i=>GRAVITY*vadose(i)*(subsurfaceElevation[i]-1),aquifer:i=>surfaceU(aquifer(i),subsurfaceElevation[i]-3,area*aquiferYield),air:i=>GRAVITY*air(i)*(subsurfaceElevation[i]+airDepth/2),cloud:i=>GRAVITY*(cloud[i]+cloudIce[i])*(subsurfaceElevation[i]+cloudHeightAt(i)),plant:i=>GRAVITY*plant(i)*(elevation[i]+.35),litter:i=>GRAVITY*litter(i)*(elevation[i]+0),aquatic:i=>GRAVITY*(aquatic(i)*(elevation[i]+(pool(i)+surface(i)/2)/(RHO*area))+deepMass(i)*(elevation[i]+pool(i)/(2*RHO*area))+bedMass(i)*elevation[i]),microbe:i=>GRAVITY*microbe(i)*(subsurfaceElevation[i]-.15),vadoseSolute:i=>GRAVITY*vadoseMass(i)*(subsurfaceElevation[i]-1),aquiferSolute:i=>GRAVITY*aquiferMass(i)*(subsurfaceElevation[i]-3+aquifer(i)/(2*RHO*area*aquiferYield)),roof:i=>GRAVITY*roof(i)*(elevation[i]+(roofHeight?.[i]??0)),mineral:i=>GRAVITY*(n[i]+ph[i])*(subsurfaceElevation[i]-.3)};
 }
 // Independent audit keeps the original value() evaluation order, including
 // separate dissolved/material sums. Bind arrays once, rather than allocate
 // a per-cell vector and repeatedly look up string keys during every audit.
 function bindAudit(f){
  const zero=new Float64Array(elevation.length),a=k=>f[k]??zero,
   pair=p=>{const w=a(p+"Water"),ice=a(p+"Ice");return i=>w[i]+ice[i];},
   sum=names=>{const arrays=names.map(a);return i=>{let m=0;for(let j=0;j<arrays.length;j++)m+=arrays[j][i];return m;};},
   tissue=p=>{const c=a(p+"C"),we=a(p+"WE"),n=a(p+"N"),ph=a(p+"P");return i=>c[i]+we[i]+n[i]+ph[i];},
   surface=pair("surface"),pool=pair("pool"),root=pair("root"),vadose=pair("vadose"),aquifer=pair("aquifer"),roof=pair("roof"),
   air=sum(massSpecies),cloud=a("cloud"),cloudIce=a("cloudIce"),plant=tissue("plant"),litter=tissue("litter"),
   aquatic=sum(AQUATIC_MASS_FIELDS),topExtra=sum(LAKE_TOP_EXTRA_MASS),deepMass=sum(LAKE_DEEP_MASS),bedMass=sum(LAKE_BED_MASS),
   microbe=sum(["soilDIC","soilCO2O","soilO2","soilMicrobeC","soilMicrobeWE","soilMicrobeN","soilMicrobeP"]),soilExtra=sum(LAKE_SOIL_MASS),vadoseMass=sum(LAKE_VADOSE_MASS),aquiferMass=sum(LAKE_AQUIFER_MASS),n=a("mineralN"),ph=a("mineralP");
  return {surface:i=>surfaceU(surface(i),elevation[i]+pool(i)/(RHO*area)),pool:i=>surfaceU(pool(i),elevation[i]),root:i=>GRAVITY*root(i)*(subsurfaceElevation[i]-.30),vadose:i=>GRAVITY*vadose(i)*(subsurfaceElevation[i]-1),aquifer:i=>surfaceU(aquifer(i),subsurfaceElevation[i]-3,area*aquiferYield),
    air:i=>GRAVITY*air(i)*(subsurfaceElevation[i]+airDepth/2),cloud:i=>GRAVITY*(cloud[i]+cloudIce[i])*(subsurfaceElevation[i]+cloudHeightAt(i)),plant:i=>GRAVITY*plant(i)*(elevation[i]+.35),litter:i=>GRAVITY*litter(i)*(elevation[i]+0),
    aquatic:i=>{const z=elevation[i],d=pool(i)/(RHO*area);return GRAVITY*((aquatic(i)+topExtra(i))*(z+d+surface(i)/(2*RHO*area))+deepMass(i)*(z+d/2)+bedMass(i)*z);},
    microbe:i=>GRAVITY*(microbe(i)+soilExtra(i))*(subsurfaceElevation[i]-.15),vadoseSolute:i=>GRAVITY*vadoseMass(i)*(subsurfaceElevation[i]-1),aquiferSolute:i=>GRAVITY*aquiferMass(i)*(subsurfaceElevation[i]-3+aquifer(i)/(2*RHO*area*aquiferYield)),roof:i=>GRAVITY*roof(i)*(elevation[i]+(roofHeight?.[i]??0)),mineral:i=>GRAVITY*(n[i]+ph[i])*(subsurfaceElevation[i]-.3)};
 }
 function values(f,i){return medium.map(p=>value(f,i,p));}
 function initial(fields){const out=Object.fromEntries(medium.map(p=>[p+"G",new Float64Array(elevation.length)])),evaluate=bindAudit(fields),dest=medium.map(p=>out[p+"G"]),ops=medium.map(p=>evaluate[p]);for(let i=0;i<elevation.length;i++)for(let j=0;j<medium.length;j++)dest[j][i]=ops[j](i);return out;}
 return {elevation,subsurfaceElevation,area,airDepth,aquiferYield,cloudHeight,cloudHeightAt,medium,value,values,initial,surfaceU,bind,bindAudit};
}
export function createTerrainEnergy({geometry,ledger,schema}){
 const f=ledger.fields,evals=geometry.bind(f),count=geometry.elevation.length,k=Object.fromEntries(schema.map((s,i)=>[s.name,i])),batch=createFluxBatch(schema.length,Math.max(64,count),Math.max(128,count*4)),keys=[],q=[];
 function commit(){if(batch.view().size)ledger.stepBatch(batch);batch.reset();}
 // A derived potential delta is independent of the energy ledger residual.
 // When passive=true, the proposed transport is rejected if it would
 // require unresolved uphill work. Other processes (evaporation, moist air
 // pressure lifting, molecular/biological transport) explicitly exchange
 // this work with the corresponding internal enthalpy node.
 function reconcile({boundary=false,heat="airH",passive=false,only=null,cells=null}={}){
  let maxRise=0,netWork=0;
  const media=only??geometry.medium,fieldNames=media.map(p=>p+"G"),stock=fieldNames.map(n=>f[n]),idx=fieldNames.map(n=>k[n]),evaluate=media.map(p=>evals[p]);
   for(let ii=0;ii<(cells?.length??count);ii++){const i=cells?cells[ii]:ii;keys.length=q.length=0;let d=0,norm=0;
   for(let j=0;j<media.length;j++){const v=evaluate[j](i),old=stock[j][i],change=v-old;norm+=Math.max(Math.abs(v),Math.abs(old));if(change){keys.push(idx[j]);q.push(change);d+=change;}}
   if(!keys.length)continue;const tol=1e-10*Math.max(1,norm);if(passive&&d>tol)throw Error("Passive water route would require uphill work "+d);
   maxRise=Math.max(maxRise,d);netWork+=d;
   if(boundary)batch.add(BOUNDARY,i,keys,q,"advective-gravity-boundary");
   else{keys.push(k[heat]);q.push(-d);batch.add(i,i,keys,q);}
  }
  commit();return {netWork,maxRise};
 }
 const auditEvals=geometry.bindAudit(f),auditOps=geometry.medium.map(p=>auditEvals[p]),auditStocks=geometry.medium.map(p=>f[p+"G"]);
 function maxError(){let max=0;for(let i=0;i<count;i++)for(let j=0;j<auditOps.length;j++)max=Math.max(max,Math.abs(auditOps[j](i)-auditStocks[j][i]));return max;}
 return {geometry,reconcile,maxError};
}
