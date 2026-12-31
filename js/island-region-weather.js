// Physical seconds map to the existing Gregorian seasonal climate model.
import {islandCalendar,seasonOffset,calendarWeather,climateProfile,solarPosition,radiationBudget} from "./island-region-climate.js?v=0.0.3.0";
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
export const REGION_DEFAULTS=Object.freeze({season:"auto",weather:"auto",intensity:"auto",time:"auto",hydraulicStep:"2",offsetDays:0});
const seasons=["auto","spring","summer","autumn","winter"],weathers=["auto","clear","cloudy","rain","snow","fog","wind","storm"],intensities=["auto","light","moderate","strong"],times=["auto","dawn","day","dusk","night"];
export function regionalSettings(previous,patch,t){
 const c={...REGION_DEFAULTS,...previous,...patch};if(!seasons.includes(c.season)||!weathers.includes(c.weather)||!intensities.includes(c.intensity)||!times.includes(c.time)||!["2","1","0.5","0.25"].includes(c.hydraulicStep)||!Number.isSafeInteger(c.offsetDays))throw Error("Invalid regional settings");
 if(patch.season&&patch.season!=="auto"&&patch.season!==previous?.season)c.offsetDays=seasonOffset(t,c.offsetDays,patch.season);return c;
}
export function regionWeather(time,settings=REGION_DEFAULTS,seed=12138){
 const calendar=islandCalendar(time,settings.offsetDays),natural=calendarWeather(calendar,.6,seed),profile=climateProfile(calendar),weather=settings.weather==="auto"?natural.name:settings.weather,level={light:.35,moderate:.65,strong:1}[settings.intensity]??natural.strength,phase={dawn:.25,day:.5,dusk:.75,night:0}[settings.time]??calendar.phase,solar=solarPosition(calendar,phase);
 let T=profile.temp+natural.tempAnomaly+3.8*Math.cos((calendar.phase-.56)*Math.PI*2),RH=natural.moisture,cloud=natural.cloud,speed=1.5+natural.wind*9,rate=0,ice=0;
 if(weather==="clear"){cloud=.07;RH=.43;}else if(weather==="cloudy"){cloud=.72;RH=.73;}else if(weather==="fog"){cloud=.67;RH=.99;speed=.7;}else if(weather==="wind"){cloud=.32;RH=.55;speed=4+9*level;}
 if(["rain","snow","storm"].includes(weather)){cloud=.85;RH=.98;speed=weather==="storm"?4+10*level:1.5+4*level;rate=(weather==="storm"?12:weather==="snow"?3.5:6.5)*level;if(weather==="snow"&&T>0){/* Warm seasons cannot manufacture ground snowfall. */ice=0;}else ice=T<0?clamp(-T/3,0,1):0;}
 const angle=natural.angle,windX=speed*Math.cos(angle),windZ=speed*Math.sin(angle),label=weather==="snow"&&ice===0?"rain":weather;
 return {calendar,solar,name:label,regionalTemp:T,regionalRH:RH,regionalCO2ppm:420,cloud,windX,windZ,windSpeed:speed,regionalCloudKg:rate/3,regionalCloudIceFraction:ice,pressureHpa:settings.weather==="auto"?natural.pressure:({clear:1023,cloudy:1015,rain:1006,snow:1007,storm:997,fog:1018,wind:1013}[weather]??natural.pressure)+(natural.pressure-1015)*.16,precipPeakMMH:rate,physicalTime:time,seasonStress:calendar.season==="autumn"?.65:calendar.season==="winter"?1:0,setting:{...settings}};
}
// A continuously advected, non-periodic mesoscale rainband field on the
// bounded island; a prescribed open atmospheric boundary (not CFD). Pressure
// perturbations supply wind work through the existing external momentum port.
const hash=(x,z,seed)=>{let v=Math.imul(x|0,0x9e3779b1)^Math.imul(z|0,0x85ebca6b)^seed;v=Math.imul(v^(v>>>16),0x7feb352d);return ((v^(v>>>15))>>>0)/4294967295;};
const mix=(a,b,x)=>a+(b-a)*x,ease=x=>x*x*(3-2*x);
function field(x,z,seed){const a=Math.floor(x),b=Math.floor(z),u=ease(x-a),v=ease(z-b);return mix(mix(hash(a,b,seed),hash(a+1,b,seed),u),mix(hash(a,b+1,seed),hash(a+1,b+1,seed),u),v);}
// Construct neighbour gradients once on the owner; each chunk then has the
// exact same immutable cell and halo data, with no cross-chunk approximations.
function regionFieldInputs(t){
 const n=t.count,dx=new Float64Array(n),dz=new Float64Array(n);let mean=0;
 for(let i=0;i<n;i++)mean+=t.elevation[i]/n; // preserve canonical summation order
 if(t.graph&&t.cellGrid){for(let i=0;i<n;i++){
  const p=t.cellGrid[i],w=t.width,c=p%w,r=Math.floor(p/w),e=t.elevation[i],
    sample=(a,b)=>a>=0&&b>=0&&a<t.width&&b<t.height?(t.elevation[t.graph.ids[b*w+a]]??e):e;
  dx[i]=(sample(c+1,r)-sample(c-1,r))*.5;dz[i]=(sample(c,r+1)-sample(c,r-1))*.5;
 }}
 return {fields:{x:t.x,z:t.z,elevation:t.elevation,dx,dz},mean,seed:t.seed??12138};
}
// Pure independent local mesoscale + physical boundary-energy calculation.
// The exact scalar formulas are shared by sequential and chunked execution.
export function regionalFieldChunk(f,{weather,mean,seed,withRadiation=false}){
 const n=f.elevation.length,pressure=new Float64Array(n),regionalTemp=new Float64Array(n),regionalRH=new Float64Array(n),regionalCloudKg=new Float64Array(n),regionalCloudIceFraction=new Float64Array(n),windX=new Float64Array(n),windZ=new Float64Array(n),windSpeed=new Float64Array(n),liftW=new Float64Array(n),precipitationMaxRate=new Float64Array(n),
  shortwave=withRadiation?new Float64Array(n):null,longwave=withRadiation?new Float64Array(n):null;
 const age=weather.physicalTime??0,advX=(weather.windX??0)*age,advZ=(weather.windZ??0)*age,base=weather.pressureHpa??1015,peak=weather.precipPeakMMH??(weather.regionalCloudKg??0)*3;
 const pressureAnomaly=(x,z)=>.42*(field((x-advX)/560,(z-advZ)/560,seed+13)-.5);
 for(let i=0;i<n;i++){
  const x=f.x[i],z=f.z[i],e=f.elevation[i],band=field((x-advX*.75)/250,(z-advZ*.75)/390,seed+337),fine=field((x-advX)/90,(z-advZ)/150,seed+903),an=pressureAnomaly(x,z);
  const gx=(pressureAnomaly(x+5,z)-pressureAnomaly(x-5,z))*100/10,gz=(pressureAnomaly(x,z+5)-pressureAnomaly(x,z-5))*100/10;
  const u=(weather.windX??0)-clamp(gx*48,-2.2,2.2),v=(weather.windZ??0)-clamp(gz*48,-2.2,2.2),speed=Math.hypot(u,v);
  const T=(weather.regionalTemp??15)-.0065*(e-mean)+.60*(fine-.5),lift=clamp((e-mean)*.002,-.08,.08),rh=clamp((weather.regionalRH??.65)+.10*(band-.5)+lift,.12,1);
  const pulse=.035+.965*clamp((.65*band+.35*fine)*1.65-.26,0,1)**3,rate=Math.max(0,peak)*pulse;
  pressure[i]=(base+an)*Math.exp(-9.81*(e-mean)/(287.05*(T+273.15)));regionalTemp[i]=T;regionalRH[i]=rh;windX[i]=u;windZ[i]=v;windSpeed[i]=speed;
  const nonFallCloud=Math.max(0,(weather.cloud??0)-.36)*.3*(.3+.7*band);
  regionalCloudKg[i]=rate/3+nonFallCloud;regionalCloudIceFraction[i]=T<0?clamp(-T/3,0,1):0;precipitationMaxRate[i]=rate/3600;
  const orographic=Math.max(0,f.dx[i]*u+f.dz[i]*v);
  liftW[i]=clamp(.025+.20*clamp((1015-base)/18)+.28*pulse*clamp(peak/7)+orographic,0,1.4);
  if(withRadiation){
   const depth=(f.surfaceWater[i]+f.poolWater[i])/1000,ice=f.surfaceIce[i]/1000,albedo=ice>.008?.62:depth>.008?.08:f.habitat[i]===6?.27:f.habitat[i]===7?.23:.18;
   const columnCloud=f.cloud[i]+f.cloudIce[i],measuredCloud=1-Math.exp(-2.4*columnCloud),cloud=clamp(measuredCloud);
   precipitationMaxRate[i]=Math.max(precipitationMaxRate[i],Math.min(12.5/3600,Math.max(0,columnCloud-.18)/1200));
   liftW[i]=clamp(liftW[i]+.35*clamp((f.surfaceT[i]-f.airT[i])/12),0,1.8);
   const norm=Math.hypot(f.dx[i],1,f.dz[i]),normal=[-f.dx[i]/norm,1/norm,-f.dz[i]/norm],
    r=radiationBudget(weather.solar,{cloud,albedo,airTemp:f.airT[i],surfaceTemp:f.radiatingT[i],humidity:regionalRH[i],normal});
   let shade=0;for(const q of weather.setting.shades??[]){const d=Math.hypot(x-q.x,z-q.z);if(d<q.radius)shade=Math.max(shade,q.strength*(1-d/q.radius));}
   shortwave[i]=r.shortwave*(1-shade);longwave[i]=r.longwave;
  }
 }
 return {pressure,regionalTemp,regionalRH,regionalCloudKg,regionalCloudIceFraction,windX,windZ,windSpeed,liftW,precipitationMaxRate,...(withRadiation?{shortwave,longwave}:{})};
}
export function regionalMesoclimate(t,weather){
 const m=regionFieldInputs(t);return regionalFieldChunk(m.fields,{weather,mean:m.mean,seed:m.seed});
}
function forcingProposal(world,weather){
 const t=world.terrain,m=regionFieldInputs(t),f=world.columns.ledger.fields,n=t.count,airT=new Float64Array(n),surfaceT=new Float64Array(n),radiatingT=new Float64Array(n);
 for(let i=0;i<n;i++){
  airT[i]=world.columns.airTemp(i);surfaceT[i]=world.columns.local("surface",i).T;
  radiatingT[i]=world.buildings?.geometry.cover[i]?world.buildings.temperature(i):surfaceT[i];
 }
 return {kind:"regional-forcing",count:n,params:{weather,mean:m.mean,seed:m.seed,withRadiation:true},fields:{...m.fields,surfaceWater:f.surfaceWater,poolWater:f.poolWater,surfaceIce:f.surfaceIce,cloud:f.cloud,cloudIce:f.cloudIce,habitat:t.habitat,airT,surfaceT,radiatingT}};
}
function finishForcing(weather,fields){const {shortwave,longwave,...localAtmosphere}=fields;return {...weather,shortwave,longwave,localAtmosphere};}
export function regionalForcing(world,weather){
 const p=forcingProposal(world,weather);return finishForcing(weather,regionalFieldChunk(p.fields,p.params));
}
export async function parallelRegionalForcing(world,weather,pool){
 if(!pool)return regionalForcing(world,weather);
 return finishForcing(weather,await pool.run(forcingProposal(world,weather)));
}


