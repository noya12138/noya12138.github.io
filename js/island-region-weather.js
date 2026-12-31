// Physical seconds map to the existing Gregorian seasonal climate model.
import {islandCalendar,seasonOffset,calendarWeather,climateProfile,solarPosition,radiationBudget} from "./island-region-climate.js?v=0.0.2.1";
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
export function regionalMesoclimate(t,weather){
 const n=t.count,pressure=new Float64Array(n),regionalTemp=new Float64Array(n),regionalRH=new Float64Array(n),regionalCloudKg=new Float64Array(n),regionalCloudIceFraction=new Float64Array(n),windX=new Float64Array(n),windZ=new Float64Array(n),windSpeed=new Float64Array(n),liftW=new Float64Array(n),precipitationMaxRate=new Float64Array(n),seed=t.seed??12138;
 const age=weather.physicalTime??0,advX=(weather.windX??0)*age,advZ=(weather.windZ??0)*age,base=weather.pressureHpa??1015,peak=weather.precipPeakMMH??(weather.regionalCloudKg??0)*3;
 const pressureAnomaly=(x,z)=>.42*(field((x-advX)/560,(z-advZ)/560,seed+13)-.5);
 let mean=0;for(let i=0;i<n;i++)mean+=t.elevation[i]/n;
 for(let i=0;i<n;i++){
  const x=t.x[i],z=t.z[i],e=t.elevation[i],band=field((x-advX*.75)/250,(z-advZ*.75)/390,seed+337),fine=field((x-advX)/90,(z-advZ)/150,seed+903),an=pressureAnomaly(x,z);
  // Hydrostatic altitude offset is a diagnostic, not a lateral pressure
  // force. Gradient of the horizontal perturbation drives boundary wind.
  const gx=(pressureAnomaly(x+5,z)-pressureAnomaly(x-5,z))*100/10,gz=(pressureAnomaly(x,z+5)-pressureAnomaly(x,z-5))*100/10;
  const u=(weather.windX??0)-clamp(gx*48,-2.2,2.2),v=(weather.windZ??0)-clamp(gz*48,-2.2,2.2),speed=Math.hypot(u,v);
  const T=(weather.regionalTemp??15)-.0065*(e-mean)+.60*(fine-.5),lift=clamp((e-mean)*.002,-.08,.08),rh=clamp((weather.regionalRH??.65)+.10*(band-.5)+lift,.12,1);
  const pulse=.035+.965*clamp((.65*band+.35*fine)*1.65-.26,0,1)**3,rate=Math.max(0,peak)*pulse;
  pressure[i]=(base+an)*Math.exp(-9.81*(e-mean)/(287.05*(T+273.15)));regionalTemp[i]=T;regionalRH[i]=rh;windX[i]=u;windZ[i]=v;windSpeed[i]=speed;
  // Cloud is an actual incoming condensate stock, not directly injected
  // ground rainfall. The measured column controls deposition and phase.
  const nonFallCloud=Math.max(0,(weather.cloud??0)-.36)*.3*(.3+.7*band);
  regionalCloudKg[i]=rate/3+nonFallCloud;regionalCloudIceFraction[i]=T<0?clamp(-T/3,0,1):0;precipitationMaxRate[i]=rate/3600;
  let orographic=0;if(t.graph&&t.cellGrid){const p=t.cellGrid[i],c=p%t.width,r=Math.floor(p/t.width),sample=(a,b)=>a>=0&&b>=0&&a<t.width&&b<t.height?(t.elevation[t.graph.ids[b*t.width+a]]??e):e;orographic=Math.max(0,(sample(c+1,r)-sample(c-1,r))*.5*u+(sample(c,r+1)-sample(c,r-1))*.5*v);}
  liftW[i]=clamp(.025+.20*clamp((1015-base)/18)+.28*pulse*clamp(peak/7)+orographic,0,1.4);
 }
 return {pressure,regionalTemp,regionalRH,regionalCloudKg,regionalCloudIceFraction,windX,windZ,windSpeed,liftW,precipitationMaxRate};
}
export function regionalForcing(world,weather){
 const t=world.terrain,n=t.count,sw=new Float64Array(n),lw=new Float64Array(n),f=world.columns.ledger.fields,solar=weather.solar,local=regionalMesoclimate(t,weather);
 for(let i=0;i<n;i++){
  const depth=(f.surfaceWater[i]+f.poolWater[i])/1000,ice=f.surfaceIce[i]/1000,albedo=ice>.008?.62:depth>.008?.08:t.habitat[i]===6?.27:t.habitat[i]===7?.23:.18;
  const columnCloud=f.cloud[i]+f.cloudIce[i],measuredCloud=1-Math.exp(-2.4*columnCloud),cloud=clamp(measuredCloud);
  // A locally produced cloud can rain even when the regional preset is clear.
  // No water is supplied by this ceiling: fallout still consumes cloud stock.
  local.precipitationMaxRate[i]=Math.max(local.precipitationMaxRate[i],Math.min(12.5/3600,Math.max(0,columnCloud-.18)/1200));
  local.liftW[i]=clamp(local.liftW[i]+.35*clamp((world.columns.local("surface",i).T-world.columns.airTemp(i))/12),0,1.8);
  let normal=[0,1,0];if(t.graph&&t.cellGrid){const p=t.cellGrid[i],w=t.width,c=p%w,r=Math.floor(p/w),id=(x,z)=>x>=0&&z>=0&&x<w&&z<t.height?t.graph.ids[z*w+x]:-1,z0=t.elevation[i],h=(x,z)=>{const q=id(x,z);return q>=0?t.elevation[q]:z0;},dx=(h(c+1,r)-h(c-1,r))*.5,dz=(h(c,r+1)-h(c,r-1))*.5,norm=Math.hypot(dx,1,dz);normal=[-dx/norm,1/norm,-dz/norm];}
  const r=radiationBudget(solar,{cloud,albedo,airTemp:world.columns.airTemp(i),surfaceTemp:world.buildings?.geometry.cover[i]?world.buildings.temperature(i):world.columns.local("surface",i).T,humidity:local.regionalRH[i],normal});let shade=0;for(const q of weather.setting.shades??[]){const d=Math.hypot(t.x[i]-q.x,t.z[i]-q.z);if(d<q.radius)shade=Math.max(shade,q.strength*(1-d/q.radius));}sw[i]=r.shortwave*(1-shade);lw[i]=r.longwave;
 }
 return {...weather,shortwave:sw,longwave:lw,localAtmosphere:local};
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
