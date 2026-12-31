// Reduced-order SI control volumes for the regional solver. All intensive
// temperatures are reconstructed from conserved extensive enthalpy, not stored
// as an unrelated state. Liquid water at 0 C is the common enthalpy datum.
// No empirical energy resets. Air is an effective fixed-depth local column;
// its boundary exchange is an explicit external flux, not closed atmosphere CFD.
import {createVolumeLedger,createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.2.0";
import {BIO_FIELDS,initialBio,canopyFraction,createBiochemistry} from "./island-biochemical.js?v=0.0.2.0";
import {AIR_MECHANICAL_FIELDS,createAirMechanics} from "./island-air-mechanics.js?v=0.0.2.0";
import {GRAVITY_FIELDS,geometryPotential,createTerrainEnergy} from "./island-terrain-energy.js?v=0.0.2.0";
import {BUILD_FIELDS} from "./island-regional-buildings.js?v=0.0.2.0";
import {AGENT_FIELDS} from "./island-regional-agents.js?v=0.0.2.0";
import {FOODWEB_FIELDS} from "./island-regional-foodweb.js?v=0.0.2.0";
import {ITEM_FIELDS} from "./island-regional-items.js?v=0.0.2.0";
import {TREE_FIELDS} from "./island-region-trees.js?v=0.0.2.0";
import {WILD_FIELDS} from "./island-regional-diversity.js?v=0.0.2.0";
import {LAKE_FIELDS} from "./island-regional-lake.js?v=0.0.2.0";
import {MATRIC_FIELDS,initialMatric,createMatricEnergy} from "./island-soil-hydraulics.js?v=0.0.2.0";
import {EROSION_FIELDS} from "./island-regional-erosion.js?v=0.0.2.0";
export const THERMO=Object.freeze({water:4186,ice:2100,dryAir:1005,vapor:1850,fusion:333700,vaporization:2450000,gravity:9.81});
export const MEDIA=Object.freeze(["surface","root","vadose","aquifer","pool"]);
export const COLUMN_SCHEMA=Object.freeze([
 {name:"dryAir",group:"dryAir"},{name:"vapor",group:"water"},{name:"cloud",group:"water"},{name:"cloudIce",group:"water"},
 {name:"airH",group:"energy",nonnegative:false},{name:"cloudH",group:"energy",nonnegative:false},
 ...MEDIA.flatMap(p=>[{name:p+"Water",group:"water"},{name:p+"Ice",group:"water"},{name:p+"H",group:"energy",nonnegative:false}]),...BIO_FIELDS,...AIR_MECHANICAL_FIELDS,...GRAVITY_FIELDS,...BUILD_FIELDS,...AGENT_FIELDS,...FOODWEB_FIELDS,...ITEM_FIELDS,...WILD_FIELDS,...TREE_FIELDS,...LAKE_FIELDS,...EROSION_FIELDS,...MATRIC_FIELDS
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
export function saturationKg(T,volume){const C=clamp(T,-70,75),p=C<0?611.15*Math.exp(22.452*C/(272.55+C)):610.94*Math.exp(17.625*C/(243.04+C));return volume*p/(461.5*(C+273.15));}
export function makeColumns({count,area=1,airDepth=50,initialTemp=13,humidity=.6,waterDepths={},matrixDepths={surface:.12,root:.6,vadose:.8,aquifer:1.6,pool:0},volumetricSoilCapacity=1.2e6,biology={},mechanics=false,terrainGeometry=null,builtInitial={},foodWeb=false}={}){
 if(![area,airDepth,volumetricSoilCapacity].every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(initialTemp)||!Number.isFinite(humidity)||humidity<0||humidity>1)throw Error("Invalid column geometry");
 const airVolume=area*airDepth,mat=Object.fromEntries(MEDIA.map(p=>[p,area*(matrixDepths[p]??0)*volumetricSoilCapacity])),initial={};
 const fill=v=>new Float64Array(count).fill(v);
 // The bottom soil is not welded thermally to the surface lake water. Move
 // most surface mineral heat capacity to the lake bed/root in the initial
 // mapped basin. A thin residual matrix remains for a dried basin.
 function matrixCapacity(p,i){const basin=terrainGeometry?.poolCover?.[i]??0,split=basin?mat.surface*.92:0;return mat[p]+(p==="root"?split:p==="surface"?-split:0);}
 Object.assign(initial,initialBio(count,{airVolume,initialTemp,...biology}));
 initial.dryAir=fill(1.2*airVolume-initial.co2C[0]-initial.co2O[0]-initial.o2[0]);initial.vapor=fill(saturationKg(initialTemp,airVolume)*humidity);initial.cloud=fill(0);initial.cloudIce=fill(0);initial.cloudH=fill(0);
 initial.airH=fill(((initial.dryAir[0]+initial.co2C[0]+initial.co2O[0]+initial.o2[0])*CA+initial.vapor[0]*CV)*initialTemp+LV*initial.vapor[0]);
 for(const p of MEDIA){const depth=waterDepths[p]??0,m=typeof depth==="number"?fill(depth):Float64Array.from(depth);if(m.length!==count||m.some(v=>!Number.isFinite(v)||v<0))throw Error("Invalid water depth "+p);for(let i=0;i<count;i++)m[i]*=area*1000;initial[p+"Water"]=initialTemp<0?fill(0):m;initial[p+"Ice"]=initialTemp<0?m:fill(0);initial[p+"H"]=m.map((v,i)=>waterEnthalpy(initial[p+"Water"][i],initial[p+"Ice"][i],initialTemp,matrixCapacity(p,i)));}
 Object.assign(initial,builtInitial);const soilPorosity=terrainGeometry?.porosity??.43;Object.assign(initial,initialMatric(count,area,soilPorosity,initial));
 const gravitationalGeometry=terrainGeometry?geometryPotential(terrainGeometry.elevation,area,airDepth,terrainGeometry):null;if(gravitationalGeometry){if(gravitationalGeometry.elevation.length!==count)throw Error("Terrain count mismatch");Object.assign(initial,gravitationalGeometry.initial(initial));}
 const ledger=createVolumeLedger(count,COLUMN_SCHEMA,initial),f=ledger.fields,gravity=gravitationalGeometry?createTerrainEnergy({geometry:gravitationalGeometry,ledger,schema:COLUMN_SCHEMA}):null,matric=createMatricEnergy({ledger,schema:COLUMN_SCHEMA,area,porosity:soilPorosity});
 const get=(k,i)=>f[k][i];
 const {dryAir,co2C,co2O,o2,vapor,airH}=f,waterMedia=Object.fromEntries(MEDIA.map(p=>[p,[f[p+"Water"],f[p+"Ice"],f[p+"H"],mat[p]]]));
 function dryMass(i){return dryAir[i]+co2C[i]+co2O[i]+o2[i];}
 function airTemp(i){return (airH[i]-LV*vapor[i])/(CA*dryMass(i)+CV*vapor[i]);}
 function local(p,i){const a=waterMedia[p];return equilibriumWater(a[0][i]+a[1][i],a[2][i],matrixCapacity(p,i));}
 const bio=createBiochemistry({ledger,schema:COLUMN_SCHEMA,count,area,airVolume,airTemp,local,saturationKg,foodWeb}),airMechanics=mechanics?createAirMechanics({ledger,schema:COLUMN_SCHEMA,count,airVolume,saturationKg,gravity}):null;
 function equilibrate(cells=null){phaseBatch(cells);}
 function radiation(i,p,swWm2,lwWm2,dt){
  if(!MEDIA.includes(p)||![swWm2,lwWm2,dt].every(Number.isFinite)||swWm2<0||dt<0)throw Error("Invalid radiation");
  ledger.step([{from:BOUNDARY,to:i,port:"shortwave",q:vector({[p+"H"]:swWm2*area*dt})},{from:BOUNDARY,to:i,port:"longwave",q:vector({[p+"H"]:lwWm2*area*dt})}]);
 }
 function moveWater(i,source,dest,kg){
  if(!MEDIA.includes(source)||!MEDIA.includes(dest)||source===dest||!Number.isFinite(kg)||kg<0)throw Error("Invalid vertical liquid transfer");
  equilibrate();const a=local(source,i),m=Math.min(kg,a.liquid),h=CP*a.T*m;
  if(m)ledger.step([],[{cell:i,q:vector({[source+"Water"]:-m,[dest+"Water"]:m,[source+"H"]:-h,[dest+"H"]:h})}]);gravity?.reconcile({heat:dest+"H"});equilibrate([i]);return m;
 }
 function exchangeHeat(i,a,b,conductance,dt){
  if(a===b||![a,b].every(p=>p==="air"||MEDIA.includes(p))||![conductance,dt].every(x=>Number.isFinite(x)&&x>=0))throw Error("Invalid conduction");
  const info=p=>p==="air"?{T:airTemp(i),capacity:CA*dryMass(i)+CV*get("vapor",i),key:"airH"}:(()=>{const v=local(p,i);return {T:v.T,capacity:matrixCapacity(p,i)+CP*v.liquid+CI*v.ice,key:p+"H"};})();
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
  const vaporH=LV+CV*d.T,capacity=matrixCapacity(p,i)+CP*d.liquid;
  // Limit by available sensible energy above 0 C and current vapor capacity.
  const m=Math.min(kg,d.liquid,Math.max(0,saturationKg(a,airVolume)-get("vapor",i)),capacity*d.T/vaporH);
  if(m>0){airMechanics?.snapshot();ledger.step([],[{cell:i,q:vector({[p+"Water"]:-m,vapor:m,[p+"H"]:-vaporH*m,airH:vaporH*m})}]);airMechanics?.massExchange();gravity?.reconcile({heat:p+"H"});equilibrate([i]);}return m;
 }
 function condense(i,kg=Infinity){
  if(kg<0||(!Number.isFinite(kg)&&kg!==Infinity))throw Error("Invalid condensation");
  const T=airTemp(i),v=get("vapor",i),excess=v-saturationKg(T,airVolume);
  if(excess<=0)return 0;
  // Condensation warms air, raising its saturation capacity. Find the
  // equilibrium amount instead of condensing the entire initial excess.
  const dry=CA*dryMass(i),H=get("airH",i),cloudSpecific=T<0?CI*T-LF:CP*T;
  let lo=0,hi=Math.min(v,kg,excess);
  for(let n=0;n<42;n++){const m=(lo+hi)/2,remaining=v-m,t=(H-cloudSpecific*m-LV*remaining)/(dry+CV*remaining);if(remaining>saturationKg(t,airVolume))lo=m;else hi=m;}
  const m=lo;if(m>0)ledger.step([],[{cell:i,q:vector({vapor:-m,[T<0?"cloudIce":"cloud"]:m,airH:-cloudSpecific*m,cloudH:cloudSpecific*m})}]);gravity?.reconcile({heat:"airH"});return m;
 }
 function rain(i,p,kg){
  if(!MEDIA.includes(p)||!Number.isFinite(kg)||kg<0)throw Error("Invalid precipitation");const stock=get("cloud",i)+get("cloudIce",i),m=Math.min(stock,kg);if(m<=0)return 0;
  const ratio=m/stock,liquid=get("cloud",i)*ratio,ice=get("cloudIce",i)*ratio,h=get("cloudH",i)*ratio;airMechanics?.snapshot();ledger.step([],[{cell:i,q:vector({cloud:-liquid,cloudIce:-ice,[p+"Water"]:liquid,[p+"Ice"]:ice,cloudH:-h,[p+"H"]:h})}]);airMechanics?.massExchange();gravity?.reconcile({heat:p+"H"});equilibrate();return m;
 }
 function vaporBoundary(i,kg,T,port="regional-vapor",wind={}){
  if(![kg,T].every(Number.isFinite))throw Error("Invalid vapor boundary");
  const h=LV+CV*(kg>=0?T:airTemp(i)),m=kg>=0?kg:Math.min(-kg,get("vapor",i));if(m<=0)return 0;
  airMechanics?.snapshot();ledger.step([{from:kg>0?BOUNDARY:i,to:kg>0?i:BOUNDARY,port,q:vector({vapor:m,airH:h*m})}]);airMechanics?.massExchange({boundary:true,...wind});gravity?.reconcile({boundary:true,only:["air","cloud"]});return kg>=0?m:-m;
 }
 function lateralWater(p,faces,amounts){
  if(!MEDIA.includes(p)||faces.from.length!==amounts.length)throw Error("Invalid lateral water flux");
  equilibrate();const packets=[];
  for(let j=0;j<amounts.length;j++){const q=amounts[j];if(!Number.isFinite(q))throw Error("Invalid face volume");if(q===0)continue;const from=q>0?faces.from[j]:faces.to[j],to=q>0?faces.to[j]:faces.from[j],m=Math.abs(q),t=local(p,from).T;packets.push({from,to,q:vector({[p+"Water"]:m,[p+"H"]:m*CP*t})});}
  ledger.step(packets);gravity?.reconcile({heat:p+"H"});equilibrate();
 }
 // Batched physical column interval. Adjacent processes are split by
 // physically defined transfer type; each pass uses one immutable donor
 // snapshot, commits once, and then updates the next process. Never call
 // a full-volume ledger commit separately for every cell in a large grid.
 const precipitationLiquid=new Float32Array(count),precipitationIce=new Float32Array(count),roofShortwave=new Float64Array(count),batch=createFluxBatch(COLUMN_SCHEMA.length,Math.max(64,count*2),Math.max(128,count*4));
 const single=[0],singleQ=[0],double=[0,0],doubleQ=[0,0],quad=[0,0,0,0],quadQ=[0,0,0,0],heatKeys=Object.fromEntries(MEDIA.map(p=>[p,indexes[p+"H"]]));
 const waterKeys=Object.fromEntries(MEDIA.map(p=>[p,indexes[p+"Water"]])),iceKeys=Object.fromEntries(MEDIA.map(p=>[p,indexes[p+"Ice"]]));
 const xfer1=(i,k,q,port)=>{if(q===0)return;single[0]=k;singleQ[0]=q;batch.add(BOUNDARY,i,single,singleQ,port);};
 const reaction2=(i,k1,k2,q)=>{if(q===0)return;double[0]=k1;double[1]=k2;doubleQ[0]=-q;doubleQ[1]=q;batch.add(i,i,double,doubleQ);};
 const reaction4=(i,k1,k2,k3,k4,m,h)=>{if(m===0)return;quad[0]=k1;quad[1]=k2;quad[2]=k3;quad[3]=k4;quadQ[0]=-m;quadQ[1]=m;quadQ[2]=-h;quadQ[3]=h;batch.add(i,i,quad,quadQ);};
 function commit(){if(batch.view().size)ledger.stepBatch(batch);batch.reset();}
 function phaseBatch(cells=null){const N=cells?.length??count;if(gravitationalGeometry)for(let j=0;j<N;j++){const i=cells?cells[j]:j;const m=f.roofWater[i]+f.roofIce[i];if(m>0){const d=clamp(-f.roofH[i]/LF,0,m)-f.roofIce[i];reaction2(i,indexes.roofWater,indexes.roofIce,d);}}for(let j=0;j<N;j++){const i=cells?cells[j]:j,m=f.cloud[i]+f.cloudIce[i],h=f.cloudH[i];if(m>0){const d=clamp(-h/LF,0,m)-f.cloudIce[i];reaction2(i,indexes.cloud,indexes.cloudIce,d);}}for(const p of MEDIA){if(p==="root"||p==="vadose")continue;const liq=f[p+"Water"],ice=f[p+"Ice"],H=f[p+"H"];for(let j=0;j<N;j++){const i=cells?cells[j]:j,m=liq[i]+ice[i],h=H[i];if(ice[i]===0&&h>=0||liq[i]===0&&h<=-LF*m)continue;const d=clamp(-h/LF,0,m)-ice[i];reaction2(i,waterKeys[p],iceKeys[p],d);}}commit();matric.reconcile(cells);}
 function advanceBatch(dt,forcing={},geometry={}){
  if(!Number.isFinite(dt)||dt<=0)throw Error("Invalid physical interval");roofShortwave.fill(0);
  const value=(k,i,defaultValue)=>{const v=forcing[k],n=v===undefined?defaultValue:typeof v==="number"?v:v[i];if(!Number.isFinite(n))throw Error("Nonfinite forcing "+k);return n;};
  const geo=(k,i,defaultValue)=>{const v=geometry[k],n=v===undefined?defaultValue:typeof v==="number"?v:v[i];if(!Number.isFinite(n))throw Error("Nonfinite geometry "+k);return n;};
  const absorption=i=>geo("surfaceOnly",i,0)>.5?"surface":geo("poolCover",i,0)>.5?"pool":"surface";
  // Boundary radiation in W/m² (net reflected shortwave and longwave supplied
  // by renderer-independent atmosphere). External advective exchange is tied
  // to a physical renewal timescale, with signed sensible/vapor energy.
  const renew=-Math.expm1(-dt/1800);airMechanics?.snapshot();
  for(let i=0;i<count;i++){
    const p=absorption(i),a=airTemp(i),T=value("regionalTemp",i,a),rh=clamp(value("regionalRH",i,.6),0,1),v=get("vapor",i),target=saturationKg(T,airVolume)*rh,change=(target-v)*renew,sw=value("shortwave",i,0),lw=value("longwave",i,0);
    if(sw<0)throw Error("Absorbed shortwave cannot be negative");
    const roof=geo("roofCover",i,0)>.5,capture=p==="surface"&&!roof&&geo("poolCover",i,0)<.5?canopyFraction(bio.aboveground(i)+(geometry.diversity?.landPlants[i]??0)+(geometry.trees?.leaf[i]??0)*3,area):0,incident=sw*area*dt,aqueous=foodWeb&&!roof?Math.min(.48,1-Math.exp(-120*(get("algaeC",i)+(geometry.diversity?.waterPlants[i]??0))))*(get("surfaceWater",i)>.5?1:0):0;
    const transmitted=!roof&&p==="surface"&&get("poolWater",i)>0?Math.exp(-(0.6+80*get("algaeC",i)/Math.max(.001,get("surfaceWater",i)/1000)+10*(get("waterDetritusC",i)+get("waterDOCC",i))/Math.max(.001,get("surfaceWater",i)/1000)+4*((get("suspendedFine",i)??0)+(get("suspendedCoarse",i)??0))/Math.max(.001,get("surfaceWater",i)/1000))*get("surfaceWater",i)/1000/area)*Math.exp(-4*get("surfaceIce",i)/(1000*area)):0,absorbed=incident*(1-capture)*(1-aqueous);
    if(roof)roofShortwave[i]=absorbed*(1-transmitted);xfer1(i,roof?indexes.buildingH:heatKeys[p],absorbed*(1-transmitted),roof?"shortwave-roof":"shortwave");xfer1(i,heatKeys.pool,absorbed*transmitted,"shortwave-water-depth");xfer1(i,indexes.leafRadiation,incident*capture,"shortwave");xfer1(i,indexes.aquaticRadiation,incident*(1-capture)*aqueous,"shortwave");xfer1(i,roof?indexes.buildingH:heatKeys[p],lw*area*dt,roof?"longwave-roof":"longwave");
    if(change!==0){const h=LV+CV*(change>0?T:a);double[0]=indexes.vapor;double[1]=indexes.airH;doubleQ[0]=Math.abs(change);doubleQ[1]=Math.abs(change)*h;batch.add(change>0?BOUNDARY:i,change>0?i:BOUNDARY,double,doubleQ,"regional-vapor");}
    // Explicit open dry-gas renewal. Carbon/O stocks are tracers with
    // actual mass, not duplicated as inert air. CO2 atoms travel together.
    const dryTarget=1.2*airVolume,ppm=clamp(value("regionalCO2ppm",i,420),100,5000),co2Target=dryTarget*ppm*1e-6*(44/28.97),oxygenTarget=dryTarget*.2314;
    const cChange=(co2Target*12/44-get("co2C",i))*renew,oChange=(oxygenTarget-get("o2",i))*renew,inertChange=(dryTarget-co2Target-oxygenTarget-get("dryAir",i))*renew;
    const gas=(key,q)=>{if(!q)return;double[0]=key;double[1]=indexes.airH;doubleQ[0]=Math.abs(q);doubleQ[1]=Math.abs(q)*CA*(q>0?T:a);batch.add(q>0?BOUNDARY:i,q>0?i:BOUNDARY,double,doubleQ,"regional-dry-gas");};
    gas(indexes.dryAir,inertChange);gas(indexes.o2,oChange);
    if(cChange){const c=Math.abs(cChange),o=c*32/12,sign=cChange>0;batch.add(sign?BOUNDARY:i,sign?i:BOUNDARY,[indexes.co2C,indexes.co2O,indexes.airH],[c,o,(c+o)*CA*(sign?T:a)],"regional-CO2");}
    xfer1(i,indexes.airH,(CA*dryMass(i)+CV*v)*(T-a)*renew,"regional-sensible");
  }
  commit();airMechanics?.massExchange({boundary:true,windX:forcing.windX,windZ:forcing.windZ});gravity?.reconcile({boundary:true,only:["air","cloud"]});airMechanics?.regionalWind(dt,{windX:forcing.windX,windZ:forcing.windZ});phaseBatch();airMechanics?.snapshot();geometry.trees?.photo(dt,forcing);geometry.diversity?.photo(dt);bio.photosynthesize(dt,{calendar:forcing.calendar,porosity:terrainGeometry?.porosity});airMechanics?.massExchange();gravity?.reconcile({heat:"airH",only:["air","root","vadose","plant","mineral","microbe","vadoseSolute"]});phaseBatch();
  // Conductive and turbulent sensible exchanges. Each face uses at most
  // 1/4 of its two-node equilibration transfer, guaranteeing a bounded
  // temperature update when several faces simultaneously meet one node.
  // This under-relaxes unresolved thermal coupling at large time steps.
  const nodes=["root","vadose","aquifer"];
  for(let i=0;i<count;i++){
    const p=absorption(i),a=airTemp(i),airC=CA*dryMass(i)+CV*get("vapor",i),s=local(p,i),sC=matrixCapacity(p,i)+CP*s.liquid+CI*s.ice,wind=Math.max(0,value("windSpeed",i,0));
    if(sC>0&&airC>0&&geo("roofCover",i,0)<=.5){const inv=1/sC+1/airC,q=(a-s.T)/inv*Math.min(.25,-Math.expm1(-(12+7*Math.min(wind,18))*area*inv*dt));reaction2(i,indexes.airH,heatKeys[p],q);}
    if(p==="surface"){
      let last=get("poolWater",i)+get("poolIce",i)>0?"pool":"surface";for(const next of nodes){const x=local(last,i),y=local(next,i),capX=matrixCapacity(last,i)+CP*x.liquid+CI*x.ice,capY=matrixCapacity(next,i)+CP*y.liquid+CI*y.ice,inv=1/capX+1/capY,conductance=area*geo("conductivity",i,1)/(next==="root"?.36:next==="vadose"?.7:1.2),q=(x.T-y.T)/inv*Math.min(.25,-Math.expm1(-conductance*inv*dt));reaction2(i,heatKeys[last],heatKeys[next],q);last=next;}
    }
  }
  commit();phaseBatch();
  airMechanics?.snapshot();
  // Evaporation flux uses a bulk aerodynamic water-vapor deficit; its
  // enthalpy comes from the wet donor, not an independent prescribed cooling.
  for(let i=0;i<count;i++){
    if(geo("roofCover",i,0)>.5)continue;const p=absorption(i),s=local(p,i),a=airTemp(i),v=get("vapor",i),rhoV=v/airVolume,wind=Math.max(.1,value("windSpeed",i,0)),surfaceSat=saturationKg(s.T,1),humidityLimit=Math.max(0,saturationKg(a,airVolume)-v),demand=Math.max(0,surfaceSat-rhoV)*.0015*wind*area*dt,enthalpy=LV+CV*s.T,available=(matrixCapacity(p,i)+CP*s.liquid)*Math.max(0,s.T);
    const m=Math.min(s.liquid,demand,humidityLimit,available/enthalpy);
    if(m>0)reaction4(i,waterKeys[p],indexes.vapor,heatKeys[p],indexes.airH,m,enthalpy*m);
  }
  commit();airMechanics?.massExchange();gravity?.reconcile({heat:"airH",only:["air","surface","pool"]});
  // Saturated near-ground air and the finite lifted fraction both feed
  // condensate. A rising parcel cools approximately adiabatically; its
  // water/latent heat and gravitational lifting work remain real ledger terms.
  for(let i=0;i<count;i++){
    const T=airTemp(i),v=get("vapor",i),excess=v-saturationKg(T,airVolume),height=value("cloudHeight",i,0),lift=value("cloudLift",i,0),cloudT=height>0?Math.max(-60,T-.0065*height):T,cloudSpecific=cloudT<0?CI*cloudT-LF:CP*cloudT;let ground=0;
    if(excess>0){const dry=CA*dryMass(i),H=get("airH",i);let lo=0,hi=Math.min(v,excess);for(let n=0;n<32;n++){const m=(lo+hi)*.5,t=(H-cloudSpecific*m-LV*(v-m))/(dry+CV*(v-m));if(v-m>saturationKg(t,airVolume))lo=m;else hi=m;}ground=lo*(-Math.expm1(-dt/180));}
    const lifted=height>0?Math.max(0,v-ground-saturationKg(cloudT,airVolume*Math.exp(height/8500)))*(-Math.expm1(-Math.max(0,lift)*dt/Math.max(50,height))):0,m=Math.min(v,ground+lifted);
    if(m>0)reaction4(i,indexes.vapor,cloudT<0?indexes.cloudIce:indexes.cloud,indexes.airH,indexes.cloudH,m,cloudSpecific*m);
   }
  commit();gravity?.reconcile({heat:"airH",only:["air","cloud"]});phaseBatch();
  if(forcing.cloudHeight!==undefined){for(let i=0;i<count;i++){const m=f.cloud[i]+f.cloudIce[i];if(m<=0)continue;const targetT=Math.max(-60,airTemp(i)-.0065*value("cloudHeight",i,0)),targetH=m*(targetT<0?CI*targetT-LF:CP*targetT),q=(targetH-f.cloudH[i])*(-Math.expm1(-dt/300));reaction2(i,indexes.airH,indexes.cloudH,q);}commit();phaseBatch();}
  // Subsaturated air evaporates cloud even in the absence of rain. The
  // effective exposed condensate fraction is bounded by uplift and actual
  // moist-air equilibrium; its latent cooling is not a prescribed fade.
  for(let i=0;i<count;i++){const liquid=f.cloud[i],ice=f.cloudIce[i],m=liquid+ice;if(m<=0)continue;const T=airTemp(i),v=f.vapor[i],deficit=saturationKg(T,airVolume)-v;if(deficit<=0)continue;
   const specific=f.cloudH[i]/m,dry=CA*dryMass(i),H=f.airH[i],lift=value("cloudLift",i,0);let a=0,b=Math.min(m,deficit*(-Math.expm1(-dt/600))/(1+Math.max(0,lift)/.15));for(let j=0;j<24;j++){const q=(a+b)*.5,t=(H+specific*q-LV*(v+q))/(dry+CV*(v+q));if(v+q<=saturationKg(t,airVolume))a=q;else b=q;}
   if(a>1e-15){const q=a*(liquid/m),r=a-q;batch.add(i,i,[indexes.cloud,indexes.cloudIce,indexes.cloudH,indexes.vapor,indexes.airH],[-q,-r,-specific*a,a,specific*a]);}
  }
  commit();gravity?.reconcile({heat:"airH",only:["air","cloud"]});phaseBatch();
  airMechanics?.snapshot();
  const fall=-Math.expm1(-dt/1200);precipitationLiquid.fill(0);precipitationIce.fill(0);
  for(let i=0;i<count;i++){
    const p=absorption(i),liquid=get("cloud",i),ice=get("cloudIce",i);
    if(liquid+ice>0){
      const stock=liquid+ice,limit=forcing.precipitationMaxRate===undefined?Infinity:Math.max(0,value("precipitationMaxRate",i,0))*area*dt,fallen=Math.min(stock*fall,limit),specific=get("cloudH",i)/stock,mixLiquid=liquid/stock;
      if(fallen<=1e-15)continue;
      // Falling droplets/crystals first encounter the unsaturated lower column.
      // Evaporation/sublimation transfers cloud enthalpy into moist air, whose
      // larger vapor latent enthalpy cools it. Bound by the cooled saturation
      // equilibrium; neither evaporation nor precipitation invents water.
      const v=get("vapor",i),dry=CA*dryMass(i),H=get("airH",i);let lo=0,hi=fallen;
      if(v<saturationKg(airTemp(i),airVolume))for(let j=0;j<28;j++){const m=(lo+hi)*.5,T=(H+specific*m-LV*(v+m))/(dry+CV*(v+m));if(v+m<=saturationKg(T,airVolume))lo=m;else hi=m;}
      const virga=lo,ground=fallen-virga,rawL=ground*mixLiquid,rawIce=ground-rawL,meltingHeat=Math.max(LF,-specific),warm=airTemp(i),melt=warm>0?Math.min(rawIce*(1-Math.exp(-warm*Math.max(1,value("cloudHeight",i,0))/160)),Math.max(0,(CA*dryMass(i)+CV*v)*warm)/meltingHeat):0,l=rawL+melt,s=rawIce-melt,h=specific*ground+melt*meltingHeat,roof=geo("roofCover",i,0)>.5;
      precipitationLiquid[i]=l;precipitationIce[i]=s;
      batch.add(i,i,[indexes.cloud,roof?indexes.roofWater:waterKeys[p],indexes.cloudIce,roof?indexes.roofIce:iceKeys[p],indexes.cloudH,roof?indexes.roofH:heatKeys[p],indexes.vapor,indexes.airH],[-fallen*mixLiquid,l,-(fallen-fallen*mixLiquid),s,-specific*fallen,h,virga,specific*virga-melt*meltingHeat]);
    }
  }
  commit();airMechanics?.massExchange();gravity?.reconcile({heat:"surfaceH",only:["air","cloud","surface","pool","roof"]});phaseBatch();bio.turnover(dt,{seasonStress:forcing.seasonStress??0,calendar:forcing.calendar,porosity:terrainGeometry?.porosity});airMechanics?.snapshot();bio.respire(dt,{includeLitter:!foodWeb,calendar:forcing.calendar,porosity:terrainGeometry?.porosity});airMechanics?.massExchange();gravity?.reconcile({heat:"rootH",only:["air","root","vadose","plant","litter","mineral","microbe","vadoseSolute"]});phaseBatch();
 }
 function domainCheck(){for(let i=0;i<count;i++){if(!Number.isFinite(airTemp(i)))throw Error("Invalid air temperature");for(const p of MEDIA)if(!Number.isFinite(local(p,i).T))throw Error("Invalid "+p+" temperature");}}
 return {ledger,mat,matrixCapacity,area,airVolume,airTemp,saturationKg:T=>saturationKg(T,airVolume),local,equilibrate,radiation,moveWater,exchangeHeat,evaporate,condense,rain,vaporBoundary,lateralWater,advanceBatch,domainCheck,bio,dryMass,airMechanics,gravity,matric,precipitationLiquid,precipitationIce,roofShortwave};
}
