// Regional living functional guilds. All stocks are extensive SI quantities
// in the same water/carbon/nutrient/energy ledger as the physical columns.
// DIC and O2 use the regional lake chemistry when attached. O2 gas
// exchange and soil pore gas limit actual respiration. Light is partitioned
// once, so algal chemical energy is not an extra energy source.
import {createFluxBatch} from "./island-control-volume.js?v=0.0.2.1";
const J=39e6,OX=32/12,CP=4186,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const pools=["algae","prey","aquaticMicrobe","waterDetritus","soilMicrobe"];
export const FOODWEB_FIELDS=Object.freeze([
 {name:"waterC",group:"carbon"},{name:"waterCO2O",group:"oxygen"},{name:"waterO2",group:"oxygen"},{name:"waterN",group:"nitrogen"},{name:"waterP",group:"phosphorus"},
 {name:"soilDIC",group:"carbon"},{name:"soilCO2O",group:"oxygen"},{name:"soilO2",group:"oxygen"},{name:"aquaticRadiation",group:"energy"},
 ...pools.flatMap(p=>[{name:p+"C",group:"carbon"},{name:p+"WE",group:"water"},{name:p+"N",group:"nitrogen"},{name:p+"P",group:"phosphorus"},{name:p+"Chemical",group:"energy"},{name:p+"H",group:"energy",nonnegative:false}])
]);
export const AQUATIC_TRANSPORT_FIELDS=Object.freeze(["waterC","waterCO2O","waterO2","waterN","waterP",...pools.filter(p=>p!=="soilMicrobe").flatMap(p=>["C","WE","N","P","Chemical","H"].map(s=>p+s))]);
export const AQUATIC_MASS_FIELDS=Object.freeze(["waterC","waterCO2O","waterO2","waterN","waterP",...pools.filter(p=>p!=="soilMicrobe").flatMap(p=>["C","WE","N","P"].map(s=>p+s))]);
const SOIL_MASS_FIELDS=["soilDIC","soilCO2O","soilO2","soilMicrobeC","soilMicrobeWE","soilMicrobeN","soilMicrobeP"];
export function aquaticMass(f,i){let m=0;for(const k of AQUATIC_MASS_FIELDS)m+=f[k]?.[i]??0;return m;}
export function soilBioticMass(f,i){let m=0;for(const k of SOIL_MASS_FIELDS)m+=f[k]?.[i]??0;return m;}
export function initialFoodWeb(n,depth,initialTemp=15){
 const a=Object.fromEntries(FOODWEB_FIELDS.map(x=>[x.name,new Float64Array(n)]));
 for(let i=0;i<n;i++){const v=depth[i]??0;a.waterC[i]=.024*v;a.waterCO2O[i]=OX*a.waterC[i];a.waterO2[i]=.009*v;a.waterN[i]=.001*v;a.waterP[i]=.0001*v;a.soilO2[i]=.025;a.soilDIC[i]=.001;a.soilCO2O[i]=OX*a.soilDIC[i];
  const biomass={algae:.006*v,prey:.0013*v,aquaticMicrobe:.0018*v,waterDetritus:.003*v,soilMicrobe:.025};
  for(const p of pools){const m=biomass[p];a[p+"C"][i]=m;a[p+"WE"][i]=1.5*m;a[p+"N"][i]=m/12;a[p+"P"][i]=m/110;a[p+"Chemical"][i]=m*J;a[p+"H"][i]=m*1.5*CP*initialTemp;}
 }return a;
}
function saturationO2(T){return clamp(.0146-.00043*T+.000004*T*T,.004,.018);}
export function createRegionalFoodWeb({columns,schema,terrain}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),n=terrain.count,batch=createFluxBatch(schema.length,Math.max(64,n),Math.max(256,n*8)),keys=[],vals=[];
 const add=(i,ch)=>{keys.length=vals.length=0;for(const name in ch){const q=ch[name];if(q){keys.push(k[name]);vals.push(q);}}if(keys.length)batch.add(i,i,keys,vals);};
 function commit(){if(batch.view().size)columns.ledger.stepBatch(batch);batch.reset();}
 function volume(i){return f.surfaceWater[i]/1000;}
 function gasTransfer(i,a,b,q){if(q)add(i,{[a]:-q,[b]:q});}
 function gasExchange(dt,wetCells){
  columns.airMechanics?.snapshot(wetCells);
  for(const i of wetCells){const v=volume(i),T=columns.local("surface",i).T,water=f.waterO2[i],rate=-Math.expm1(-dt*.00008/Math.max(.03,v)),q=clamp((saturationO2(T)*v-water)*rate,-water,f.o2[i]);gasTransfer(i,"o2","waterO2",q);
   const target=f.co2C[i]/Math.max(1e-9,columns.dryMass(i))/.000174*.0002*v,c=clamp((target-f.waterC[i])*rate,-f.waterC[i],Math.min(f.co2C[i],f.co2O[i]/OX));if(c)add(i,{co2C:-c,co2O:-c*OX,waterC:c,waterCO2O:c*OX});}
  commit();columns.airMechanics?.massExchange({cells:wetCells});columns.gravity?.reconcile({heat:"surfaceH",only:["air","aquatic"],cells:wetCells});
 }
 function consume(i,from,to,m,eff){
  const C=f[from+"C"][i];if(m<=0||C<=0)return;const frac=m/C,ch={};
  for(const suffix of ["C","WE","N","P","Chemical","H"]){const q=f[from+suffix][i]*frac;ch[from+suffix]=-q;ch[to+suffix]=q*eff;const waste=from==="waterDetritus"?to:from==="litter"?"litter":"waterDetritus";if(waste===to)ch[to+suffix]+=q*(1-eff);else if(waste===from)ch[from+suffix]+=q*(1-eff);else ch[waste+suffix]=(ch[waste+suffix]??0)+q*(1-eff);}
  add(i,ch);
 }
 function respire(i,p,m,water){
   const c=f[p+"C"][i];if(c<=0||m<=0)return;const ox=water?"waterO2":"soilO2",carbon=water?"waterC":"soilDIC",carbonO=water?"waterCO2O":"soilCO2O",minN=water?"waterN":"mineralN",minP=water?"waterP":"mineralP",liquid=water?"surfaceWater":"rootWater",heat=water?"surfaceH":"rootH",q=Math.min(c,m,f[ox][i]/OX),r=q/c;
   if(q<=0)return;
   const we=f[p+"WE"][i]*r,n=f[p+"N"][i]*r,ph=f[p+"P"][i]*r,h=f[p+"H"][i]*r,e=f[p+"Chemical"][i]*r;
   add(i,{[p+"C"]:-q,[carbon]:q,[ox]:-q*OX,[carbonO]:q*OX,[p+"WE"]:-we,[liquid]:we,[p+"N"]:-n,[minN]:n,[p+"P"]:-ph,[minP]:ph,[p+"Chemical"]:-e,[p+"H"]:-h,[heat]:e+h});
 }
 function step(dt){
  const wet=[],land=[];for(let i=0;i<n;i++){if(volume(i)>.001||f.algaeC[i]>0||f.waterDetritusC[i]>0||f.preyC[i]>0||f.waterC[i]>0)wet.push(i);if(f.soilMicrobeC[i]>0||f.litterC[i]>0)land.push(i);}
  if(!columns.lake)gasExchange(dt,wet);
  // Actual dissolved nutrient supply from wetted mineral soil. Diffusive
  // mobilization is storage limited; no direct creation of N/P.
  for(const i of wet){const v=volume(i),fraction=-Math.expm1(-dt*Math.min(1,v/.02)*2e-6);gasTransfer(i,"mineralN","waterN",f.mineralN[i]*fraction);gasTransfer(i,"mineralP","waterP",f.mineralP[i]*fraction*.3);}commit();
  // Soil pore air as a separate bounded oxygen stock, reduced exchange when
  // pores are water-filled. CO2 moves oppositely, not a made-up respiration rate.
  columns.airMechanics?.snapshot(land);
  for(const i of land){const cap=.6*terrain.porosity[i]*1000,sat=clamp((f.rootWater[i]+f.rootIce[i])/Math.max(1,cap),0,1),porosity=Math.max(.015,1-sat),rate=-Math.expm1(-dt*porosity**2/1800),target=.6*terrain.porosity[i]*porosity*.276,q=clamp((target-f.soilO2[i])*rate,-f.soilO2[i],f.o2[i]);gasTransfer(i,"o2","soilO2",q);const c=Math.min(f.soilDIC[i],f.soilCO2O[i]/OX)*rate;if(c)add(i,{soilDIC:-c,soilCO2O:-c*OX,co2C:c,co2O:c*OX});}
  commit();columns.airMechanics?.massExchange({cells:land});columns.gravity?.reconcile({heat:"rootH",only:["air","microbe"],cells:land});
  // Aquatic producers are light, DIC, nutrient, and liquid-water limited.
  for(const i of wet){const v=volume(i),light=f.aquaticRadiation[i];if(light<=0)continue;const c=f.algaeC[i],T=columns.local("surface",i).T,temp=clamp((T+1)/15,0,1)*clamp((40-T)/10,0,1);
    const m=v>.001&&c>0?Math.min(light*.035*temp/J,c*(-Math.expm1(-dt/86400)),f.waterC[i],f.waterCO2O[i]/OX,f.waterN[i]*12,f.waterP[i]*110,f.surfaceWater[i]/1.5):0,e=m*J,we=1.5*m,h=we*CP*T;
    add(i,{waterC:-m,algaeC:m,waterCO2O:-m*OX,waterO2:m*OX,waterN:-m/12,algaeN:m/12,waterP:-m/110,algaeP:m/110,surfaceWater:-we,algaeWE:we,surfaceH:light-e-h,algaeH:h,algaeChemical:e,aquaticRadiation:-light});
  }commit();
  // Deposit unconsumed aquatic light in the water/ground. Grazing and
  // detritivory transfer actual tissue/chemical stocks; no spontaneous prey.
  for(const i of wet){const light=f.aquaticRadiation[i];if(light)add(i,{aquaticRadiation:-light,surfaceH:light});const m=Math.min(f.algaeC[i]*.25,f.preyC[i]*dt/43200);consume(i,"algae","prey",m,.65);}
  commit();for(const i of wet){const m=Math.min(f.waterDetritusC[i]*.3,f.aquaticMicrobeC[i]*dt/86400);consume(i,"waterDetritus","aquaticMicrobe",m,1);}
  for(const i of land){const m=Math.min(f.litterC[i]*.10,f.soilMicrobeC[i]*dt/86400);consume(i,"litter","soilMicrobe",m,.6);}commit();
  // Actual oxygen demand and temperature-dependent metabolic rate. Food
  // shortage or dissolved hypoxia decreases biomass, never revives animals.
  for(const p of ["algae","prey","aquaticMicrobe"]) {for(const i of wet){const T=columns.local("surface",i).T,rate=(p==="prey"?1:p==="aquaticMicrobe"?2:.4)*Math.pow(2,clamp((T-18)/10,-4,3))/86400;respire(i,p,f[p+"C"][i]*(-Math.expm1(-rate*dt))*.12,true);}commit();}
  for(const i of land){const sat=clamp(f.rootWater[i]/Math.max(.001,.6*terrain.porosity[i]*1000),0,1),T=columns.local("root",i).T,rate=Math.pow(2,clamp((T-18)/10,-4,3))*Math.min(1,sat*3)/86400;respire(i,"soilMicrobe",f.soilMicrobeC[i]*(-Math.expm1(-rate*dt))*.13,false);}commit();
  // Tissue senescence/death returns material to real detritus. Dry waters
  // strand their aquatic life rather than giving it infinite dissolved O2.
  for(const p of ["algae","prey","aquaticMicrobe"]){for(const i of wet){const dry=volume(i)<.001,oxygen=f.waterO2[i]/Math.max(.001,volume(i)),rate=dry?.5:oxygen<.001?.25:.015,m=f[p+"C"][i]*(-Math.expm1(-rate*dt/86400));consume(i,p,"waterDetritus",m,1);}commit();}
  for(const i of land)consume(i,"soilMicrobe","litter",f.soilMicrobeC[i]*(-Math.expm1(-dt/(80*86400))),1);commit();
  columns.gravity?.reconcile({heat:"surfaceH",only:["aquatic","surface","mineral"],cells:wet});columns.gravity?.reconcile({heat:"rootH",only:["microbe","root","mineral","litter"],cells:land});columns.equilibrate([...new Set([...wet,...land])]);return {wetCells:wet.length,soilCells:land.length};
 }
 return {step};
}
