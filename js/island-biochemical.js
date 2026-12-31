// Extensive elemental and chemical-energy pools in the same control-volume
// ledger as the physical column. Biomass carbohydrate is approximated by
// CH2O: C + H2O-equivalent in biomass; CO2-bound oxygen and O2 are separate
// oxygen accounts. N and P are mineral/organic stocks, not generated at need.
import {createFluxBatch} from "./island-control-volume.js?v=control-1";
export const BIO_FIELDS=Object.freeze([
 {name:"co2C",group:"carbon"},{name:"co2O",group:"oxygen"},{name:"o2",group:"oxygen"},
 ...["plant","litter"].flatMap(p=>[{name:p+"C",group:"carbon"},{name:p+"WE",group:"water"},{name:p+"N",group:"nitrogen"},{name:p+"P",group:"phosphorus"},{name:p+"Chemical",group:"energy"},{name:p+"H",group:"energy",nonnegative:false}]),
 {name:"mineralN",group:"nitrogen"},{name:"mineralP",group:"phosphorus"},{name:"leafRadiation",group:"energy"}
]);
export const BIO=Object.freeze({chemicalJPerKgC:39e6,waterPerC:1.5,oxygenPerC:32/12,carbonNitrogen:25,carbonPhosphorus:200,maxEfficiency:.04,waterCp:4186,vaporCp:1850,latent:2450000});
const C=BIO,clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function initialBio(count,{airVolume,initialTemp,plantC=0,litterC=0,mineralN=0,mineralP=0}={}){
 const arr=(v,name)=>typeof v==="number"?new Float64Array(count).fill(v):ArrayBuffer.isView(v)&&v.length===count?Float64Array.from(v):(()=>{throw Error("Invalid initial "+name)})();
 const a={},airMass=1.2*airVolume,co2Mass=airMass*.00042*(44/28.97);
 a.co2C=arr(co2Mass*12/44,"CO2 C");a.co2O=arr(co2Mass*32/44,"CO2 O");a.o2=arr(airMass*.2314,"O2");
 for(const [p,value] of [["plant",plantC],["litter",litterC]]){
   a[p+"C"]=arr(value,p+" C");a[p+"WE"]=a[p+"C"].map(m=>m*C.waterPerC);a[p+"N"]=a[p+"C"].map(m=>m/C.carbonNitrogen);a[p+"P"]=a[p+"C"].map(m=>m/C.carbonPhosphorus);a[p+"Chemical"]=a[p+"C"].map(m=>m*C.chemicalJPerKgC);a[p+"H"]=a[p+"WE"].map(m=>m*C.waterCp*initialTemp);
 }
 a.mineralN=arr(mineralN,"mineral N");a.mineralP=arr(mineralP,"mineral P");return a;
}
// The same absorbed shortwave cannot both heat the ground and drive biology.
// A bounded Beer-Lambert canopy interception based on live leaf abundance.
export function canopyFraction(plantC,area){return 1-Math.exp(-.5*clamp(plantC/area*2.5,0,8));}
export function createBiochemistry({ledger,schema,count,area,airVolume,airTemp,local,saturationKg}){
 const f=ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),batch=createFluxBatch(schema.length,Math.max(64,count),Math.max(128,count*8));
 const keys=[],values=[];
 function reaction(i,changes){keys.length=values.length=0;for(const name in changes){const q=changes[name];if(q!==0){keys.push(k[name]);values.push(q);}}if(keys.length)batch.add(i,i,keys,values);}
 function commit(){if(batch.view().size)ledger.stepBatch(batch);batch.reset();}
 function photosynthesize(dt){
   if(dt<=0||!Number.isFinite(dt))throw Error("Invalid biochemical step");
   for(let i=0;i<count;i++){
    const light=f.leafRadiation[i];if(light<=0)continue;
    const a=airTemp(i),r=local("root",i),t=clamp((Math.min(a-2,42-a))/14,0,1),wet=clamp(r.liquid/(area*60),0,1),vpd=Math.max(0,saturationKg(a,airVolume)-f.vapor[i]),wue=clamp(.007/(1+vpd/Math.max(.001,saturationKg(a,airVolume)) *1.5),.002,.007),transPerC=1/wue,latentPerKg=C.latent+(C.vaporCp-C.waterCp)*r.T,m=Math.min(light*C.maxEfficiency*t*wet/C.chemicalJPerKgC,light/(C.chemicalJPerKgC+transPerC*latentPerKg),f.co2C[i],f.co2O[i]/C.oxygenPerC,f.mineralN[i]*C.carbonNitrogen,f.mineralP[i]*C.carbonPhosphorus,r.liquid/(transPerC+C.waterPerC),vpd/transPerC);
    const tr=m*transPerC,bound=m*C.waterPerC,h=tr*(C.latent+C.vaporCp*r.T),rootH=(tr+bound)*C.waterCp*r.T,plantH=bound*C.waterCp*r.T,chem=m*C.chemicalJPerKgC,left=light-chem-tr*latentPerKg;
    reaction(i,{co2C:-m,plantC:m,co2O:-m*C.oxygenPerC,o2:m*C.oxygenPerC,mineralN:-m/C.carbonNitrogen,plantN:m/C.carbonNitrogen,mineralP:-m/C.carbonPhosphorus,plantP:m/C.carbonPhosphorus,rootWater:-tr-bound,vapor:tr,plantWE:bound,rootH:-rootH,airH:h+left,plantH,plantChemical:chem,leafRadiation:-light});
   }
   commit();
 }
 function turnover(dt,{seasonStress=0}={}){
   if(!Number.isFinite(dt)||dt<0||!Number.isFinite(seasonStress))throw Error("Invalid turnover");
   const base=-Math.expm1(-dt/(365*86400)*(1+clamp(seasonStress,0,1)*4));
   for(let i=0;i<count;i++){const m=f.plantC[i];if(m<=0)continue;const changes={};for(const key of ["C","WE","N","P","Chemical","H"]){const q=f["plant"+key][i]*base;changes["plant"+key]=-q;changes["litter"+key]=q;}reaction(i,changes);}commit();
 }
 function respire(dt,{includeLitter=true}={}){
   if(!Number.isFinite(dt)||dt<0)throw Error("Invalid respiration");
   for(const p of includeLitter?["plant","litter"]:["plant"]){
    for(let i=0;i<count;i++){
     const carbon=f[p+"C"][i];if(carbon<=0)continue;
     const T=airTemp(i),r=local("root",i),water=clamp(r.liquid/(area*60),0,1),temp=Math.pow(2,clamp((T-20)/10,-4,3)),rate=p==="plant"?1/(150*86400):water/(180*86400),m=Math.min(carbon*(-Math.expm1(-rate*temp*dt)),f.o2[i]/C.oxygenPerC),frac=m/carbon;
     if(m<=0)continue;const we=f[p+"WE"][i]*frac,n=f[p+"N"][i]*frac,ph=f[p+"P"][i]*frac,chemical=f[p+"Chemical"][i]*frac,h=f[p+"H"][i]*frac;
     reaction(i,{[p+"C"]:-m,co2C:m,o2:-m*C.oxygenPerC,co2O:m*C.oxygenPerC,[p+"WE"]:-we,rootWater:we,[p+"N"]:-n,mineralN:n,[p+"P"]:-ph,mineralP:ph,[p+"Chemical"]:-chemical,[p+"H"]:-h,rootH:chemical+h});
    }commit();
   }
 }
 return {photosynthesize,turnover,respire};
}
