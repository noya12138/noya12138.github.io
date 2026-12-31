// Physical seconds map to the existing Gregorian seasonal climate model.
import {islandCalendar,seasonOffset,calendarWeather,climateProfile} from "./island-calendar.js?v=worker-1";
import {solarPosition,radiationBudget} from "./island-environment.js?v=worker-1";
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const REGION_DEFAULTS=Object.freeze({season:"auto",weather:"auto",intensity:"auto",time:"auto",hydraulicStep:"2",offsetDays:0});
const seasons=["auto","spring","summer","autumn","winter"],weathers=["auto","clear","cloudy","rain","snow","fog","wind","storm"],intensities=["auto","light","moderate","strong"],times=["auto","dawn","day","dusk","night"];
export function regionalSettings(previous,patch,t){
 const c={...REGION_DEFAULTS,...previous,...patch};if(!seasons.includes(c.season)||!weathers.includes(c.weather)||!intensities.includes(c.intensity)||!times.includes(c.time)||!["2","1","0.5","0.25"].includes(c.hydraulicStep)||!Number.isSafeInteger(c.offsetDays))throw Error("Invalid regional settings");
 if(patch.season&&patch.season!=="auto"&&patch.season!==previous?.season)c.offsetDays=seasonOffset(t/2880,c.offsetDays,patch.season);return c;
}
export function regionWeather(time,settings=REGION_DEFAULTS,seed=12138){
 const calendar=islandCalendar(time/2880,settings.offsetDays),natural=calendarWeather(calendar,.6,seed),profile=climateProfile(calendar),weather=settings.weather==="auto"?natural.name:settings.weather,level={light:.35,moderate:.65,strong:1}[settings.intensity]??natural.strength,phase={dawn:.25,day:.5,dusk:.75,night:0}[settings.time]??calendar.phase,solar=solarPosition(calendar,phase);
 let T=profile.temp+natural.tempAnomaly+3.8*Math.cos((calendar.phase-.56)*Math.PI*2),RH=natural.moisture,cloud=natural.cloud,speed=1.5+natural.wind*9,rate=0,ice=0;
 if(weather==="clear"){cloud=.07;RH=.43;}else if(weather==="cloudy"){cloud=.72;RH=.73;}else if(weather==="fog"){cloud=.67;RH=.99;speed=.7;}else if(weather==="wind"){cloud=.32;RH=.55;speed=4+9*level;}
 if(["rain","snow","storm"].includes(weather)){cloud=.85;RH=.98;speed=weather==="storm"?4+10*level:1.5+4*level;rate=(weather==="storm"?12:weather==="snow"?3.5:6.5)*level;if(weather==="snow"&&T>0){/* Warm seasons cannot manufacture ground snowfall. */ice=0;}else ice=T<0?clamp(-T/3,0,1):0;}
 const angle=natural.angle,windX=speed*Math.cos(angle),windZ=speed*Math.sin(angle),label=weather==="snow"&&ice===0?"rain":weather;
 return {calendar,solar,name:label,regionalTemp:T,regionalRH:RH,regionalCO2ppm:420,cloud,windX,windZ,windSpeed:speed,regionalCloudKg:rate/3,regionalCloudIceFraction:ice,seasonStress:calendar.season==="autumn"?.65:calendar.season==="winter"?1:0,setting:{...settings}};
}
export function regionalForcing(world,weather){
 const t=world.terrain,n=t.count,sw=new Float64Array(n),lw=new Float64Array(n),f=world.columns.ledger.fields,air=weather.regionalTemp,solar=weather.solar;
 for(let i=0;i<n;i++){const depth=f.surfaceWater[i]/1000,ice=f.surfaceIce[i]/1000,albedo=ice>.008?.62:depth>.008?.08:t.habitat[i]===6?.27:t.habitat[i]===7?.23:.18;
  const r=radiationBudget(solar,{cloud:weather.cloud,albedo,airTemp:air,surfaceTemp:world.buildings?.geometry.cover[i]?world.buildings.temperature(i):world.columns.local("surface",i).T,humidity:weather.regionalRH});let shade=0;for(const q of weather.setting.shades??[]){const d=Math.hypot(t.x[i]-q.x,t.z[i]-q.z);if(d<q.radius)shade=Math.max(shade,q.strength*(1-d/q.radius));}sw[i]=r.shortwave*(1-shade);lw[i]=r.longwave;}
 return {...weather,shortwave:sw,longwave:lw};
}
