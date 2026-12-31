// Reduced-order SI control volumes for the regional solver. All intensive
// temperatures are reconstructed from conserved extensive enthalpy, not stored
// as an unrelated state. Liquid water at 0 C is the common enthalpy datum.
// No empirical energy resets. Air is an effective fixed-depth local column;
// its boundary exchange is an explicit external flux, not closed atmosphere CFD.
import {createVolumeLedger,BOUNDARY} from "./island-control-volume.js?v=control-1";
export const THERMO=Object.freeze({water:4186,ice:2100,dryAir:1005,vapor:1850,fusion:333700,vaporization:2450000,gravity:9.81});
export const MEDIA=Object.freeze(["surface","root","vadose","aquifer","pool"]);
export const COLUMN_SCHEMA=Object.freeze([
 {name:"dryAir",group:"dryAir"},{name:"vapor",group:"water"},{name:"cloud",group:"water"},
 {name:"airH",group:"energy",nonnegative:false},{name:"cloudH",group:"energy",nonnegative:false},
 ...MEDIA.flatMap(p=>[{name:p+"Water",group:"water"},{name:p+"Ice",group:"water"},{name:p+"H",group:"energy",nonnegative:false}])
]);
const indexes=Object.fromEntries(COLUMN_SCHEMA.map((v,i)=>[v.name,i]));
const {water:CP,ice:CI,dryAir:CA,vapor:CV,fusion:LF,vaporization:LV}=THERMO;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function vector(entries){const q=new Float64Array(COLUMN_SCHEMA.length);for(const [k,v] of Object.entries(entries)){if(!Object.hasOwn(indexes,k)||!Number.isFinite(v))throw Error("Invalid column flux");q[indexes[k]]=v;}return q;}
export function equilibriumWater(total,H,matrix=0){
 if(![total,H,matrix].every(Number.isFinite)||total<0||matrix<0||total===0&&matrix===0&&H!==0)throw Error("Invalid water enthalpy");
 if(total===0)return {liquid:0,ice:0,T:matrix>0?H/matrix:0};
 if(H>=0)return {liquid:total,ice:0,T:H/(matrix+CP*total)};
 if(H>=-LF*total){const ice=-H/LF;return {liquid:total-ice,ice,T:0};}
 return {liquid:0,ice:total,T:(H+LF*total)/(matrix+CI*total)};
}
export function waterEnthalpy(liquid,ice,T,matrix=0){return (matrix+CP*liquid+CI*ice)*T-LF*ice;}
export function saturationKg(T,volume){const C=clamp(T,-70,75),p=610.94*Math.exp(17.625*C/(243.04+C));return volume*p/(461.5*(C+273.15));}
export function makeColumns({count,area=1,airDepth=50,initialTemp=13,humidity=.6,waterDepths={},matrixDepths={surface:.12,root:.6,vadose:.8,aquifer:1.6,pool:0},volumetricSoilCapacity=1.2e6}={}){
 if(![area,airDepth,volumetricSoilCapacity].every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(initialTemp)||!Number.isFinite(humidity)||humidity<0||humidity>1)throw Error("Invalid column geometry");
 const airVolume=area*airDepth,mat=Object.fromEntries(MEDIA.map(p=>[p,area*(matrixDepths[p]??0)*volumetricSoilCapacity])),initial={};
 const fill=v=>new Float64Array(count).fill(v);
 initial.dryAir=fill(1.2*airVolume);initial.vapor=fill(saturationKg(initialTemp,airVolume)*humidity);initial.cloud=fill(0);initial.cloudH=fill(0);
 initial.airH=fill((initial.dryAir[0]*CA+initial.vapor[0]*CV)*initialTemp+LV*initial.vapor[0]);
 for(const p of MEDIA){const depth=waterDepths[p]??0;if(!Number.isFinite(depth)||depth<0)throw Error("Invalid water depth "+p);const m=depth*area*1000,ice=initialTemp<0?m:0;initial[p+"Water"]=fill(m-ice);initial[p+"Ice"]=fill(ice);initial[p+"H"]=fill(waterEnthalpy(m-ice,ice,initialTemp,mat[p]));}
 const ledger=createVolumeLedger(count,COLUMN_SCHEMA,initial),f=ledger.fields;
 const get=(k,i)=>f[k][i];
 function airTemp(i){return (get("airH",i)-LV*get("vapor",i))/(CA*get("dryAir",i)+CV*get("vapor",i));}
 function local(p,i){return equilibriumWater(get(p+"Water",i)+get(p+"Ice",i),get(p+"H",i),mat[p]);}
 function equilibrate(){
  const reactions=[];
  for(let i=0;i<count;i++)for(const p of MEDIA){const e=local(p,i),d=e.ice-get(p+"Ice",i);if(d!==0)reactions.push({cell:i,q:vector({[p+"Water"]:-d,[p+"Ice"]:d})});}
  if(reactions.length)ledger.step([],reactions);
 }
 function radiation(i,p,swWm2,lwWm2,dt){
  if(!MEDIA.includes(p)||![swWm2,lwWm2,dt].every(Number.isFinite)||swWm2<0||dt<0)throw Error("Invalid radiation");
  ledger.step([{from:BOUNDARY,to:i,port:"shortwave",q:vector({[p+"H"]:swWm2*area*dt})},{from:BOUNDARY,to:i,port:"longwave",q:vector({[p+"H"]:lwWm2*area*dt})}]);
 }
 function moveWater(i,source,dest,kg){
  if(!MEDIA.includes(source)||!MEDIA.includes(dest)||source===dest||!Number.isFinite(kg)||kg<0)throw Error("Invalid vertical liquid transfer");
  equilibrate();const a=local(source,i),m=Math.min(kg,a.liquid),h=CP*a.T*m;
  if(m)ledger.step([],[{cell:i,q:vector({[source+"Water"]:-m,[dest+"Water"]:m,[source+"H"]:-h,[dest+"H"]:h})}]);return m;
 }
 function exchangeHeat(i,a,b,conductance,dt){
  if(a===b||![a,b].every(p=>p==="air"||MEDIA.includes(p))||![conductance,dt].every(x=>Number.isFinite(x)&&x>=0))throw Error("Invalid conduction");
  const info=p=>p==="air"?{T:airTemp(i),capacity:CA*get("dryAir",i)+CV*get("vapor",i),key:"airH"}:(()=>{const v=local(p,i);return {T:v.T,capacity:mat[p]+CP*v.liquid+CI*v.ice,key:p+"H"};})();
  const x=info(a),y=info(b);if(x.capacity<=0||y.capacity<=0)return 0;
  const inverse=1/x.capacity+1/y.capacity,delta=x.T-y.T,q=delta/inverse*(-Math.expm1(-conductance*inverse*dt));
  // The sensible two-node analytical solution bounds the finite interval.
  // During coexistence (T=0) latent storage increases effective capacity:
  // this is conservative and under-relaxes that interval, not a phase solver.
  ledger.step([],[{cell:i,q:vector({[x.key]:-q,[y.key]:q})}]);return q;
 }
 function evaporate(i,p,kg){
  if(!MEDIA.includes(p)||!Number.isFinite(kg)||kg<0)throw Error("Invalid evaporation");
  equilibrate();const d=local(p,i),a=airTemp(i);
  if(d.T<=0||d.liquid<=0)return 0;
  const vaporH=LV+CV*d.T,capacity=mat[p]+CP*d.liquid;
  // Limit by available sensible energy above 0 C and current vapor capacity.
  const m=Math.min(kg,d.liquid,Math.max(0,saturationKg(a,airVolume)-get("vapor",i)),capacity*d.T/vaporH);
  if(m>0)ledger.step([],[{cell:i,q:vector({[p+"Water"]:-m,vapor:m,[p+"H"]:-vaporH*m,airH:vaporH*m})}]);return m;
 }
 function condense(i,kg=Infinity){
  if(kg<0||(!Number.isFinite(kg)&&kg!==Infinity))throw Error("Invalid condensation");
  const T=airTemp(i),v=get("vapor",i),excess=v-saturationKg(T,airVolume);
  if(excess<=0)return 0;
  // Condensation warms air, raising its saturation capacity. Find the
  // equilibrium amount instead of condensing the entire initial excess.
  const dry=CA*get("dryAir",i),H=get("airH",i),cloudSpecific=CP*T;
  let lo=0,hi=Math.min(v,kg,excess);
  for(let n=0;n<42;n++){const m=(lo+hi)/2,remaining=v-m,t=(H-cloudSpecific*m-LV*remaining)/(dry+CV*remaining);if(remaining>saturationKg(t,airVolume))lo=m;else hi=m;}
  const m=lo;if(m>0)ledger.step([],[{cell:i,q:vector({vapor:-m,cloud:m,airH:-cloudSpecific*m,cloudH:cloudSpecific*m})}]);return m;
 }
 function rain(i,p,kg){
  if(!MEDIA.includes(p)||!Number.isFinite(kg)||kg<0)throw Error("Invalid precipitation");const stock=get("cloud",i),m=Math.min(stock,kg);if(m<=0)return 0;
  const h=get("cloudH",i)*m/stock;ledger.step([],[{cell:i,q:vector({cloud:-m,[p+"Water"]:m,cloudH:-h,[p+"H"]:h})}]);equilibrate();return m;
 }
 function vaporBoundary(i,kg,T,port="regional-vapor"){
  if(![kg,T].every(Number.isFinite))throw Error("Invalid vapor boundary");
  const h=LV+CV*(kg>=0?T:airTemp(i)),m=kg>=0?kg:Math.min(-kg,get("vapor",i));if(m<=0)return 0;
  ledger.step([{from:kg>0?BOUNDARY:i,to:kg>0?i:BOUNDARY,port,q:vector({vapor:m,airH:h*m})}]);return kg>=0?m:-m;
 }
 function lateralWater(p,faces,amounts){
  if(!MEDIA.includes(p)||faces.from.length!==amounts.length)throw Error("Invalid lateral water flux");
  equilibrate();const packets=[];
  for(let j=0;j<amounts.length;j++){const q=amounts[j];if(!Number.isFinite(q))throw Error("Invalid face volume");if(q===0)continue;const from=q>0?faces.from[j]:faces.to[j],to=q>0?faces.to[j]:faces.from[j],m=Math.abs(q),t=local(p,from).T;packets.push({from,to,q:vector({[p+"Water"]:m,[p+"H"]:m*CP*t})});}
  ledger.step(packets);
 }
 function domainCheck(){for(let i=0;i<count;i++){if(!Number.isFinite(airTemp(i)))throw Error("Invalid air temperature");for(const p of MEDIA)if(!Number.isFinite(local(p,i).T))throw Error("Invalid "+p+" temperature");}}
 return {ledger,mat,area,airVolume,airTemp,local,equilibrate,radiation,moveWater,exchangeHeat,evaporate,condense,rain,vaporBoundary,lateralWater,domainCheck};
}
