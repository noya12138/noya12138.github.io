import {vaporCapacityRatio} from "./island-environment.js?v=layout-30";
import {WORLD,CALENDAR_RATE,cloudGeometry,displayCloudHeight,physicalCloudHeight} from "./island-core.js?v=layout-30";
import {FUSION,VAPORIZATION} from "./island-transport.js?v=layout-30";
// Reduced-order atmospheric circulation and cloud microphysics. The calendar
// drives boundary conditions; no weather preset deposits water directly.
// All cloud water is liquid-equivalent m³; coefficients and height are scaled.
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),lerp=(a,b,f)=>a+(b-a)*C(f);
// Reference rates are normalization/transport ceilings, not weather-preset rates.
// Both automatic and manual precipitation are constrained in calendar-time mm/h.
export const RAIN_DEPTH_PER_ACTIVE_SECOND=.0027,SNOW_DEPTH_PER_ACTIVE_SECOND=.0018;
const RAIN=WORLD.fieldArea*RAIN_DEPTH_PER_ACTIVE_SECOND,SNOW=WORLD.fieldArea*SNOW_DEPTH_PER_ACTIVE_SECOND;
export function precipitationVolumeRate(mmHr,area=WORLD.fieldArea){return Math.max(0,mmHr)*.001/WORLD.lengthMeters*area*CALENDAR_RATE/3600;}
export const precipitationIntensityMmHr=(rain,snow=0)=>(Math.max(0,rain)*RAIN_DEPTH_PER_ACTIVE_SECOND+Math.max(0,snow)*SNOW_DEPTH_PER_ACTIVE_SECOND)*WORLD.lengthMeters*1000*3600/CALENDAR_RATE;
export function precipitationDepthMm(volume,cellCount){return volume*WORLD.lengthMeters*1000/(cellCount*WORLD.fieldArea);}
export function naturalPrecipitationMmHr(weather,front=.5){
 const wet=C((weather.rain||0)+(weather.snow||0)),cloud=C(weather.cloud||0),storm=C(weather.storm||0);
 // A continuous moving-front pulse has a mean multiplier of one. Wet fronts
 // permit brief moderate rain; convective forcing can permit heavier showers.
 const pulse=.25+4*Math.max(0,2*C(front)-1)**4;
 return Math.min(16.875,pulse*(.65*wet**1.7+8*storm**2+.045*C((cloud-.45)/.55)));
}
// A manual preset changes the synoptic regime, not the amount of rain injected.
// Passing mesoscale bands provide intermittent peaks; continuous preset selection
// does not imply a continuous cloudburst. Peak classes are liquid-equivalent.
export function manualPrecipitationMmHr(weather,front=.5,intensity="auto",localRain=0){
 const wet=C((weather.rain||0)+(weather.snow||0)),ice=C((weather.snow||0)/Math.max(.01,wet)),storm=C(weather.storm||0);
 const rainPeak=({light:2.5,moderate:6.5,strong:12.5}[intensity]??(2.5+10*wet))*(1+.35*storm);
 const snowPeak=({light:.8,moderate:1.8,strong:3.2}[intensity]??(.8+2.4*wet));
 const bands=.035+.965*Math.max(0,2*C(front)-1)**4;
 const regional=(rainPeak*(1-ice)+snowPeak*ice)*C(wet/.75)*bands;
 const local=12.5*C(localRain)*bands;
 return Math.min(16.875,Math.max(regional,local)+.045*C((weather.cloud||0)-.45));
}
export const cloudFields={cloudWater:0,cloudRain:0,cloudSnow:0,cloudBase:6.2,cloudTop:7.2,cloudBaseM:physicalCloudHeight(6.2),cloudTopM:physicalCloudHeight(7.2),dewPointC:0,cloudHumidity:0,cloudTemp:0,cloudLift:0,cloudWindX:0,cloudWindZ:0,cloudIce:0};
const total=cells=>cells.reduce((s,c)=>s+c.cloudWater,0);
export function createCloudCycle(cells,airCap){
 const base=airCap/cells.length,map=new Map(cells.map((c,i)=>[c,i])),edges=[];
 for(let i=0;i<cells.length;i++)for(const n of cells[i].neighbors){const j=map.get(n);if(j>i)edges.push([i,j]);}
 const fields=["condensed","evaporated","transported","rain","snow","imported","exported"];
 let ledger=Object.fromEntries(fields.map(k=>[k,0]));
 for(const c of cells)Object.assign(c,cloudFields);
 function step(dt,{weather,regional,daylight,season,time,local=()=>({}),manual=false,intensity="auto"}){
  let vaporDelta=0,input=0,output=0;
  const wet=C(Math.max(weather.rain||0,weather.snow||0)),low=manual?wet:C((1015-(regional?.pressure??1015))/17),cloudiness=weather.cloud||0;
  for(const c of cells){
   const f=local(c.p),localRain=C(f.rain||0),warm=(c.airTemp??13)+((f.heat||0)-(f.cold||0))*5;
   let div=0,n=0,terrainLift=0;
   for(const b of c.neighbors){const dx=(b.p[0]-c.p[0])/WORLD.fieldSpacing,dz=(b.p[1]-c.p[1])/WORLD.fieldSpacing;div+=(b.windX-c.windX)*dx+(b.windZ-c.windZ)*dz;terrainLift+=Math.max(0,(b.height-c.height)*(c.windX*dx+c.windZ*dz));n++;}
   const convergence=C(-div/Math.max(1,n)*.40,-.3,.5),front=.5+.5*Math.sin(c.p[0]*.47+c.p[1]*.33-time*.24),buoyancy=C((c.temp-warm+2)*.12)*daylight;
   const lift=C(.08+.48*low+.74*wet+.24*cloudiness+.30*convergence+.14*terrainLift+.22*buoyancy+.18*front*wet+.9*localRain-.14*(1-low)*(1-wet),0,1.6);
   c.cloudLift=lerp(c.cloudLift,lift,dt*1.1);
   const cloudT=warm-.0098*Math.min(c.cloudBaseM,3500)-.006*Math.max(0,c.cloudTopM-c.cloudBaseM)*.5;
   c.cloudTemp=lerp(c.cloudTemp,cloudT,dt*1.4);
   const cap=base*C(vaporCapacityRatio(warm)*(.77-.54*C(c.cloudLift)),.22,1.6);
   // God-role rain imports moisture rather than depositing water.
   const extra=dt*base*.22*localRain;
   c.airWater+=extra;vaporDelta+=extra;input+=extra;ledger.imported+=extra;
   const excess=c.airWater-cap,rate=C(.22+.9*c.cloudLift);
   const capacity=base*(.32+.22*C(c.cloudLift)),q=Math.min(c.airWater,Math.max(0,capacity-c.cloudWater),Math.max(0,excess)*Math.min(1,dt*rate));
   c.airWater-=q;c.cloudWater+=q;vaporDelta-=q;ledger.condensed+=q;c.airPhaseHeat=(c.airPhaseHeat||0)+q*VAPORIZATION;
   const dry=Math.max(0,cap-c.airWater),evap=Math.min(c.cloudWater,dry*dt*(.24+.56*(1-C(c.cloudLift)))+Math.max(0,c.cloudWater-capacity)*Math.min(1,dt*.8));
   c.cloudWater-=evap;c.airWater+=evap;vaporDelta+=evap;ledger.evaporated+=evap;c.airPhaseHeat=(c.airPhaseHeat||0)-evap*VAPORIZATION;
   c.cloudHumidity=C(c.airWater/Math.max(1e-10,cap));
   const height=cloudGeometry(warm,c.airHumidity,c.cloudLift,weather.storm||0);
   c.dewPointC=height.dewPointC;c.cloudBaseM=lerp(c.cloudBaseM,height.baseM,dt*.9);c.cloudTopM=lerp(c.cloudTopM,height.topM,dt*.9);
   c.cloudBase=displayCloudHeight(c.cloudBaseM);c.cloudTop=displayCloudHeight(c.cloudTopM);
   c.cloudIce=lerp(c.cloudIce,C(-c.cloudTemp/12),dt*.7);
   c.cloudWindX=lerp(c.cloudWindX,c.windX*1.2-c.windZ*.22,dt*1.2);
   c.cloudWindZ=lerp(c.cloudWindZ,c.windZ*1.2+c.windX*.22,dt*1.2);
  }
  const flows=[],out=new Float64Array(cells.length);
  for(const [i,j] of edges){const a=cells[i],b=cells[j],dx=(b.p[0]-a.p[0])/WORLD.fieldSpacing,dz=(b.p[1]-a.p[1])/WORLD.fieldSpacing,v=(a.cloudWindX+b.cloudWindX)*.5*dx+(a.cloudWindZ+b.cloudWindZ)*.5*dz;
    const q=dt*(.065*v*(v>=0?a.cloudWater:b.cloudWater)+.075*(a.cloudWater-b.cloudWater));
    const src=q>=0?i:j,dst=q>=0?j:i,m=Math.abs(q);out[src]+=m;flows.push([src,dst,m]);}
  const d=new Float64Array(cells.length);
  for(const [i,j,q] of flows){const m=q*Math.min(1,cells[i].cloudWater/Math.max(out[i],1e-12));d[i]-=m;d[j]+=m;ledger.transported+=m;}
  for(let i=0;i<cells.length;i++)cells[i].cloudWater=Math.max(0,cells[i].cloudWater+d[i]);
  for(const c of cells){
   // Open atmosphere; vapor enters via the regional moisture exchange.
   const edge=4-c.neighbors.length;
   if(edge){const nx=c.p[0]/8,nz=c.p[1]/5,flow=Math.max(0,c.cloudWindX*nx+c.cloudWindZ*nz),q=Math.min(c.cloudWater,c.cloudWater*dt*.028*flow*edge);c.cloudWater-=q;output+=q;ledger.exported+=q;}
   const threshold=base*(.075+.18*(1-C(c.cloudLift))+.035*(1-c.cloudIce)),growth=C((c.cloudWater-threshold)/(base*.25));
   const fallRate=(.25+1.15*C(c.cloudLift)+.16*c.cloudIce)*growth;
   let snowFraction=season==="winter"?C((2.5-c.airTemp)/4):0;
   const referenceRate=RAIN*(1-snowFraction)+SNOW*snowFraction;
   const localRain=C(local(c.p).rain||0),front=.5+.5*Math.sin(c.p[0]*.47+c.p[1]*.33-time*.24);
   const rate=manual?manualPrecipitationMmHr(weather,front,intensity,localRain):Math.max(naturalPrecipitationMmHr(weather,front),manualPrecipitationMmHr({},front,"strong",localRain));
   const maxRate=Math.min(referenceRate,precipitationVolumeRate(rate));
   const fall=Math.min(c.cloudWater,dt*maxRate,dt*c.cloudWater*fallRate);
   const virga=Math.min(fall,fall*.22*C((.60-c.airHumidity)/.60));
   c.cloudWater-=fall;c.airWater+=virga;vaporDelta+=virga;ledger.evaporated+=virga;c.airPhaseHeat=(c.airPhaseHeat||0)-virga*VAPORIZATION;
   const rain=(fall-virga)*(1-snowFraction),snow=(fall-virga)*snowFraction;
   ledger.rain+=rain;ledger.snow+=snow;
   // Cloud condensate is liquid-equivalent; snowfall freezes at release.
   // The fusion heat enters the atmospheric sensible ledger exactly once.
   c.airPhaseHeat=(c.airPhaseHeat||0)+snow*FUSION;
   c.cloudRain=C(rain/(dt*RAIN));c.cloudSnow=C(snow/(dt*SNOW));
   c.airCloud=C(c.cloudWater/(base*.26));
   c.airCloud=Math.max(c.airCloud,Math.min(1,(c.cloudRain+c.cloudSnow)*.85));
  }
  return {vaporDelta,input,output};
 }
 function stats(){const volume=total(cells);return {volume,error:volume-ledger.condensed+ledger.evaporated+ledger.rain+ledger.snow+ledger.exported,...ledger,updraft:cells.reduce((s,c)=>s+c.cloudLift,0)/cells.length,ice:cells.reduce((s,c)=>s+c.cloudIce,0)/cells.length};}
 function restore(s,version){if(version<15){ledger=Object.fromEntries(fields.map(k=>[k,0]));return;}if(!s||fields.some(k=>!Number.isFinite(s[k])||s[k]<0))throw Error("Invalid cloud ledger");ledger=Object.fromEntries(fields.map(k=>[k,s[k]]));}
 function validate(version){let restoredVapor=0;for(const c of cells){if(version<15){const q=Math.max(0,c.cloudWater||0);c.airWater+=q;restoredVapor+=q;Object.assign(c,cloudFields);c.airCloud=c.rain=c.snowRate=0;continue;}if(version===15){c.cloudBaseM=physicalCloudHeight(c.cloudBase);c.cloudTopM=physicalCloudHeight(c.cloudTop);c.dewPointC=cloudGeometry(c.airTemp,c.airHumidity,c.cloudLift).dewPointC;}if(Object.keys(cloudFields).some(k=>!Number.isFinite(c[k]))||c.cloudBaseM<0||c.cloudTopM<c.cloudBaseM||c.cloudWater<0||c.cloudRain<0||c.cloudRain>1||c.cloudSnow<0||c.cloudSnow>1||c.cloudBase<4||c.cloudTop<c.cloudBase-.1||c.cloudHumidity<0||c.cloudHumidity>1||c.cloudIce<0||c.cloudIce>1)throw Error("Invalid cloud column");}if(version>=15&&Math.abs(stats().error)>1e-7)throw Error('Cloud water ledger mismatch');return restoredVapor;}
 return {step,stats,save:()=>({...ledger}),restore,validate};
}