// Condensate geometry is a resolved parcel centroid in the same potential
// ledger as water. LCL is a standard dewpoint-depression approximation;
// vertical thickness/updraft is reduced-order, not a multilayer CFD claim.
export function cloudColumnTarget(T,rh,cloudKg,lift=0){
 const a=17.625,b=243.04,gamma=Math.log(clamp(rh,.01,1))+a*T/(b+T),dew=b*gamma/(a-gamma),base=clamp(125*Math.max(0,T-dew),65,4000),depth=clamp(110+420*Math.sqrt(Math.max(0,cloudKg))+350*lift,100,1700);
 return {base,depth,centroid:base+depth*.5};
}
export function createCloudColumn(count){
 const base=new Float64Array(count).fill(600),depth=new Float64Array(count).fill(400),height=new Float64Array(count).fill(800);
 function step(columns,dt,local){const f=columns.ledger.fields,changes=[];for(let i=0;i<count;i++){const T=columns.airTemp(i),rh=f.vapor[i]/Math.max(1e-10,columns.saturationKg(T)),target=cloudColumnTarget(T,rh,f.cloud[i]+f.cloudIce[i],local?.liftW[i]??0),gain=-Math.expm1(-dt/180),b=base[i]+clamp((target.base-base[i])*gain,-2*dt,2*dt),d=depth[i]+clamp((target.depth-depth[i])*gain,-dt,dt);base[i]=b;depth[i]=d;const z=b+d*.5;if(z!==height[i]){height[i]=z;if(f.cloud[i]+f.cloudIce[i]>0)changes.push(i);}}
   if(changes.length)columns.gravity.reconcile({only:["cloud"],heat:"airH",cells:changes});
 }
 function save(){return {base:Array.from(base),depth:Array.from(depth)};}
 function restore(v){if(!v||v.base?.length!==count||v.depth?.length!==count)throw Error("Cloud column checkpoint mismatch");for(let i=0;i<count;i++){const a=v.base[i],d=v.depth[i];if(!Number.isFinite(a)||!Number.isFinite(d)||a<65||a>4000||d<100||d>1700)throw Error("Invalid cloud geometry checkpoint");base[i]=a;depth[i]=d;height[i]=a+d*.5;}}
 return {base,depth,height,step,save,restore};
}
