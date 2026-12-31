// Coupled local human needs, indoor control volumes and animal learned risk.
// SI indoor stocks are separate from ecosystem reference inventories; only
// condensate crosses to the water ledger via an explicit boundary transfer.
import {WORLD,CALENDAR_RATE,toMechanicalSeconds} from "./island-core.js?v=0.1.10.1";
import {saturationDensity} from "./island-environment.js?v=0.1.10.1";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export function roomGeometry(zone,height,solid=.65){const w=(zone.x2-zone.x1)*WORLD.lengthMeters,d=(zone.z2-zone.z1)*WORLD.lengthMeters,h=height*WORLD.lengthMeters;
 const volume=Math.max(20,w*d*h*solid*.58),area=(2*(w*d+w*h+d*h))*solid;return {volume,area,capacity:volume*1200+area*40000};}
const CO2_DENSITY=1.84,BASE_CO2=.00042;
export function initRoom(zone,height,solid,temp=13){
 const g=roomGeometry(zone,height,solid),vapor=saturationDensity(temp)*.55*g.volume,co2=BASE_CO2*CO2_DENSITY*g.volume;
 return {...g,temp,vapor,co2,humidity:.55,ppm:420,windowOpen:false,ach:.35,occupants:0,awake:0,comfort:1,heatInitial:g.capacity*temp,heatWall:0,heatVent:0,heatPeople:0,heatSolar:0,heatLights:0,vaporInitial:vapor,vaporPeople:0,vaporVent:0,condensate:0,co2Initial:co2,co2People:0,co2Vent:0,repairKg:0,repairedCrack:0,workHours:0};
}
export function validRoom(r){if(!r||typeof r.windowOpen!=="boolean")return false;const required=Object.keys(initRoom({x1:0,x2:1,z1:0,z2:1},1,.5)).filter(k=>k!=="windowOpen");return required.every(k=>Number.isFinite(r[k]))&&r.volume>=20&&r.area>0&&r.capacity>0&&r.temp>=-50&&r.temp<=85&&r.vapor>=0&&r.co2>=0&&r.humidity>=0&&r.humidity<=1&&r.ppm>=0&&r.ach>=0&&r.occupants>=0&&r.occupants<=20&&r.awake>=0&&r.awake<=r.occupants&&r.condensate>=0&&r.repairKg>=0;}
function exchange(stock,target,source,k,dt){const e=-Math.expm1(-k*dt),next=k>1e-14?stock+(target-stock+source/k)*e:stock+source*dt;return {next,vent:next-stock-source*dt};}
export function stepRoom(r,dt,{outside,humidity,wallTemp,wind,rain,snow,storm,sun,night,occupants,awake,crack,corrosion,condense=()=>{}}){
 const t=dt*CALENDAR_RATE,co2Limit=r.windowOpen?850:1200,heatDemand=r.temp>(r.windowOpen?23:26)&&outside<r.temp-1;
 const sheltered=storm<.65&&rain<.60&&snow<.45&&wind<.78&&outside>3;
 r.windowOpen=Boolean(awake>0&&sheltered&&(r.ppm>co2Limit||r.humidity>.78||heatDemand));
 r.occupants=occupants;r.awake=awake;
 r.ach=.30+.85*C(crack)+.22*C(corrosion)*wind+(r.windowOpen?2.6+2.2*wind:0);
 const airFlow=r.ach*r.volume/3600,wallU=(.40+.7*C(crack))*r.area,ventU=airFlow*1200,peopleW=occupants*78,solarW=Math.max(0,sun)*r.area*.7,lightW=awake*(night>.4?9:0);
 const k=(wallU+ventU)/r.capacity,eq=(wallU*wallTemp+ventU*outside+peopleW+solarW+lightW)/(wallU+ventU),f=-Math.expm1(-k*t);
 const before=r.temp,mean=eq+(before-eq)*(k*t>1e-12?f/(k*t):1);r.temp=before+(eq-before)*f;
 r.heatWall+=t*wallU*(wallTemp-mean);r.heatVent+=t*ventU*(outside-mean);r.heatPeople+=t*peopleW;r.heatSolar+=t*solarW;r.heatLights+=t*lightW;
 const kair=r.ach/3600,breathWater=occupants*.045/3600,breathCO2=occupants*.018*CO2_DENSITY/3600;
 const vaporEq=saturationDensity(outside)*C(humidity)*r.volume,vap=exchange(r.vapor,vaporEq,breathWater,kair,t);r.vapor=Math.max(0,vap.next);r.vaporVent+=vap.vent;r.vaporPeople+=t*breathWater;
 const dewCap=saturationDensity(Math.min(wallTemp,r.temp))*r.volume,q=Math.max(0,r.vapor-dewCap)*(-Math.expm1(-t/1800));r.vapor-=q;r.condensate+=q;if(q>0)condense(q);
 const gas=exchange(r.co2,BASE_CO2*CO2_DENSITY*r.volume,breathCO2,kair,t);r.co2=Math.max(0,gas.next);r.co2Vent+=gas.vent;r.co2People+=t*breathCO2;r.ppm=r.co2/(CO2_DENSITY*r.volume)*1e6;
 r.humidity=C(r.vapor/(saturationDensity(r.temp)*r.volume));r.comfort=C(1-Math.abs(r.temp-21)*.045-Math.max(0,r.humidity-.72)*.9-Math.max(0,r.ppm-1100)/5000);
}
export function roomStats(rooms){const sum=k=>rooms.reduce((s,r)=>s+r[k],0),heat=rooms.reduce((s,r)=>s+r.capacity*r.temp,0),heatNet=sum("heatWall")+sum("heatVent")+sum("heatPeople")+sum("heatSolar")+sum("heatLights"),vapor=sum("vapor"),co2=sum("co2");
 return {heat,heatNet,heatError:heat-sum("heatInitial")-heatNet,vapor,vaporError:vapor-sum("vaporInitial")-sum("vaporPeople")-sum("vaporVent")+sum("condensate"),co2,co2Error:co2-sum("co2Initial")-sum("co2People")-sum("co2Vent"),condensate:sum("condensate"),occupants:sum("occupants"),repairKg:sum("repairKg"),repairedCrack:sum("repairedCrack"),meanComfort:sum("comfort")/Math.max(1,rooms.length),maxCO2:Math.max(0,...rooms.map(r=>r.ppm))};}
