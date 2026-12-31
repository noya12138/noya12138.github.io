// Extensive elemental and chemical-energy pools in the same control-volume
// ledger as the physical column. Biomass carbohydrate is approximated by
// CH2O: C + H2O-equivalent in biomass; CO2-bound oxygen and O2 are separate
// oxygen accounts. N and P are mineral/organic stocks, not generated at need.
import {createFluxBatch} from "./island-control-volume.js?v=0.0.3.0";
export const BIO_FIELDS=Object.freeze([
 {name:"co2C",group:"carbon"},{name:"co2O",group:"oxygen"},{name:"o2",group:"oxygen"},
 ...["plant","litter"].flatMap(p=>[{name:p+"C",group:"carbon"},{name:p+"WE",group:"water"},{name:p+"N",group:"nitrogen"},{name:p+"P",group:"phosphorus"},{name:p+"Chemical",group:"energy"},{name:p+"H",group:"energy",nonnegative:false}]),
 {name:"mineralN",group:"nitrogen"},{name:"mineralP",group:"phosphorus"},{name:"leafRadiation",group:"energy"},
 // Normalised partition of existing living carbon: dimensionless shares,
 // sum exactly one per cell and never enter C/account totals.
 ...["plantShootShare","plantRootShare","plantReserveShare"].map(name=>({name,group:"plantAllocation"}))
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
 a.plantShootShare=arr(.42,"shoot share");a.plantRootShare=arr(.40,"root share");a.plantReserveShare=arr(.18,"reserve share");a.mineralN=arr(mineralN,"mineral N");a.mineralP=arr(mineralP,"mineral P");return a;
}
// The same absorbed shortwave cannot both heat the ground and drive biology.
// A bounded Beer-Lambert canopy interception based on live leaf abundance.
export function canopyFraction(plantC,area){return 1-Math.exp(-.5*clamp(plantC/area*2.5,0,8));}
export function createBiochemistry({ledger,schema,count,area,airVolume,airTemp,local,saturationKg,foodWeb=false}){
 const f=ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),batch=createFluxBatch(schema.length,Math.max(64,count),Math.max(128,count*8));
 const keys=[],values=[],day=86400,rate=(r,dt)=>-Math.expm1(-Math.max(0,r)*dt/day);
 function reaction(i,changes){keys.length=values.length=0;for(const name in changes){const q=changes[name];if(q!==0){keys.push(k[name]);values.push(q);}}if(keys.length)batch.add(i,i,keys,values);}
 function commit(){if(batch.view().size)ledger.stepBatch(batch);batch.reset();}
 function allocation(i,total=f.plantC[i]){return {shoot:total*f.plantShootShare[i],root:total*f.plantRootShare[i],reserve:total*f.plantReserveShare[i]};}
 function aboveground(i){return f.plantC[i]*f.plantShootShare[i];}
 function canopy(){return Float32Array.from(f.plantC,(v,i)=>v*f.plantShootShare[i]);}
 function allocationChanges(i,q){const total=q.shoot+q.root+q.reserve;if(total<0||!Number.isFinite(total))throw Error("Invalid plant organ masses");const a=total>1e-15?clamp(q.shoot/total,0,1):.42,b=total>1e-15?clamp(q.root/total,0,1-a):.40,ds=a-f.plantShootShare[i],dr=b-f.plantRootShare[i];return {plantShootShare:ds,plantRootShare:dr,plantReserveShare:-ds-dr};}
 function rootEnvironment(i,porosity=null){const r=local("root",i),v=local("vadose",i),cap=Math.max(1,area*600*(porosity?.[i]??.43)),sat=clamp((r.liquid+r.ice)/cap,0,2),pore=Math.max(0,1-sat),oxygen=foodWeb?clamp(f.soilO2[i]/Math.max(.0001,cap/1000*Math.max(.015,pore)*.16),0,1):1,aeration=clamp((1.08-sat)/.30,0,1)*oxygen,wet=clamp(r.liquid/(area*60),0,1);return {r,v,cap,sat,wet,aeration};}
 function photosynthesize(dt,{calendar=null,porosity=null}={}){
   if(dt<=0||!Number.isFinite(dt))throw Error("Invalid biochemical step");
   for(let i=0;i<count;i++){
    const light=f.leafRadiation[i];if(light<=0)continue;
    const a=airTemp(i),env=rootEnvironment(i,porosity),r=env.r,root=allocation(i),winter=calendar?.season==="winter"?.32:1,t=clamp((Math.min(a-2,42-a))/14,0,1)*winter,deepFrac=clamp(root.root/Math.max(.00001,f.plantC[i])*.25,0,.18)*clamp(env.v.liquid/(area*20),0,1),rootFrac=1-deepFrac,sourceT=r.T*rootFrac+env.v.T*deepFrac,wet=env.wet*rootFrac+clamp(env.v.liquid/(area*40),0,1)*deepFrac,vpd=Math.max(0,saturationKg(a,airVolume)-f.vapor[i]),wue=clamp(.007/(1+vpd/Math.max(.001,saturationKg(a,airVolume))*1.5),.002,.007),transPerC=1/wue,latentPerKg=C.latent+(C.vaporCp-C.waterCp)*sourceT;
    const activity=clamp(root.shoot/Math.max(.000001,f.plantC[i]*.20),0,1)*clamp(root.root/Math.max(.000001,f.plantC[i]*.18),0,1);
    // No photosynthetic resurrection of an empty patch. Wild seed banks
    // provide true new organisms; background turf requires surviving tissue.
    const m=f.plantC[i]>1e-12?Math.min(light*C.maxEfficiency*t*wet*env.aeration*activity/C.chemicalJPerKgC,light/(C.chemicalJPerKgC+transPerC*latentPerKg),f.co2C[i],f.co2O[i]/C.oxygenPerC,f.mineralN[i]*C.carbonNitrogen,f.mineralP[i]*C.carbonPhosphorus,r.liquid/((transPerC+C.waterPerC)*rootFrac),deepFrac?env.v.liquid/((transPerC+C.waterPerC)*deepFrac):Infinity,vpd/transPerC):0;
    const tr=m*transPerC,bound=m*C.waterPerC,h=tr*(C.latent+C.vaporCp*sourceT),rootH=(tr+bound)*rootFrac*C.waterCp*r.T,vadoseH=(tr+bound)*deepFrac*C.waterCp*env.v.T,plantH=bound*C.waterCp*sourceT,chem=m*C.chemicalJPerKgC,left=light-chem-tr*latentPerKg;
    const below=clamp(.35+.25*(1-wet),.24,.58),reserve=calendar?.season==="autumn"?.30:.20,above=1-below-reserve,organ=allocationChanges(i,{shoot:root.shoot+m*above,root:root.root+m*below,reserve:root.reserve+m*reserve});
    reaction(i,{co2C:-m,plantC:m,co2O:-m*C.oxygenPerC,o2:m*C.oxygenPerC,mineralN:-m/C.carbonNitrogen,plantN:m/C.carbonNitrogen,mineralP:-m/C.carbonPhosphorus,plantP:m/C.carbonPhosphorus,rootWater:-(tr+bound)*rootFrac,vadoseWater:-(tr+bound)*deepFrac,vapor:tr,plantWE:bound,rootH:-rootH,vadoseH:-vadoseH,airH:h+left,plantH,plantChemical:chem,leafRadiation:-light,...organ});
   }
   commit();
 }
 function turnover(dt,{seasonStress=0,calendar=null,porosity=null}={}){
   if(!Number.isFinite(dt)||dt<0||!Number.isFinite(seasonStress))throw Error("Invalid turnover");
   for(let i=0;i<count;i++){const c=f.plantC[i];if(c<=0)continue;const o=allocation(i),env=rootEnvironment(i,porosity),T=airTemp(i),stress=Math.max(clamp(seasonStress,0,1),1-env.wet,1-env.aeration,clamp((T-34)/10,0,1)),cold=calendar?.season==="winter"||T<0,autumn=calendar?.season==="autumn",leaf=o.shoot*rate(.004+.045*stress+(cold?.035:autumn?.012:0),dt),root=o.root*rate(.0009+.009*stress,dt),reserve=o.reserve*rate(.0003+.001*stress,dt),m=leaf+root+reserve,frac=m/c;
    const changes={};for(const key of ["C","WE","N","P","Chemical","H"]){const q=f["plant"+key][i]*frac;changes["plant"+key]=-q;changes["litter"+key]=q;}
    let shoot=o.shoot-leaf,roots=o.root-root,stock=o.reserve-reserve;
    // Perennial shoot replacement comes from existing nonstructural stores.
    if(!cold&&!autumn&&T>5&&env.wet>.25&&env.aeration>.25&&shoot<(c-m)*.44){const flush=Math.min((c-m)*.44-shoot,stock*rate(.08*env.wet*env.aeration,dt));shoot+=flush;stock-=flush;}
    // Senescent foliage partially retranslocates scarce N/P; all residual
    // nutrients enter actual detritus. No direct C or mineral synthesis.
    const nBack=changes.litterN*(leaf/Math.max(1e-12,m))*.42,pBack=changes.litterP*(leaf/Math.max(1e-12,m))*.5;changes.litterN-=nBack;changes.plantN+=nBack;changes.litterP-=pBack;changes.plantP+=pBack;
    reaction(i,{...changes,...allocationChanges(i,{shoot,root:roots,reserve:stock})});
   }commit();
 }
 function respire(dt,{includeLitter=true,calendar=null}={}){
   if(!Number.isFinite(dt)||dt<0)throw Error("Invalid respiration");
   for(const p of includeLitter?["plant","litter"]:["plant"]){
    for(let i=0;i<count;i++){
     const carbon=f[p+"C"][i];if(carbon<=0)continue;const T=airTemp(i),r=local("root",i),water=clamp(r.liquid/(area*60),0,1),temp=Math.pow(2,clamp((T-20)/10,-4,3)),o=p==="plant"?allocation(i):null,dormant=calendar?.season==="winter"?.35:1,target=Math.min(carbon,p==="plant"?(o.shoot*rate(.012*dormant*temp,dt)+o.root*rate(.006*dormant*temp,dt)+o.reserve*rate(.002*dormant*temp,dt)):carbon*rate(water*temp/180,dt)),below=p==="plant"&&foodWeb?Math.min(target,o.root*rate(.006*dormant*temp,dt)):p==="litter"&&foodWeb?target:0,mSoil=Math.min(below,f.soilO2[i]/C.oxygenPerC),mAir=Math.min(target-below,f.o2[i]/C.oxygenPerC),m=mSoil+mAir,frac=m/carbon;
     if(m<=0)continue;const we=f[p+"WE"][i]*frac,n=f[p+"N"][i]*frac,ph=f[p+"P"][i]*frac,chemical=f[p+"Chemical"][i]*frac,h=f[p+"H"][i]*frac,changes={[p+"C"]:-m,co2C:mAir,o2:-mAir*C.oxygenPerC,co2O:mAir*C.oxygenPerC,[p+"WE"]:-we,rootWater:we,[p+"N"]:-n,mineralN:n,[p+"P"]:-ph,mineralP:ph,[p+"Chemical"]:-chemical,[p+"H"]:-h,rootH:chemical+h};
     if(foodWeb){changes.soilDIC=mSoil;changes.soilO2=-mSoil*C.oxygenPerC;changes.soilCO2O=mSoil*C.oxygenPerC;}
     if(o){let left=m;for(const k of ["reserve","shoot","root"]){const q=Math.min(left,o[k]);o[k]-=q;left-=q;}Object.assign(changes,allocationChanges(i,o));}reaction(i,changes);
    }commit();
   }
 }
 // Call once per cell after an actual aggregate plant carbon withdrawal.
 // The total C is maintained by the consumer's ordinary ledger conversion;
 // only its internal allocation changes. Herbivory/harvest preferentially
 // takes shoots, while microbial mutualists draw carbohydrate reserves.
 function harvestPartition(i,removedC,reserveFirst=false){if(!Number.isFinite(removedC)||removedC<=0)return;const o=allocation(i,f.plantC[i]+removedC);const reserveTarget=typeof reserveFirst==="number"?clamp(reserveFirst,0,removedC):reserveFirst?removedC:0;function take(value,order){let left=value;for(const key of order){const m=Math.min(o[key],left);o[key]-=m;left-=m;}}take(reserveTarget,["reserve","shoot","root"]);take(removedC-reserveTarget,["shoot","reserve","root"]);reaction(i,allocationChanges(i,o));}
 function removeCanopyBatch(entries){for(const [i,m,reserve] of entries)harvestPartition(i,m,reserve);commit();}
 function removeCanopy(i,m,reserve=false){removeCanopyBatch([[i,m,reserve]]);}
 function audit(){let maxAllocationError=0;for(let i=0;i<count;i++)maxAllocationError=Math.max(maxAllocationError,Math.abs(f.plantShootShare[i]+f.plantRootShare[i]+f.plantReserveShare[i]-1));return {maxAllocationError};}
 return {photosynthesize,turnover,respire,aboveground,allocation,canopy,removeCanopy,removeCanopyBatch,audit};
}
