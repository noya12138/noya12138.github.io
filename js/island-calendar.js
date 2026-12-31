import {utcDate,formatYear} from "./island-date.js?v=0.1.10.0";
import {solarPosition} from "./island-environment.js?v=0.1.10.0";
import {WORLD} from "./island-core.js?v=0.1.10.0";
// Independent, deterministic Gregorian island calendar and regional weather.
// 30 seconds of active simulation = one simulated day; no wall-clock dependency.
export const DAY_SECONDS=WORLD.activeSecondsPerDay,DAY_MS=WORLD.calendarSecondsPerDay*1000,EPOCH_MS=utcDate(0,3,15),INITIAL_PHASE=.34;
export const SEASONS=Object.freeze(["spring","summer","autumn","winter"]);
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=C(x);return x*x*(3-2*x);},mix=(a,b,f)=>a+(b-a)*f;
const temp=[-7,-5,7,14,20,24,27,25,20,12,4,-6],length=[.37,.43,.50,.55,.60,.65,.64,.59,.52,.47,.41,.38],wet=[.38,.40,.55,.61,.65,.70,.75,.68,.46,.40,.47,.42];
// Island civil holidays, not a real jurisdiction's statutory calendar. Fixed
// seasonal dates repeat each Gregorian year, including year zero.
export const ISLAND_HOLIDAYS=Object.freeze([
 Object.freeze({name:"New Year",month:1,from:1,to:2}),
 Object.freeze({name:"Spring Festival",month:4,from:5,to:5}),
 Object.freeze({name:"Labour Day",month:5,from:1,to:1}),
 Object.freeze({name:"Midsummer",month:6,from:21,to:21}),
 Object.freeze({name:"Island Harvest Festival",month:10,from:1,to:3}),
 Object.freeze({name:"Winter Festival",month:12,from:24,to:26})
]);
export function islandDayType({month,day,weekday}){
 const holiday=ISLAND_HOLIDAYS.find(h=>month===h.month&&day>=h.from&&day<=h.to)?.name??null;
 const isWeekend=weekday===0||weekday===6,isWorkday=!isWeekend&&!holiday;
 return {holiday,isWeekend,isWorkday,dayType:holiday?"holiday":isWeekend?"weekend":"workday"};
}
const pad=n=>String(n).padStart(2,"0");
export const seasonOfMonth=m=>m>=3&&m<=5?"spring":m>=6&&m<=8?"summer":m>=9&&m<=11?"autumn":"winter";
function dateParts(time){const d=new Date(time);if(!Number.isFinite(d.valueOf()))throw Error("Calendar date out of range");return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate(),weekday:d.getUTCDay()};}
export function islandCalendar(seconds,offsetDays=0){
 const elapsed=INITIAL_PHASE+seconds/DAY_SECONDS,index=Math.floor(elapsed)+offsetDays,phase=elapsed-Math.floor(elapsed),date=dateParts(EPOCH_MS+index*DAY_MS),secondsOfDay=Math.min(86399,Math.floor(phase*86400+1e-6)),minutes=Math.floor(secondsOfDay/60);
 return {...date,...islandDayType(date),dayIndex:index,phase,hour:Math.floor(minutes/60),minute:minutes%60,second:secondsOfDay%60,date:formatYear(date.year)+"-"+pad(date.month)+"-"+pad(date.day),clock:pad(Math.floor(minutes/60))+":"+pad(minutes%60),season:seasonOfMonth(date.month)};
}
const mid={spring:[3,15],summer:[6,15],autumn:[9,15],winter:[0,15]}; // zero-based months: Apr/Jul/Oct/Jan.
export function seasonOffset(seconds,offset,season){
 const c=islandCalendar(seconds,offset),[m,d]=mid[season];let goal=utcDate(c.year,m,d),now=EPOCH_MS+c.dayIndex*DAY_MS;if(goal<now){if(c.season===season)return offset;goal=utcDate(c.year+1,m,d);}
 return offset+Math.round((goal-now)/DAY_MS);
}
export function migrateCalendar(seconds,season){
 const oldYear=Math.floor(seconds/240),[m,d]=mid[season]||mid.spring,year=oldYear,target=utcDate(year+(season==="winter"?1:0),m,d),current=EPOCH_MS+Math.floor(INITIAL_PHASE+seconds/DAY_SECONDS)*DAY_MS;
 return Math.round((target-current)/DAY_MS);
}
function between(c,monthValues){
 const current=utcDate(c.year,c.month-1,c.day)+c.phase*DAY_MS,center=utcDate(c.year,c.month-1,15),prev=current<center;
 const a=prev?utcDate(c.year,c.month-2,15):center,b=prev?center:utcDate(c.year,c.month,15),i=prev?(c.month+10)%12:c.month-1,j=(i+1)%12;
 return mix(monthValues[i],monthValues[j],smooth((current-a)/(b-a)));
}
export function climateProfile(c){return {temp:between(c,temp),dayLength:solarPosition(c).dayLength,wetness:between(c,wet)};}
export function seasonalBlend(c){
 const t=utcDate(c.year,c.month-1,c.day)+c.phase*DAY_MS,centers=[];
 for(let y=c.year-1;y<=c.year+1;y++)for(const s of SEASONS){const [m,d]=mid[s];centers.push({name:s,t:utcDate(y,m,d)});}centers.sort((a,b)=>a.t-b.t);
 let i=centers.findIndex(x=>x.t>t);if(i<=0)i=1;const a=centers[i-1],b=centers[i];
 return {a:a.name,b:b.name,f:smooth((t-a.t)/(b.t-a.t))};
}
const hash=(n,seed)=>{let x=(Math.imul(n|0,0x9e3779b1)^seed)>>>0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967295;};
function noise(x,seed){const i=Math.floor(x),f=smooth(x-i);return mix(hash(i,seed)*2-1,hash(i+1,seed)*2-1,f);}
export function calendarWeather(c,humidity,seed=0){
 const profile=climateProfile(c),d=c.dayIndex+c.phase,front=noise(d/.92,seed^0x98bc73),slow=noise(d/3.3,seed^0x6b991),moistSource=noise(d/1.4,seed^0x5eae13),thermal=noise(d/2.1,seed^0x1f23f);
 const pressure=1015+17*front+7*slow-4*(profile.wetness-.5);
 const low=C((1015-pressure)/17),rising=C(Math.abs(noise((d+.10)/.92,seed^0x98bc73)-noise((d-.10)/.92,seed^0x98bc73))*2);
 const moisture=C(.26+.31*profile.wetness+.20*C(humidity)+.25*low+.12*moistSource);
 const wind=C(.13+.44*low+.20*rising+.19*Math.abs(slow)+.07*Math.max(0,noise(d/.16,seed^0xf253)));
 const angle=.4+Math.PI*noise(d/2.5,seed^0x19a345)+.32*noise(d/.48,seed^0x6231);
 const precip=smooth((moisture-.50)/.25)*smooth((1013-pressure)/13),temperature=profile.temp+thermal*4.2+3.8*Math.cos((c.phase-.56)*Math.PI*2);
 const snowFraction=c.season==="winter"?1-smooth((temperature+1)/4):0;
 const rain=precip*(1-snowFraction),snow=precip*snowFraction;
 const convective=c.season==="summer"?smooth((temperature-24)/7)*smooth((moisture-.61)/.18)*smooth((1010-pressure)/9):0,storm=C(convective*rain*1.4);
 const cloud=C(.12+.56*low+.32*moisture+.18*precip),fog=C(smooth((humidity-.57)/.35)*smooth((moisture-.42)/.26)*(1-wind)*(.32+.68*(1-Math.max(0,Math.sin(c.phase*Math.PI))))+.16*precip);
 const name=storm>.20?"storm":snow>.11&&snow>=rain?"snow":rain>.11?"rain":fog>.47?"fog":wind>.65?"wind":cloud>.43?"cloudy":"clear";
 return {name,strength:C(.28+.50*wind+.35*Math.max(rain,snow),.20,1),pressure,moisture,angle,wind,cloud,rain,snow,fog,storm,tempAnomaly:thermal*4.2};
}
