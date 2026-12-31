// Independent thermodynamic condensation, cloud evaporation and precipitation
// proposals on immutable atmospheric columns. All amounts are Float64 and the
// original bounded roots (32, 24, 28 iterations respectively) are unchanged.
import {saturationKg,THERMO} from "./island-column.js?v=0.0.3.0";
export function cloudProposalChunk(kind,f,{dt,airVolume,area,scalar}){
 const {water:CP,ice:CI,dryAir:CA,vapor:CV,fusion:LF,vaporization:LV}=THERMO;
 const n=f.vapor.length,mass=new Float64Array(n),energy=new Float64Array(n),secondMass=new Float64Array(n);
 const val=(key,i,d)=>{const q=f[key]===undefined?(scalar[key]===undefined?d:scalar[key]):f[key][i];if(!Number.isFinite(q))throw Error("Nonfinite forcing "+key);return q;},
  dryMass=i=>f.dryAir[i]+f.co2C[i]+f.co2O[i]+f.o2[i],
  airTemp=i=>(f.airH[i]-LV*f.vapor[i])/(CA*dryMass(i)+CV*f.vapor[i]);
 if(kind==="cloud-condense"){
  const frozen=new Uint8Array(n);
  for(let i=0;i<n;i++){
   const T=airTemp(i),v=f.vapor[i],excess=v-saturationKg(T,airVolume),height=val("cloudHeight",i,0),lift=val("cloudLift",i,0),cloudT=height>0?Math.max(-60,T-.0065*height):T,cloudSpecific=cloudT<0?CI*cloudT-LF:CP*cloudT;let ground=0;
   if(excess>0){const dry=CA*dryMass(i),H=f.airH[i];let lo=0,hi=Math.min(v,excess);for(let n=0;n<32;n++){const m=(lo+hi)*.5,t=(H-cloudSpecific*m-LV*(v-m))/(dry+CV*(v-m));if(v-m>saturationKg(t,airVolume))lo=m;else hi=m;}ground=lo*(-Math.expm1(-dt/180));}
   const lifted=height>0?Math.max(0,v-ground-saturationKg(cloudT,airVolume*Math.exp(height/8500)))*(-Math.expm1(-Math.max(0,lift)*dt/Math.max(50,height))):0,m=Math.min(v,ground+lifted);
   if(m>0){mass[i]=m;energy[i]=cloudSpecific*m;frozen[i]=cloudT<0?1:0;}
  }
  return {mass,energy,frozen};
 }
 if(kind==="cloud-evaporate"){
  const vaporMass=new Float64Array(n);
  for(let i=0;i<n;i++){
   const liquid=f.cloud[i],ice=f.cloudIce[i],m=liquid+ice;if(m<=0)continue;const T=airTemp(i),v=f.vapor[i],deficit=saturationKg(T,airVolume)-v;if(deficit<=0)continue;
   const specific=f.cloudH[i]/m,dry=CA*dryMass(i),H=f.airH[i],lift=val("cloudLift",i,0);let a=0,b=Math.min(m,deficit*(-Math.expm1(-dt/600))/(1+Math.max(0,lift)/.15));for(let j=0;j<24;j++){const q=(a+b)*.5,t=(H+specific*q-LV*(v+q))/(dry+CV*(v+q));if(v+q<=saturationKg(t,airVolume))a=q;else b=q;}
   if(a>1e-15){const q=a*(liquid/m),r=a-q;mass[i]=q;secondMass[i]=r;vaporMass[i]=a;energy[i]=specific*a;}
  }
  return {mass,secondMass,vaporMass,energy};
 }
 if(kind==="cloud-precipitate"){
  const fallenIce=new Float64Array(n),groundWater=new Float64Array(n),groundIce=new Float64Array(n),groundEnergy=new Float64Array(n),airEnergy=new Float64Array(n),fall=-Math.expm1(-dt/1200);
  for(let i=0;i<n;i++){
   const liquid=f.cloud[i],ice=f.cloudIce[i];
   if(liquid+ice>0){
    const stock=liquid+ice,limit=(!f.precipitationMaxRate&&scalar.precipitationMaxRate===undefined)?Infinity:Math.max(0,val("precipitationMaxRate",i,0))*area*dt,fallen=Math.min(stock*fall,limit),specific=f.cloudH[i]/stock,mixLiquid=liquid/stock;
    if(fallen<=1e-15)continue;
    const v=f.vapor[i],dry=CA*dryMass(i),H=f.airH[i];let lo=0,hi=fallen;
    if(v<saturationKg(airTemp(i),airVolume))for(let j=0;j<28;j++){const m=(lo+hi)*.5,T=(H+specific*m-LV*(v+m))/(dry+CV*(v+m));if(v+m<=saturationKg(T,airVolume))lo=m;else hi=m;}
    const virga=lo,ground=fallen-virga,rawL=ground*mixLiquid,rawIce=ground-rawL,meltingHeat=Math.max(LF,-specific),warm=airTemp(i),melt=warm>0?Math.min(rawIce*(1-Math.exp(-warm*Math.max(1,val("cloudHeight",i,0))/160)),Math.max(0,(CA*dryMass(i)+CV*v)*warm)/meltingHeat):0,l=rawL+melt,s=rawIce-melt,h=specific*ground+melt*meltingHeat;
    mass[i]=fallen*mixLiquid;fallenIce[i]=fallen-fallen*mixLiquid;energy[i]=specific*fallen;groundWater[i]=l;groundIce[i]=s;groundEnergy[i]=h;secondMass[i]=virga;airEnergy[i]=specific*virga-melt*meltingHeat;
   }
  }
  return {mass,fallenIce,energy,groundWater,groundIce,groundEnergy,secondMass,airEnergy};
 }
 throw Error("Unknown atmospheric proposal "+kind);
}

