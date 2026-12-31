// Stratified lake columns on the real 1 m geometry. These are independent
// physical water layers, not visual proxies. A common 0 C enthalpy datum and
// the region's elemental/chemical inventory are retained. Carbonate equilibrium
// is a dilute freshwater approximation (no salinity/activity model).
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.3.0";
const RHO=1000,CP=4186,OX=32/12,MC=.012,MCA=.040078,J=39e6,METHANE_J=66.8e6;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const tissueFields=p=>[{name:p+"C",group:"carbon"},{name:p+"WE",group:"water"},{name:p+"N",group:"nitrogen"},{name:p+"P",group:"phosphorus"},{name:p+"Chemical",group:"energy"},{name:p+"H",group:"energy",nonnegative:false}];
const methaneFields=p=>[{name:p+"C",group:"carbon"},{name:p+"WE",group:"water"},{name:p+"OReference",group:"oxygen",nonnegative:false},{name:p+"Chemical",group:"energy"},{name:p+"H",group:"energy",nonnegative:false}];
// The ledger already expresses H2O-equivalent hydrogen in organic CH2O.
// Methane CH4 has 3 kg H2O-equivalent per kg C, but contains no O. OReference
// subtracts that equivalent's fictitious oxygen. This is a signed coordinate,
// never a negative physical oxygen pool; O2 stays nonnegative and finite.
// Actual elemental O = oxygen account + (16/18)*water account, including this
// reference term. Actual methane mass = C+WE+OReference.
const tissueSuffix=["C","WE","N","P","Chemical","H"],methaneSuffix=["C","WE","OReference","Chemical","H"];
const tissueKeys=p=>tissueSuffix.map(k=>p+k),methaneKeys=p=>methaneSuffix.map(k=>p+k);
const dissolvedTop=["waterC","waterCO2O","waterO2","waterN","waterP","waterAlk","waterCa",...tissueKeys("waterDOC"),...methaneKeys("waterMethane")];
const dissolvedDeep=["deepC","deepCO2O","deepO2","deepN","deepP","deepAlk","deepCa",...tissueKeys("deepDOC"),...methaneKeys("deepMethane")];
export const LAKE_TOP_SOLUTES=Object.freeze(dissolvedTop);
export const LAKE_DEEP_SOLUTES=Object.freeze(dissolvedDeep);
export const LAKE_LAYER_PAIRS=Object.freeze(dissolvedTop.map((k,i)=>[k,dissolvedDeep[i]]));
const massKeys=ks=>ks.filter(k=>!k.endsWith("H")&&!k.endsWith("Chemical")&&!k.endsWith("Alk"));
export const LAKE_TOP_EXTRA_MASS=Object.freeze(massKeys(dissolvedTop.slice(5)));
export const LAKE_DEEP_MASS=Object.freeze(massKeys(dissolvedDeep));
export const LAKE_BED_MASS=Object.freeze([...massKeys(tissueKeys("lakeBed")),...massKeys(tissueKeys("lakeBuried")),"lakeCalciteC","lakeCalciteO","lakeCalciteCa","lakeCalciteProtonWE","lakeCalciteOReference"]);
export const LAKE_SOIL_MASS=Object.freeze(["soilCa",...massKeys(tissueKeys("soilDOC")),...massKeys(methaneKeys("soilMethane"))]);
export const LAKE_FIELDS=Object.freeze([
 {name:"deepC",group:"carbon"},{name:"deepCO2O",group:"oxygen"},{name:"deepO2",group:"oxygen"},{name:"deepN",group:"nitrogen"},{name:"deepP",group:"phosphorus"},
 ...["water","deep","soil","vadose","aquifer"].flatMap(p=>[{name:p+"Alk",group:"alkalinity",nonnegative:false},{name:p+"Ca",group:"calcium"}]),
 ...["vadose","aquifer"].flatMap(p=>[{name:p+"DIC",group:"carbon"},{name:p+"CO2O",group:"oxygen"},{name:p+"O2",group:"oxygen"},{name:p+"DissN",group:"nitrogen"},{name:p+"DissP",group:"phosphorus"},...tissueFields(p+"DOC"),...methaneFields(p+"Methane")]),
 ...tissueFields("waterDOC"),...tissueFields("deepDOC"),...tissueFields("lakeBed"),...tissueFields("lakeBuried"),...tissueFields("soilDOC"),
 ...methaneFields("waterMethane"),...methaneFields("deepMethane"),...methaneFields("soilMethane"),
 {name:"lakeCalciteC",group:"carbon"},{name:"lakeCalciteO",group:"oxygen"},
 {name:"lakeCalciteCa",group:"calcium"},{name:"lakeCalciteAlk",group:"alkalinity"},
 {name:"lakeCalciteProtonWE",group:"water"},{name:"lakeCalciteOReference",group:"oxygen",nonnegative:false},
 {name:"lakeCalciteH",group:"energy",nonnegative:false}
]);
export const LAKE_SUBSURFACE_SOLUTES=Object.freeze({
 root:["soilDIC","soilCO2O","soilO2","mineralN","mineralP","soilAlk","soilCa",...tissueKeys("soilDOC"),...methaneKeys("soilMethane")],
 vadose:["vadoseDIC","vadoseCO2O","vadoseO2","vadoseDissN","vadoseDissP","vadoseAlk","vadoseCa",...tissueKeys("vadoseDOC"),...methaneKeys("vadoseMethane")],
 aquifer:["aquiferDIC","aquiferCO2O","aquiferO2","aquiferDissN","aquiferDissP","aquiferAlk","aquiferCa",...tissueKeys("aquiferDOC"),...methaneKeys("aquiferMethane")]
});
export const LAKE_VADOSE_MASS=Object.freeze(massKeys(LAKE_SUBSURFACE_SOLUTES.vadose));
export const LAKE_AQUIFER_MASS=Object.freeze(massKeys(LAKE_SUBSURFACE_SOLUTES.aquifer));
export function topLayerDepth(totalDepth){return Math.min(totalDepth,Math.max(.30,Math.min(2,.45*totalDepth)));}
export function splitWaterDepths(depths){const a=depths.surface,b=depths.pool,n=a.length,top=new Float64Array(n),deep=new Float64Array(n);for(let i=0;i<n;i++){const d=a[i]+(b?.[i]??0);top[i]=topLayerDepth(d);deep[i]=d-top[i];}return {...depths,surface:top,pool:deep};}
export function liquidDensity(T){const t=clamp(T,0,40);return 1000*(1-(t+288.9414)/(508929.2*(t+68.12963))*(t-3.9863)**2);}
export function oxygenSaturation(T,pO2=.2095){return clamp(.01462-.00041*T+.00000428*T*T,.004,.018)*Math.max(0,pO2/.2095);}
// Solve electroneutrality (alkalinity mol/m3, DIC kg C/m3; mol/L internally).
// pH is derived, not evolved as an unrelated fit. Temperature-adjusted pKa
// coefficients approximate low-ionic-strength freshwater at 0–40 C.
export function carbonateEquilibrium(dicKg,alkMol,volume,T=20,calciumKg=0){
 if(!(volume>1e-10))return {pH:null,co2Kg:0,bicarbonateKgC:0,carbonateKgC:0,omega:0};
 const D=dicKg/MC/volume/1000,A=alkMol/volume/1000,t=clamp(T,0,40),
 k1=10**(-6.35+.008*(t-25)),k2=10**(-10.33+.01*(t-25)),kw=10**(-14+.033*(t-25)),
 frac=p=>{const h=10**(-p),den=h*h+k1*h+k1*k2;return [h*h/den,k1*h/den,k1*k2/den,h];};
 let lo=-2,hi=16;
 for(let j=0;j<48;j++){const p=(lo+hi)/2,[a,b,c,h]=frac(p),q=D*(b+2*c)+kw/h-h;if(q>A)hi=p;else lo=p;}
 const pH=(lo+hi)/2,[a,b,c]=frac(pH),Ca=calciumKg/MCA/volume/1000;
 return {pH,co2Kg:dicKg*a,bicarbonateKgC:dicKg*b,carbonateKgC:dicKg*c,omega:Ca*D*c/3.3e-9,chargeResidual:D*(b+2*c)+kw/(10**(-pH))-10**(-pH)-A};
}
export function initialLakeLayers(n,{surface,pool},T=15){
 const a=Object.fromEntries(LAKE_FIELDS.map(s=>[s.name,new Float64Array(n)]));
 for(let i=0;i<n;i++){
  const u=surface[i]??0,d=pool[i]??0;
  // 2 mmol/L DIC, 1.75 meq/L alkalinity and ~40 mg/L calcium:
  // illustrative mineral-buffered freshwater, not site-specific measurements.
  for(const [p,v] of [["water",u],["deep",d]]){a[p+"Alk"][i]=1.75*v;a[p+"Ca"][i]=.040078*v;const c=.003*v;a[p+"DOC"+"C"][i]=c;a[p+"DOCWE"][i]=1.5*c;a[p+"DOCN"][i]=c/20;a[p+"DOCP"][i]=c/180;a[p+"DOCChemical"][i]=J*c;a[p+"DOCH"][i]=1.5*c*CP*T;}
  a.deepC[i]=.024*d;a.deepCO2O[i]=OX*a.deepC[i];a.deepO2[i]=oxygenSaturation(T)*d;a.deepN[i]=.001*d;a.deepP[i]=.0001*d;
  a.soilAlk[i]=.08;a.soilCa[i]=.003;
  if(u+d>.03){const c=.012;a.lakeBedC[i]=c;a.lakeBedWE[i]=1.5*c;a.lakeBedN[i]=c/14;a.lakeBedP[i]=c/140;a.lakeBedChemical[i]=J*c;a.lakeBedH[i]=1.5*c*CP*T;
   // Small initial carbonate mineral + its buffered hydrogen reference.
   // CaCO3(s) + 2H+ ⇌ Ca2+ + CO2(aq) + H2O. Proton stock is hydrogen
   // equivalents against the solvent reference, not free aqueous [H+].
   const k=.0024;a.lakeCalciteC[i]=k;a.lakeCalciteO[i]=4*k;a.lakeCalciteCa[i]=MCA/MC*k;a.lakeCalciteAlk[i]=2*k/MC;a.lakeCalciteProtonWE[i]=1.5*k;a.lakeCalciteOReference[i]=-4/3*k;a.lakeCalciteH[i]=1.5*k*CP*T;
  }
 }
 return a;
}
export function createRegionalLake({columns,schema,terrain}){
 const f=columns.ledger.fields,n=terrain.count,area=columns.area,k=Object.fromEntries(schema.map((s,i)=>[s.name,i])),batch=createFluxBatch(schema.length,4096,65536);
 let wet=[];
 const water=(p,i)=>f[p+"Water"][i],v=(p,i)=>water(p,i)/RHO;
 const add=(i,ch)=>{const keys=[],q=[];for(const [name,x] of Object.entries(ch)){if(x){keys.push(k[name]);q.push(x);}}if(keys.length)batch.add(i,i,keys,q);};
 const commit=()=>{if(batch.view().size)columns.ledger.stepBatch(batch);batch.reset();};
 const merge=(ch,name,x)=>{ch[name]=(ch[name]??0)+x;};
 // Each local reaction constructs shared debit/credit quantities once.
 // Proportional tissue stocks can drift by a few ulps after transport. The
 // carbon, methane hydrogen-equivalent and oxygen-reference transfers must
 // use the actual same stoichiometric numbers, not independently rounded
 // proportions or absolute epsilon comparisons to microscopic inventories.
 function aerobicDOC(i,w,doc,co,coO,ox,minN,minP,requested){
  const C=f[doc+"C"][i],q=Math.min(requested,C,f[ox][i]/OX);if(!(q>0&&C>0))return 0;
  const r=q/C,we=f[doc+"WE"][i]*r,N=f[doc+"N"][i]*r,P=f[doc+"P"][i]*r,e=f[doc+"Chemical"][i]*r,h=f[doc+"H"][i]*r,o=OX*q;
  add(i,{[doc+"C"]:-q,[doc+"WE"]:-we,[doc+"N"]:-N,[doc+"P"]:-P,[doc+"Chemical"]:-e,[doc+"H"]:-h,[co]:q,[coO]:o,[ox]:-o,[minN]:N,[minP]:P,[w+"Water"]:we,[w+"H"]:e+h});return q;
 }
 function methaneGeneration(i,w,doc,meth,co,coO,minN,minP,requestedC){
  const C=f[doc+"C"][i],availableWE=f[doc+"WE"][i],availableEnergy=f[doc+"Chemical"][i];
  let m=Math.min(requestedC/2,C/2,availableWE/3,availableEnergy/METHANE_J);
  if(!(m>0&&C>0))return 0;
  // Round once toward the feasible interior if division/multiplication
  // rounded the donor limit up; no epsilon allowance creates substrate.
  if(2*m>C||3*m>availableWE||METHANE_J*m>availableEnergy)m*=1-Number.EPSILON;
  const carbon=2*m,boundWE=3*m,chemical=m*METHANE_J;
  if(!(m>0&&carbon<=C&&boundWE<=availableWE&&chemical<=availableEnergy))return 0;
  const r=carbon/C,o=OX*m,N=f[doc+"N"][i]*r,P=f[doc+"P"][i]*r,h=f[doc+"H"][i]*r;
  // Consume actual stoichiometric substrate. Any proportional surplus water
  // is released to the same solvent; remaining WE stays in the DOC stock.
  const we=Math.max(boundWE,Math.min(availableWE,availableWE*r)),e=Math.max(chemical,Math.min(availableEnergy,availableEnergy*r));
  add(i,{[doc+"C"]:-carbon,[doc+"WE"]:-we,[doc+"N"]:-N,[doc+"P"]:-P,[doc+"Chemical"]:-e,[doc+"H"]:-h,[co]:m,[coO]:o,[meth+"C"]:m,[meth+"WE"]:boundWE,[meth+"OReference"]:-o,[meth+"Chemical"]:chemical,[meth+"H"]:h,[w+"Water"]:we-boundWE,[minN]:N,[minP]:P,[w+"H"]:e-chemical});return m;
 }
 function methaneOxidation(i,w,meth,co,coO,ox,requested){
  const C=f[meth+"C"][i],availableWE=f[meth+"WE"][i],reference=-f[meth+"OReference"][i],O=f[ox][i];
  let q=Math.min(requested,C,availableWE/3,reference/OX,O/(2*OX));
  if(!(q>0&&C>0))return 0;
  if(3*q>availableWE||OX*q>reference||2*(OX*q)>O)q*=1-Number.EPSILON;
  const we=3*q,o=OX*q;if(!(q>0&&we<=availableWE&&o<=reference&&2*o<=O))return 0;
  const r=q/C,usedWE=Math.max(we,Math.min(availableWE,availableWE*r)),e=f[meth+"Chemical"][i]*r,h=f[meth+"H"][i]*r;
  // The methane reference debit exactly offsets the extra O in the water
  // equivalent; an oxygen-reference surplus/deficit remains as actual stock,
  // never manufactured to make the limiting reaction proceed.
  add(i,{[meth+"C"]:-q,[meth+"WE"]:-usedWE,[meth+"OReference"]:o,[meth+"Chemical"]:-e,[meth+"H"]:-h,[co]:q,[coO]:o,[ox]:-2*o,[w+"Water"]:usedWE,[w+"H"]:e+h});return q;
 }
 // Preserve each gross physical flux as a separate paired reaction. Netting
 // simultaneous settling, resuspension, burial and dissolution before audit
 // destroys significant bits when opposite transfers nearly cancel. All
 // packets still share the same immutable donor snapshot and limiter.
 function tissue(i,a,b,m){const old=f[a+"C"][i];if(!(old>0&&m>0))return;const fraction=clamp(m/old),ch={};for(const suffix of tissueSuffix){const x=f[a+suffix][i]*fraction;ch[a+suffix]=-x;ch[b+suffix]=x;}add(i,ch);}
 function listWet(){wet=[];for(let i=0;i<n;i++)if(water("surface",i)+water("pool",i)+f.surfaceIce[i]+f.poolIce[i]>1e-8||f.deepC[i]>0||f.waterC[i]>0||f.waterO2[i]>0||f.deepO2[i]>0||f.lakeBedC[i]>0||f.waterDOCC[i]>0||f.deepDOCC[i]>0||f.waterMethaneC[i]>0||f.deepMethaneC[i]>0)wet.push(i);return wet;}
 function rebalance(cells=listWet()){
  // If the final parcel drains, any residual sensible heat physically belongs
  // to the adjacent bed/surface; move it into the real thermal reservoir.
  for(const i of cells)if(water("pool",i)+f.poolIce[i]===0&&f.poolH[i]!==0)add(i,{poolH:-f.poolH[i],surfaceH:f.poolH[i]});
  commit();
  // Newly deep flooded cells become stratified; shallowing/melting transfers
  // actual donor water, its sensible enthalpy and all dissolved constituents.
  for(const i of cells){const ice=f.poolIce[i];if(ice>0){const T=columns.local("pool",i).T,h=water("pool",i)===0?f.poolH[i]:(2100*T-333700)*ice;add(i,{poolIce:-ice,surfaceIce:ice,poolH:-h,surfaceH:h});}}
  commit();
  for(const i of cells){const u=water("surface",i),d=water("pool",i),tot=u+d,target=topLayerDepth(tot/(RHO*area))*RHO*area,move=target-u;if(Math.abs(move)<=1e-10)continue;
   const up=move>0,src=up?"pool":"surface",dest=up?"surface":"pool",m=Math.abs(move),den=up?d:u,ratio=clamp(m/Math.max(1e-20,den)),h=up&&m>=den&&f.poolIce[i]===0?f.poolH[i]:m*CP*columns.local(src,i).T,ch={[src+"Water"]:-m,[dest+"Water"]:m,[src+"H"]:-h,[dest+"H"]:h};
   for(const [a,b] of LAKE_LAYER_PAIRS){const from=up?b:a,to=up?a:b,q=f[from][i]*ratio;merge(ch,from,-q);merge(ch,to,q);}add(i,ch);
  }
  commit();
  for(const i of cells)if(water("pool",i)+f.poolIce[i]===0&&f.poolH[i]!==0)add(i,{poolH:-f.poolH[i],surfaceH:f.poolH[i]});
  commit();
  // A vanished bottom layer has no isolated liquid volume: retain any dry
  // ionic residue until rewetting, then redissolve in the newly shallow top.
  for(const i of cells)if(water("pool",i)<1e-8&&water("surface",i)>1e-8){const ch={};for(const [a,b] of LAKE_LAYER_PAIRS){const q=f[b][i];if(q){merge(ch,b,-q);merge(ch,a,q);}}add(i,ch);}
  commit();columns.gravity?.reconcile({only:["surface","pool","aquatic"],heat:"surfaceH",cells});columns.equilibrate(cells);return cells;
 }
 function mixing(dt,forcing={}){
  const cells=listWet();let exchangeKg=0,heatJ=0;
  for(const i of cells){const u=water("surface",i),d=water("pool",i);if(u<1e-8||d<1e-8)continue;const top=columns.local("surface",i),deep=columns.local("pool",i),wind=Math.max(0,typeof forcing.windSpeed==="number"?forcing.windSpeed:forcing.windSpeed?.[i]??2),iceCover=clamp(f.surfaceIce[i]/(RHO*area*.12));
   const thickness=(u+d)/(2*RHO*area),buoyancy=9.81*(liquidDensity(deep.T)-liquidDensity(top.T))/RHO,
    // Convectively unstable freshwater mixes rapidly; stable density gradient
    // suppresses eddy diffusion. Surface ice suppresses wind stirring only.
    ri=buoyancy*thickness/Math.max(.0001,(.025*wind)**2),K=buoyancy<0?.003+Math.min(.03,-buoyancy*2):1.4e-7+.001*(1-iceCover)*wind/Math.max(1,1+Math.max(0,ri)*12),
    exchanged=Math.min(u,d)*(1-Math.exp(-K*area/thickness*RHO*(1/u+1/d)*dt))*.5,
    h=(deep.T-top.T)*CP*exchanged,ch={surfaceH:h,poolH:-h};
   for(const [a,b] of LAKE_LAYER_PAIRS){const q=exchanged*(f[b][i]/d-f[a][i]/u);merge(ch,a,q);merge(ch,b,-q);}add(i,ch);exchangeKg+=exchanged;heatJ+=Math.abs(h);
  }
  commit();columns.gravity?.reconcile({only:["aquatic"],heat:"surfaceH",cells});columns.equilibrate(cells);
  // Resolve conservative lateral deep-layer dispersion along the real 1 m
  // faces, while surface advection is handled by the hydraulic solver. This
  // is equal-volume exchange (no spurious horizontal net water creation).
  const graph=terrain.graph,affected=new Set(),keys=[k.poolH,...LAKE_DEEP_SOLUTES.map(name=>k[name])];let lateralExchangeKg=0;
  if(graph){for(let e=0;e<graph.from.length;e++){const a=graph.from[e],b=graph.to[e],ma=water("pool",a),mb=water("pool",b);if(ma<=1e-6||mb<=1e-6)continue;
   const Ta=columns.local("pool",a).T,Tb=columns.local("pool",b).T,volume=Math.min(ma,mb),d=Math.abs(liquidDensity(Ta)-liquidDensity(Tb)),K=1e-5+5e-4/(1+20*d),m=volume*Math.min(.125,-Math.expm1(-dt*K/(terrain.cellSizeM??1)**2));if(!(m>1e-10))continue;
   const qa=[CP*Ta*m,...LAKE_DEEP_SOLUTES.map(name=>f[name][a]*m/ma)],qb=[CP*Tb*m,...LAKE_DEEP_SOLUTES.map(name=>f[name][b]*m/mb)];batch.add(a,b,keys,qa);batch.add(b,a,keys,qb);affected.add(a);affected.add(b);lateralExchangeKg+=m;
  }commit();}
  const touched=[...affected];if(touched.length){columns.gravity?.reconcile({only:["aquatic"],heat:"surfaceH",cells:touched});columns.equilibrate(touched);}
  return {exchangeKg,lateralExchangeKg,heatJ};
 }
 function gas(dt,forcing={}){
  const cells=listWet();columns.airMechanics?.snapshot(cells);
  let co2Net=0,o2Net=0,methaneOut=0;
  for(const i of cells){const volume=v("surface",i);if(volume<1e-9){const o=f.waterO2[i]+f.deepO2[i];if(o)add(i,{waterO2:-f.waterO2[i],deepO2:-f.deepO2[i],o2:o});continue;}const T=columns.local("surface",i).T,air=columns.airTemp(i),iceCover=clamp(f.surfaceIce[i]/(RHO*area*.12)),wind=Math.max(0,typeof forcing.windSpeed==="number"?forcing.windSpeed:forcing.windSpeed?.[i]??2),speed=(1-iceCover)*(1e-6+5e-6*wind**2),
   rate=-Math.expm1(-dt*speed*area/volume),totalMoles=f.dryAir[i]/.02897+f.o2[i]/.032+f.co2C[i]/MC,
   pO2=(f.o2[i]/.032)/Math.max(1e-12,totalMoles),pCO2=(f.co2C[i]/MC)/Math.max(1e-12,totalMoles),targetO2=oxygenSaturation(T,pO2)*volume,
   o=clamp((targetO2-f.waterO2[i])*rate,-f.waterO2[i],f.o2[i]),
   actual=carbonateEquilibrium(f.waterC[i],f.waterAlk[i],volume,T,f.waterCa[i]),henry=.034*Math.exp(-.024*(T-25)),targetCO2=henry*pCO2*1000*MC*volume,
   c=clamp((targetCO2-actual.co2Kg)*rate,-Math.min(actual.co2Kg,f.waterCO2O[i]/OX),Math.min(f.co2C[i],f.co2O[i]/OX)),
   h=(o+(1+OX)*c)*1005*((o+(1+OX)*c)>=0?air:T);
   add(i,{o2:-o,waterO2:o,co2C:-c,co2O:-OX*c,waterC:c,waterCO2O:OX*c,airH:-h,surfaceH:h});co2Net+=c;o2Net+=o;
  }
  commit();columns.airMechanics?.massExchange({cells});columns.gravity?.reconcile({only:["air","aquatic"],heat:"surfaceH",cells});
  // Dissolved methane reaching the open surface leaves through an explicit
  // boundary. Atmosphere CH4 transport/oxidation beyond the world isn't solved.
  for(const i of cells){const volume=v("surface",i),C=f.waterMethaneC[i];if(!(C>0))continue;const wind=typeof forcing.windSpeed==="number"?forcing.windSpeed:forcing.windSpeed?.[i]??2,ice=clamp(f.surfaceIce[i]/(RHO*area*.12)),r=volume>1e-10?-Math.expm1(-Math.max(0,dt*(1-ice)*(2e-6+wind*wind*8e-6)*area/volume)):1,q=methaneKeys("waterMethane").map(name=>f[name][i]*r),mass=(q[0]+q[1]+q[2]),center=terrain.elevation[i]+(water("pool",i)+f.poolIce[i]+(water("surface",i)+f.surfaceIce[i])/2)/(RHO*area);
   const keys=methaneKeys("waterMethane").map(s=>k[s]);keys.push(k.aquaticG);q.push(mass*9.81*center);batch.add(i,BOUNDARY,keys,q,"atmospheric-methane-out");methaneOut+=C*r;
  }
  commit();columns.gravity?.reconcile({only:["aquatic"],heat:"surfaceH",cells});return {co2Net,o2Net,methaneOut};
 }
 function organic(dt,forcing={}){
  const cells=listWet();let settledC=0,resuspendedC=0,buriedC=0,respiredC=0,methaneC=0,oxidizedC=0;
  for(const i of cells){const tot=v("surface",i)+v("pool",i),sediment=f.waterDetritusC[i],T=columns.local(tot>0&&water("pool",i)>0?"pool":"surface",i).T,depth=tot/area,settle=sediment*(-Math.expm1(-dt*.00004/Math.max(.05,depth))),hydro=sediment*(-Math.expm1(-dt/86400*.07));
   tissue(i,"waterDetritus","lakeBed",settle);tissue(i,"waterDetritus","waterDOC",hydro);const bed=f.lakeBedC[i],wind=Math.max(0,typeof forcing.windSpeed==="number"?forcing.windSpeed:forcing.windSpeed?.[i]??2),iceCover=clamp(f.surfaceIce[i]/(RHO*area*.12)),tauWind=1.225*.0013*wind*wind*(1-iceCover)*Math.exp(-depth/Math.max(.08,.018*wind*wind)),tauFlow=terrain.surfaceShearPa?.[i]??0,resusp=tot>1e-8?bed*(-Math.expm1(-dt*.00002*Math.max(0,(tauWind+tauFlow)/.12-1))):0,bury=bed*(-Math.expm1(-dt/(365*86400)*.20)),release=bed*(-Math.expm1(-dt/86400*.04*Math.pow(2,clamp((T-20)/10,-4,3))));
   tissue(i,"lakeBed","lakeBuried",bury);tissue(i,"lakeBed","waterDetritus",resusp);if(tot>1e-8)tissue(i,"lakeBed",water("pool",i)>0?"deepDOC":"waterDOC",release);
   settledC+=settle;resuspendedC+=resusp;buriedC+=bury;
  }commit();
  for(const [w,p] of [["surface","water"],["pool","deep"]]){
   const doc=p+"DOC",meth=p+"Methane";
   for(const i of cells){const volume=v(w,i);if(volume<1e-8)continue;const T=columns.local(w,i).T,C=f[doc+"C"][i],ox=f[p+"O2"][i],ch={},warm=Math.pow(2,clamp((T-20)/10,-4,3));
    respiredC+=aerobicDOC(i,w,doc,p+"C",p+"CO2O",p+"O2",p+"N",p+"P",C*(-Math.expm1(-dt*warm/(5*86400))));
   }commit();
   for(const i of cells){const volume=v(w,i);if(volume<1e-8)continue;const T=columns.local(w,i).T,warm=Math.pow(2,clamp((T-20)/10,-4,3)),C=f[doc+"C"][i],ox=f[p+"O2"][i],anoxic=clamp(1-ox/volume/.001)**2;
    // Methanogenesis is carbon, hydrogen equivalent, oxygen and chemical
    // energy balanced: 2 CH2O -> CH4 + CO2. Explicit substrate and O2/effective
    // effective oxidized-DIN suppression (DIN speciation not resolved); limiting mixture composition avoids inventing H.
    methaneC+=methaneGeneration(i,w,doc,meth,p+"C",p+"CO2O",p+"N",p+"P",C*(-Math.expm1(-dt*warm*anoxic*clamp(1-f[p+"N"][i]/volume/.003)/(22*86400))));
   }commit();
   for(const i of cells){const volume=v(w,i);if(volume<1e-8)continue;const C=f[meth+"C"][i],T=columns.local(w,i).T;oxidizedC+=methaneOxidation(i,w,meth,p+"C",p+"CO2O",p+"O2",C*(-Math.expm1(-dt*Math.pow(2,clamp((T-20)/10,-4,3))/(3*86400))));
   }commit();
  }
  // Dried basins keep organic and mineral residues, no phantom production.
  for(const i of cells){if(v("surface",i)+v("pool",i)>1e-8)continue;tissue(i,"waterDOC","lakeBed",f.waterDOCC[i]);tissue(i,"deepDOC","lakeBed",f.deepDOCC[i]);}commit();
  columns.gravity?.reconcile({only:["aquatic","surface","pool"],heat:"surfaceH",cells});columns.equilibrate(cells);
  return {settledC,resuspendedC,buriedC,respiredC,methaneC,oxidizedC};
 }
 function subsurfaceOrganic(dt){
  let respiredC=0,generatedMethaneC=0,oxidizedMethaneC=0,outMethaneC=0;
  for(const [w,p,minN,minP] of [["root","soil","mineralN","mineralP"],["vadose","vadose","vadoseDissN","vadoseDissP"],["aquifer","aquifer","aquiferDissN","aquiferDissP"]]){
   const doc=p+"DOC",meth=p+"Methane",co=p+"DIC",coO=p+"CO2O",ox=p+"O2",cells=[];
   for(let i=0;i<n;i++)if(f[doc+"C"][i]>0||f[meth+"C"][i]>0)cells.push(i);
   for(const i of cells){const C=f[doc+"C"][i],volume=v(w,i),T=columns.local(w,i).T,warm=Math.pow(2,clamp((T-20)/10,-4,3));if(volume>0)respiredC+=aerobicDOC(i,w,doc,co,coO,ox,minN,minP,C*(-Math.expm1(-dt*warm/(16*86400))));
   }commit();
   for(const i of cells){const C=f[doc+"C"][i],volume=v(w,i),T=columns.local(w,i).T,warm=Math.pow(2,clamp((T-20)/10,-4,3)),anoxic=clamp(1-f[ox][i]/Math.max(.001,volume)/.0005)**2;if(volume>0)generatedMethaneC+=methaneGeneration(i,w,doc,meth,co,coO,minN,minP,C*(-Math.expm1(-dt*warm*anoxic*clamp(1-f[minN][i]/Math.max(.001,volume)/.003)/(80*86400))));
   }commit();
   for(const i of cells){const C=f[meth+"C"][i],T=columns.local(w,i).T;oxidizedMethaneC+=methaneOxidation(i,w,meth,co,coO,ox,C*(-Math.expm1(-dt*Math.pow(2,clamp((T-20)/10,-4,3))/(12*86400))));
   }commit();
   if(w==="root"){for(const i of cells){const C=f.soilMethaneC[i];if(!(C>0))continue;const cap=.6*area*RHO*terrain.porosity[i],air=clamp(1-(water("root",i)+f.rootIce[i])/Math.max(1,cap)),r=-Math.expm1(-dt*air*air/(3*86400)),keys=methaneKeys("soilMethane").map(s=>k[s]),q=methaneKeys("soilMethane").map(s=>f[s][i]*r),mass=q[0]+q[1]+q[2];keys.push(k.microbeG);q.push(9.81*mass*((columns.gravity?.geometry.subsurfaceElevation[i]??terrain.elevation[i])-.15));batch.add(i,BOUNDARY,keys,q,"soil-methane-out");outMethaneC+=C*r;}commit();}
   if(cells.length){columns.gravity?.reconcile({only:w==="root"?["root","microbe","mineral"]:w==="vadose"?["vadose","vadoseSolute"]:["aquifer","aquiferSolute"],heat:w+"H",cells});columns.equilibrate(cells);}
  }
  return {subsurfaceRespiredC:respiredC,subsurfaceMethaneC:generatedMethaneC,subsurfaceMethaneOxidizedC:oxidizedMethaneC,subsurfaceMethaneOutC:outMethaneC};
 }
 function minerals(dt){
  const cells=listWet();let precipitatedC=0,dissolvedC=0;
  for(const i of cells){const w=water("pool",i)>.001?"pool":"surface",p=w==="pool"?"deep":"water",volume=v(w,i);if(volume<1e-8)continue;const T=columns.local(w,i).T,s=carbonateEquilibrium(f[p+"C"][i],f[p+"Alk"][i],volume,T,f[p+"Ca"][i]),omega=s.omega;
   let q=0;
   // Calcite flux uses saturating reversible rates, limited by actual dissolved
   // Ca, C, alkalinity and solid. Water and proton reference explicitly balance
   // CaCO3(s) + 2H+ ⇌ Ca2+ + CO2 + H2O. Reaction heat/activity coefficients are
   // not field-calibrated; sensible energy follows the transferred H2O.
   if(omega>1.02)q=Math.min(.000000004*dt*area*Math.min(20,omega-1),f[p+"C"][i],f[p+"CO2O"][i]/OX,f[p+"Ca"][i]*MC/MCA,Math.max(0,f[p+"Alk"][i])*MC/2,f[w+"Water"][i]/1.5);
   if(omega<.98)q=-Math.min(.000000003*dt*area*(1-omega),f.lakeCalciteC[i],f.lakeCalciteCa[i]*MC/MCA,f.lakeCalciteAlk[i]*MC/2,f.lakeCalciteProtonWE[i]/1.5);
   if(!q)continue;const h=q>0?(w==="pool"&&q*1.5>=water(w,i)&&f.poolIce[i]===0?f.poolH[i]:q*1.5*CP*T):f.lakeCalciteH[i]*q/Math.max(1e-20,f.lakeCalciteC[i]);
   add(i,{[p+"C"]:-q,[p+"CO2O"]:-OX*q,[p+"Alk"]:-2*q/MC,[p+"Ca"]:-MCA/MC*q,[w+"Water"]:-1.5*q,[w+"H"]:-h,lakeCalciteC:q,lakeCalciteO:4*q,lakeCalciteCa:MCA/MC*q,lakeCalciteAlk:2*q/MC,lakeCalciteProtonWE:1.5*q,lakeCalciteOReference:-4/3*q,lakeCalciteH:h});
   if(q>0)precipitatedC+=q;else dissolvedC-=q;
  }commit();columns.gravity?.reconcile({only:["aquatic","surface","pool"],heat:"surfaceH",cells});columns.equilibrate(cells);return {precipitatedC,dissolvedC};
 }
 function sample(i){const u=v("surface",i),d=v("pool",i),topT=columns.local("surface",i).T,deepT=columns.local("pool",i).T,top=carbonateEquilibrium(f.waterC[i],f.waterAlk[i],u,topT,f.waterCa[i]),deep=carbonateEquilibrium(f.deepC[i],f.deepAlk[i],d,deepT,f.deepCa[i]),doc=f.waterDOCC[i]/Math.max(.001,u),algae=f.algaeC[i]/Math.max(.001,u),poc=f.waterDetritusC[i]/Math.max(.001,u),mineral=((f.suspendedFine?.[i]??0)+(f.suspendedCoarse?.[i]??0))/Math.max(.001,u);
  return {topTemp:topT,bottomTemp:d>0?deepT:null,topOxygen:u>0?f.waterO2[i]/u:0,bottomOxygen:d>0?f.deepO2[i]/d:0,pH:top.pH,deepPH:deep.pH,topDOC:doc,topDIC:f.waterC[i]/Math.max(.001,u),deepDIC:f.deepC[i]/Math.max(.001,d),alkalinity:f.waterAlk[i]/Math.max(.001,u),calcium:f.waterCa[i]/Math.max(.001,u),turbidity:clamp(1-Math.exp(-(.8*doc+40*algae+20*poc+4*mineral))),algae,mineralSuspension:mineral,calciteOmega:top.omega,deepCalciteOmega:deep.omega};}
 function audit(){let maxReferenceError=0;for(let i=0;i<n;i++){for(const p of ["waterMethane","deepMethane","soilMethane","vadoseMethane","aquiferMethane"]){const C=f[p+"C"][i];maxReferenceError=Math.max(maxReferenceError,Math.abs(f[p+"WE"][i]-3*C),Math.abs(f[p+"OReference"][i]+OX*C));}
    const C=f.lakeCalciteC[i];maxReferenceError=Math.max(maxReferenceError,Math.abs(f.lakeCalciteO[i]-4*C),Math.abs(f.lakeCalciteProtonWE[i]-1.5*C),Math.abs(f.lakeCalciteOReference[i]+4/3*C),Math.abs(f.lakeCalciteCa[i]-MCA/MC*C),Math.abs(f.lakeCalciteAlk[i]-2*C/MC));}
  return {maxReferenceError};}
 // A snapshot may supply already evaluated diagnostics from this exact state.
 function summary(samples=null){const cells=listWet();let u=0,d=0,topO=0,deepO=0,topH=0,deepH=0,dic=0,doc=0,methane=0,bed=0,buried=0,calcite=0,alk=0,pHVolume=0,minBottomO2=Infinity,count=0;
  for(const i of cells){const a=v("surface",i),b=v("pool",i),s=samples?.get(i)??sample(i);u+=a;d+=b;topO+=f.waterO2[i];deepO+=f.deepO2[i];topH+=a*s.topTemp;deepH+=b*(s.bottomTemp??0);dic+=f.waterC[i]+f.deepC[i];doc+=f.waterDOCC[i]+f.deepDOCC[i];methane+=f.waterMethaneC[i]+f.deepMethaneC[i];bed+=f.lakeBedC[i];buried+=f.lakeBuriedC[i];calcite+=f.lakeCalciteC[i];alk+=f.waterAlk[i]+f.deepAlk[i];if(a>0&&s.pH!==null)pHVolume+=a*10**(-s.pH);if(b>0){minBottomO2=Math.min(minBottomO2,s.bottomOxygen);count++;}}
  return {topVolumeM3:u,bottomVolumeM3:d,topTemp:u?topH/u:null,bottomTemp:d?deepH/d:null,topOxygenKg:topO,bottomOxygenKg:deepO,topOxygenMgL:u?1000*topO/u:null,bottomOxygenMgL:d?1000*deepO/d:null,minBottomOxygenMgL:count?1000*minBottomO2:null,pH:u?-Math.log10(pHVolume/u):null,dicKgC:dic,docKgC:doc,methaneKgC:methane,bedKgC:bed,buriedKgC:buried,calciteKgC:calcite,alkalinityMol:alk,stratifiedCells:count};}
 function step(dt,forcing={}){if(!Number.isFinite(dt)||dt<=0)throw Error("Invalid lake interval");rebalance();const m=mixing(dt,forcing),g=gas(dt,forcing),o=organic(dt,forcing),sub=subsurfaceOrganic(dt),s=minerals(dt);rebalance();return {...m,...g,...o,...sub,...s};}
 return {step,rebalance,mixing,gas,organic,subsurfaceOrganic,minerals,sample,summary,audit};
}