export function serviceBuilding(b,dt,{occupants,daylight,rain,storm}){
 const r=b.room,s=b.structure;if(occupants<1||daylight<.30||rain>.45||storm>.45||s.crack<.045||s.settlement>.078)return 0;
 // Seal accessible cracks only; no magic recovery of settlement/corrosion.
 const q=Math.min(s.crack-.04,dt*.00019*occupants*(1-s.corrosion*.65));s.crack-=q;r.repairedCrack+=q;r.repairKg+=q*90;r.workHours+=dt*CALENDAR_RATE/3600;return q;
}
export function initResidentNeeds(){return {hunger:.22,thirst:.20,fatigue:.24,sleepPressure:.18,health:1,stress:.06,workDelay:0,encounters:0,encounterAt:0,slipRisk:0,missedTrips:0,lastMissedDay:-1};}
export function validNeeds(n){return n&&Object.keys(initResidentNeeds()).every(k=>Number.isFinite(n[k]))&&["hunger","thirst","fatigue","sleepPressure","health","stress","slipRisk"].every(k=>n[k]>=0&&n[k]<=1)&&n.workDelay>=0&&Number.isSafeInteger(n.encounters)&&n.encounters>=0&&Number.isSafeInteger(n.missedTrips)&&n.missedTrips>=0;}
export function stepResidentNeeds(n,dt,{atHome,atExit,phase,walking,temp,wet,wind,room,yielding,ice,water,slope,elapsed,socializing=false,leisure=false,calendarRate=CALENDAR_RATE}){
 const civil=calendarRate!==CALENDAR_RATE,hour=phase*24,sleeping=atHome&&(civil?(hour<6||hour>=22):(phase<.23||phase>.91)),resting=atHome&&!walking,meal=(atHome&&(civil?((hour>=6&&hour<8)||(hour>=11.5&&hour<13.5)||(hour>=18&&hour<20)||n.hunger>.72):(phase<.30||phase>.72)))||(atExit&&((phase>.44&&phase<.64)||n.hunger>.62)),drink=atHome||atExit,comfort=atHome?(room?.comfort??C(1-Math.abs(temp-20)*.035)):C(1-Math.abs(temp-19)*.027-wet*.24-wind*.12);
 // Home and off-island work are calendar-scale processes; a real visible
 // commute or local wait consumes mechanical rather than 2880x calendar
 // seconds. This prevents 30 metres of walking causing hours of dehydration.
 const local=!atHome&&!atExit,mechanicalSeconds=toMechanicalSeconds(dt),hours=local?mechanicalSeconds/3600:dt*calendarRate/3600,work=walking?1:atExit?.52:.12;
 n.hunger=C(n.hunger+hours*(.042+.016*work-(meal?.56:0)*n.hunger));n.thirst=C(n.thirst+hours*(.045+.030*work+.003*Math.max(0,temp-24)-(drink?.72:0)*n.thirst));
 n.sleepPressure=C(n.sleepPressure+hours*(sleeping?-.52*n.sleepPressure:.019+.009*work));n.fatigue=C(n.fatigue+(walking?mechanicalSeconds*.0006*(1+.7*ice+.4*slope):hours*(atExit?.018:sleeping?-.52*n.fatigue:resting?-.23*n.fatigue:local?-.09*n.fatigue:0))); // Work/home on calendar; finite walking effort on local clock.
 const slip=C(.68*ice+.22*water+.4*slope+.24*n.fatigue);n.slipRisk=slip;
 n.stress=C(n.stress+hours*(.11*(1-comfort)+.055*slip+(yielding?.045:0)-(.27+(socializing?.20:leisure&&!walking?.10:0))*n.stress));n.health=C(n.health+hours*(.026*comfort*(1-n.health)-.015*Math.max(0,n.thirst-.7)-.014*Math.max(0,n.sleepPressure-.75)-.020*Math.max(0,n.stress-.78)),.35,1);
 if(yielding&&elapsed>=n.encounterAt){n.encounters++;n.encounterAt=elapsed+(calendarRate===CALENDAR_RATE?1.5:10);}
 return {sleeping,comfort};
}
export function initDuckWellbeing(){return {sleepPressure:.18,humanAlert:0,habituation:.20,waterMemory:{},drinksFromPuddles:0,waterExperiences:0};}
export function validDuckWellbeing(s){return s&&["sleepPressure","humanAlert","habituation"].every(k=>Number.isFinite(s[k])&&s[k]>=0&&s[k]<=1)&&["drinksFromPuddles","waterExperiences"].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)&&s.waterMemory&&Object.keys(s.waterMemory).length<=24&&Object.values(s.waterMemory).every(m=>m&&Number.isFinite(m.risk)&&m.risk>=0&&m.risk<=1&&Number.isFinite(m.last)&&Number.isSafeInteger(m.visits)&&m.visits>=1);}
export function stepDuckWellbeing(s,dt,{night,resting,moving,humanDistance,humanWalking}){
 const proximity=C(1-humanDistance/1.5),target=proximity*(humanWalking?1:.35)*(1-.78*s.habituation);
 s.humanAlert=C(s.humanAlert+(target-s.humanAlert)*(-Math.expm1(-dt*3)));s.habituation=C(s.habituation+dt*(proximity&&!humanWalking?.065*proximity*(1-s.habituation):humanWalking?-.028*proximity*s.habituation:-.001*s.habituation));
 s.sleepPressure=C(s.sleepPressure+dt*(resting?-(.018+.05*night)*s.sleepPressure:.005+.006*night+.002*(moving?1:0)));
}
export function rememberWater(s,key,risk,time){const m=s.waterMemory[key],prior=m?m.risk:.35;s.waterMemory[key]={risk:C(prior*.50+C(risk)*.50),visits:(m?.visits||0)+1,last:time};s.waterExperiences++;if(Object.keys(s.waterMemory).length>24){const old=Object.entries(s.waterMemory).sort((a,b)=>a[1].last-b[1].last)[0][0];delete s.waterMemory[old];}}
export function waterRisk(s,key,risk,time){const m=s.waterMemory[key];return m?C(.55*risk+.45*(m.risk*Math.exp(-(time-m.last)/120)+.35*(1-Math.exp(-(time-m.last)/120)))):C(risk);}
export function selectWater(candidates,hydration){if(!candidates.length)return null;return candidates.slice().sort((a,b)=>a.distance*(.16+.14*(1-hydration))+a.risk*(1.4+2.2*hydration)-(b.distance*(.16+.14*(1-hydration))+b.risk*(1.4+2.2*hydration)))[0];}
