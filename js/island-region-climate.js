// Pure dimensional Gregorian clock and solar/radiation boundary.
const R=Math.PI/180,ENV=Object.freeze({latitudeDeg:42,solarConstant:1361,stefanBoltzmann:5.670374419e-8});
export function solarPosition(cal,phase=cal.phase,latitude=ENV.latitudeDeg){
 const start=Date.UTC(cal.year,0,1),days=(Date.UTC(cal.year+1,0,1)-start)/86400000,n=(Date.UTC(cal.year,cal.month-1,cal.day)-start)/86400000;
 const g=2*Math.PI/days*(n+phase-.5),decl=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
 const equation=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
 const lat=latitude*R,h=(phase-.5+equation/1440)*2*Math.PI,sinE=Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.cos(h);
 const east=-Math.cos(decl)*Math.sin(h),north=Math.cos(lat)*Math.sin(decl)-Math.sin(lat)*Math.cos(decl)*Math.cos(h);
 const az=(Math.atan2(east,north)/R+360)%360,lim=-(Math.sin(.833*R)+Math.sin(lat)*Math.sin(decl))/(Math.cos(lat)*Math.cos(decl)),hs=Math.acos(C(lim,-1,1));
 return {declinationDeg:decl/R,equationMinutes:equation,altitudeDeg:Math.asin(C(sinE,-1,1))/R,azimuthDeg:az,vector:[east,sinE,-north],cosZenith:Math.max(0,sinE),dayLength:hs/Math.PI,sunrisePhase:.5-equation/1440-hs/(2*Math.PI),sunsetPhase:.5-equation/1440+hs/(2*Math.PI),distanceFactor:1+.033*Math.cos(2*Math.PI*n/days)};
}
export function saturationVaporPa(t){return 610.94*Math.exp(17.625*C(t,-60,65)/(243.04+C(t,-60,65)));}
export function radiationBudget(solar,{cloud=0,shade=0,albedo=.20,airTemp=13,surfaceTemp=13,humidity=.55,normal=[0,1,0]}={}){
 const cos=solar.cosZenith||0,toa=ENV.solarConstant*(solar.distanceFactor||1)*cos;
 const clear=cos>0?Math.exp(-.16/Math.max(.065,cos)):0,covered=C(cloud),transmission=Math.exp(-2.2*covered*covered);
 const incident=Math.max(0,solar.vector[0]*normal[0]+solar.vector[1]*normal[1]+solar.vector[2]*normal[2]);
 const directUnshaded=Math.max(0,ENV.solarConstant*(solar.distanceFactor||1)*clear*transmission*incident),direct=directUnshaded*(1-C(shade));
 const diffuseUnshaded=toa*(.10+.27*covered),diffuse=diffuseUnshaded*(1-.25*C(shade)),short=Math.max(0,(direct+diffuse)*(1-C(albedo,0,.95)));
 const Tk=C(airTemp,-60,70)+273.15,Ts=C(surfaceTemp,-60,85)+273.15,actualHpa=saturationVaporPa(airTemp)*C(humidity)/100;
 const emissivity=C(1.24*Math.pow(Math.max(.02,actualHpa)/Tk,1/7),.45,.98),sky=emissivity+(1-emissivity)*covered*covered;
 const down=sky*ENV.stefanBoltzmann*Tk**4,up=.96*ENV.stefanBoltzmann*Ts**4,long=down-up;
 return {direct,diffuse,directUnshaded,diffuseUnshaded,shortwave:short,longwave:long,net:short+long,albedo:C(albedo,0,.95),skyEmissivity:sky,toa};
}
export const DAY_SECONDS=86400,DAY_MS=86400000,EPOCH_MS=Date.UTC(2026,3,15),INITIAL_PHASE=.34;
export const SEASONS=Object.freeze(["spring","summer","autumn","winter"]);
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=C(x);return x*x*(3-2*x);},mix=(a,b,f)=>a+(b-a)*f;
const temp=[-7,-5,7,14,20,24,27,25,20,12,4,-6],length=[.37,.43,.50,.55,.60,.65,.64,.59,.52,.47,.41,.38],wet=[.38,.40,.55,.61,.65,.70,.75,.68,.46,.40,.47,.42];
const pad=n=>String(n).padStart(2,"0");
export const seasonOfMonth=m=>m>=3&&m<=5?"spring":m>=6&&m<=8?"summer":m>=9&&m<=11?"autumn":"winter";
function dateParts(time){const d=new Date(time);if(!Number.isFinite(d.valueOf()))throw Error("Calendar date out of range");return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate(),weekday:d.getUTCDay()};}
export function islandCalendar(seconds,offsetDays=0){
 const elapsed=INITIAL_PHASE+seconds/DAY_SECONDS,index=Math.floor(elapsed)+offsetDays,phase=elapsed-Math.floor(elapsed),date=dateParts(EPOCH_MS+index*DAY_MS),minutes=Math.min(1439,Math.floor(phase*1440+1e-8));
 return {...date,dayIndex:index,phase,hour:Math.floor(minutes/60),minute:minutes%60,date:date.year+"-"+pad(date.month)+"-"+pad(date.day),clock:pad(Math.floor(minutes/60))+":"+pad(minutes%60),season:seasonOfMonth(date.month)};
}
const mid={spring:[3,15],summer:[6,15],autumn:[9,15],winter:[0,15]}; // zero-based months: Apr/Jul/Oct/Jan.
export function seasonOffset(seconds,offset,season){
 const c=islandCalendar(seconds,offset),[m,d]=mid[season];let goal=Date.UTC(c.year,m,d),now=EPOCH_MS+c.dayIndex*DAY_MS;if(goal<now){if(c.season===season)return offset;goal=Date.UTC(c.year+1,m,d);}
 return offset+Math.round((goal-now)/DAY_MS);
}
function between(c,monthValues){
 const current=Date.UTC(c.year,c.month-1,c.day)+c.phase*DAY_MS,center=Date.UTC(c.year,c.month-1,15),prev=current<center;
 const a=prev?Date.UTC(c.year,c.month-2,15):center,b=prev?center:Date.UTC(c.year,c.month,15),i=prev?(c.month+10)%12:c.month-1,j=(i+1)%12;
 return mix(monthValues[i],monthValues[j],smooth((current-a)/(b-a)));
}
export function climateProfile(c){return {temp:between(c,temp),dayLength:solarPosition(c).dayLength,wetness:between(c,wet)};}
export function seasonalBlend(c){
 const t=Date.UTC(c.year,c.month-1,c.day)+c.phase*DAY_MS,centers=[];
 for(let y=c.year-1;y<=c.year+1;y++)for(const s of SEASONS){const [m,d]=mid[s];centers.push({name:s,t:Date.UTC(y,m,d)});}centers.sort((a,b)=>a.t-b.t);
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
