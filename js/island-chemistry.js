import {rootGasState,rootOxygenFit} from "./island-stress.js?v=layout-36";
import {WORLD,SOIL_PROFILE} from "./island-core.js?v=layout-36";
import {ACTIVE_LAYOUT} from "./island-layout.js?v=layout-36";
// Conserved reference-equivalent P and soil oxygen, plus local mineral-N speciation.
// Rates are illustrative effective kinetics, not calibrated field chemistry.
// Soil P is lumped across the biological community; it does not pretend to
// attach a separate elemental inventory to every rendered plant or animal.
import {compensatedAdd,emptyCorrection,restoreCorrection,stableSum} from "./island-numerics.js?v=precision-7";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const PN=.13;
export const O2_PER_C=1000*32/12, O2_PER_METHANE_C=1000*64/12, DENIT_C_PER_N=60/56;
// Representative initial mineral N, not a universal natural-soil value.
export const INITIAL_MINERAL_N_CAP=20e-6*1300*WORLD.fieldArea*WORLD.lengthMeters**2*SOIL_PROFILE.rootDepthM/WORLD.massKg;
const RESPIRATION_SOURCES=["root","microbe","fungal","fauna","doc","methane","legacy"];
const zeroSources=()=>Object.fromEntries(RESPIRATION_SOURCES.map(k=>[k,0]));
export const P_FIELDS=Object.freeze(["soilP","surfaceP","groundP","vadoseP","surfacePOP","pSorbed","pOrganic","pBiota","pMineral","pSeed","pFungal","pMyco","pWood","pWoodSeed","pDetritivore","pArthropod",...(ACTIVE_LAYOUT.mosaic?["pShore"]:[])]);
export const CHEM_FIELDS=Object.freeze([...P_FIELDS,"soilO2","ammoniumN","mineralNLast","soilPH","redox"]);
const KEYS=["initialP","inputP","exportP","animalP","initialO2","oxygenIn","oxygenOut","respirationO2","nitrificationO2","nitrified","denitrified","weathered","adsorbed","desorbed","mineralized","uptake","turnover","washoff"];
const zero=()=>Object.fromEntries(KEYS.map(k=>[k,0]));
const sum=(cs,k)=>cs.reduce((a,c)=>a+(c[k]||0),0);
const warm=c=>C((c.soilTemp+4)/24,0,1.6);
const capacity=c=>rootGasState(c).capacity;
export function createSoilChemistry(cells,pond){
 let ledger=zero(),correction=emptyCorrection(KEYS),enabled=false,respirationSources=zeroSources(),rootInternalO2=0;
 const add=(k,q)=>compensatedAdd(ledger,correction,k,q);
 const land=cells.filter(c=>!c.pondCell);
 const pTotal=()=>P_FIELDS.reduce((s,k)=>s+sum(cells,k),0)+pond.phosphorus().total+ledger.animalP;
 const oTotal=()=>sum(cells,"soilO2");
 function initialize(){
  ledger=zero();correction=emptyCorrection(KEYS);respirationSources=zeroSources();rootInternalO2=0;for(const c of cells){for(const k of CHEM_FIELDS)c[k]=0;c.pSeed=PN*(c.herbSeedBank||[]).reduce((a,b)=>a+b[1]+b[3],0);c.pWoodSeed=PN*(c.woodSeedBank||[]).reduce((a,b)=>a+b[1]+b[3],0);c.pDetritivore=PN*(c.detritivoreN||0);c.pArthropod=PN*(c.arthropodN||0);c.soilPH=6.7;c.redox=0;
   if(c.pondCell)continue;
   const cover=C(c.grassHabitat||0),root=C((c.grassRoot||0)/.008);
   c.soilP=.0026+.0010*cover;c.pSorbed=.009+.006*cover;c.pOrganic=.004+.005*cover;c.pMineral=.021;
   c.pBiota=.0005+.0012*root;c.soilO2=capacity(c)*C(c.rootOxygen,.08,1);
   c.ammoniumN=c.nMass*.32;c.mineralNLast=c.nMass;c.soilPH=6.5+.4*C(c.moisture);c.redox=C(c.rootOxygen);}
  enabled=true;ledger.initialP=pTotal();ledger.initialO2=oTotal();
 }
 function pause(){enabled=false;}
 function restore(s){if(!s||KEYS.some(k=>!Number.isFinite(s[k])||s[k]<0)||cells.some(c=>CHEM_FIELDS.some(k=>!Number.isFinite(c[k])||c[k]<0)||c.redox>1||c.soilPH<3||c.soilPH>10))throw Error("Invalid soil chemistry checkpoint");ledger=Object.fromEntries(KEYS.map(k=>[k,s[k]]));correction=restoreCorrection(s.compensation,KEYS);respirationSources=s.respirationSources?{...s.respirationSources}:{...zeroSources(),legacy:s.respirationO2};rootInternalO2=s.rootInternalO2??0;if(RESPIRATION_SOURCES.some(k=>!Number.isFinite(respirationSources[k])||respirationSources[k]<0)||!Number.isFinite(rootInternalO2)||rootInternalO2<0)throw Error("Invalid oxygen diagnostics");enabled=true;}
 function availableN(c){return enabled&&!c.pondCell?Math.min(c.nMass,c.soilP/PN):c.nMass;}
 function uptake(c,n){if(!enabled||c.pondCell)return;const p=Math.min(c.soilP,Math.max(0,n)*PN);c.soilP-=p;c.pBiota+=p;ledger.uptake+=p;}
 function turnover(c,n){if(!enabled||c.pondCell)return;const p=Math.min(c.pBiota,Math.max(0,n)*PN);c.pBiota-=p;c.pOrganic+=p;ledger.turnover+=p;}
 function addP(c,q){if(!enabled)return;const p=Math.max(0,q);if(c.pondCell)pond.addPhosphate(p);else c.soilP+=p;ledger.inputP+=p;}
 function exportP(load){if(enabled)ledger.exportP+=Math.max(0,(load?.dip||0)+(load?.pop||0));}
 function wash(c,water,sediment){if(!enabled||c.pondCell)return {dip:0,pop:0};
  const dip=Math.min(c.soilP,c.soilP*C(.10*water/Math.max(.01,c.soilV+water)),water*.0005),pop=Math.min(c.pSorbed,c.pSorbed*C(sediment/.14));c.soilP-=dip;c.pSorbed-=pop;ledger.washoff+=dip+pop;return {dip,pop};}
 function drink(load){if(enabled)ledger.animalP+=(load?.dip||0)+(load?.pop||0);}
 function returnAnimalP(c,fraction){if(!enabled)return 0;const q=ledger.animalP*C(fraction);ledger.animalP-=q;if(c.pondCell)pond.addPhosphate(q);else c.pOrganic+=q;return q;}
 function excrete(c,water){if(!enabled)return;const q=Math.min(ledger.animalP,ledger.animalP*C(water/.00075));ledger.animalP-=q;if(c.pondCell)pond.addPhosphate(q);else c.pOrganic+=q;}
 // Every aerobic carbon pathway draws the same finite oxygen inventory.
 function consumeSoilOxygen(c,carbon,source="fungal",ratio=O2_PER_C){if(!enabled||c.pondCell)return 0;if(!RESPIRATION_SOURCES.includes(source)||!(ratio>0)||!Number.isFinite(carbon))throw Error("Invalid soil respiration");const q=Math.min(c.soilO2,Math.max(0,carbon)*ratio);c.soilO2-=q;add("respirationO2",q);respirationSources[source]+=q;return q/ratio;}
 const consumeFungalOxygen=(c,m)=>consumeSoilOxygen(c,m,"fungal");
 function recordRootInternalOxygen(carbon){const m=Math.max(0,carbon);rootInternalO2+=m*O2_PER_C;return m;}
 function step(c,dt){
  if(!enabled||c.pondCell)return 0;
  const w=warm(c),wet=C(c.moisture),gasState=rootGasState(c),airCap=gasState.capacity,target=gasState.target;
  // Rising water displaces pore gas; account for expelled oxygen instead of
  // retaining dry-soil O2 capacity in saturated soil.
  const displaced=Math.max(0,c.soilO2-airCap);c.soilO2-=displaced;add("oxygenOut",displaced);
  // Exchange with atmospheric O2, then respiration and nitrification draw
  // from the same finite soil oxygen reservoir.
  const gas=(target-c.soilO2)*(-Math.expm1(-dt*gasState.exchangeRate));c.soilO2+=gas;
  if(gas>0)add("oxygenIn",gas);else add("oxygenOut",-gas);
  let ox=rootOxygenFit(c.soilO2,gasState);
  // No independent empirical oxygen sink: actual belowground maintenance,
  // decomposers, fauna and reduced carbon consume oxygen in their own processes.
  // N pools are an explicit NH4/NO3 partition of existing mineral N.
  // Net transfers by the old hydrology are apportioned proportionally for
  // losses, with new mineralization treated primarily as ammonium.
  const now=c.nMass,last=c.mineralNLast;
  if(now>last)c.ammoniumN+=(now-last)*.75;else if(last>0)c.ammoniumN*=now/last;
  c.ammoniumN=C(c.ammoniumN,0,now);
  const oxidized=Math.min(c.ammoniumN,dt*.010*c.ammoniumN*w*ox,c.soilO2/4570);
  c.ammoniumN-=oxidized;c.soilO2-=oxidized*4570;ledger.nitrified+=oxidized;add("nitrificationO2",oxidized*4570);
  ox=rootOxygenFit(c.soilO2,gasState);const reduced=Math.min(c.nMass-c.ammoniumN,dt*.00010*(c.nMass-c.ammoniumN)*w*(1-ox)**2*C((wet-.5)/.5),Math.max(0,c.soilDOC||0)/DENIT_C_PER_N);
  if(reduced>0){const donor=reduced*DENIT_C_PER_N;c.soilDOC-=donor;c.soilDIC=(c.soilDIC||0)+donor;}c.nMass-=reduced;ledger.denitrified+=reduced;c.mineralNLast=c.nMass;
  c.redox=ox;c.rootOxygen=C(c.rootOxygen+(ox-c.rootOxygen)*(1-Math.exp(-dt*.8)),0,1);
  // Buffered soil pH; nitrification acidifies, weathering/reserves buffer.
  c.soilPH=C(c.soilPH+dt*.0018*(6.65-c.soilPH)-oxidized*17,4.5,8.5);
  const acidity=C(Math.abs(c.soilPH-6.5)/2),weather=Math.min(c.pMineral,dt*c.pMineral*.00016*w*(.35+wet));c.pMineral-=weather;c.soilP+=weather;ledger.weathered+=weather;
  const ads=Math.min(c.soilP,dt*.020*c.soilP*(.4+ox+.4*acidity)),des=Math.min(c.pSorbed,dt*.004*c.pSorbed*(.25+.75*(1-ox))*(.5+wet));c.soilP+=des-ads;c.pSorbed+=ads-des;ledger.adsorbed+=ads;ledger.desorbed+=des;
  const min=Math.min(c.pOrganic,dt*.004*c.pOrganic*w*(.15+.85*ox)*C(wet/.3));c.pOrganic-=min;c.soilP+=min;ledger.mineralized+=min;
  const turn=Math.min(c.pBiota,dt*c.pBiota*(.001+.007*(1-ox)+.004*(1-wet)));c.pBiota-=turn;c.pOrganic+=turn;ledger.turnover+=turn;
  // Dry surface stores remain in soil rather than becoming phantom dissolved P.
  if(c.surfaceV<1e-8){c.soilP+=c.surfaceP;c.pSorbed+=c.surfacePOP;c.surfaceP=c.surfacePOP=0;}
  return reduced;
 }
 function stats(){
  const total=pTotal(),oxygen=oTotal(),p=pond.phosphorus();return {...ledger,respirationSources:{...respirationSources},rootInternalO2,total,error:total-ledger.initialP-ledger.inputP+ledger.exportP,
   soilLabile:sum(cells,"soilP"),soilSorbed:sum(cells,"pSorbed"),soilOrganic:sum(cells,"pOrganic"),soilBiota:sum(cells,"pBiota"),mineralP:sum(cells,"pMineral"),surface:sum(cells,"surfaceP")+sum(cells,"surfacePOP"),ground:sum(cells,"groundP")+sum(cells,"vadoseP"),pond:p,
   oxygen,oxygenError:stableSum([oxygen,-ledger.initialO2,-ledger.oxygenIn,ledger.oxygenOut,ledger.respirationO2,ledger.nitrificationO2]),soilRedox:sum(land,"redox")/Math.max(1,land.length),soilPHMean:sum(land,"soilPH")/Math.max(1,land.length),
   ammonium:land.reduce((s,c)=>s+C(c.ammoniumN,0,c.nMass),0),nitrate:land.reduce((s,c)=>s+Math.max(0,c.nMass-c.ammoniumN),0)};
 }
 return {initialize,pause,restore,consumeFungalOxygen,consumeSoilOxygen,recordRootInternalOxygen,save:()=>({...ledger,compensation:{...correction},respirationSources:{...respirationSources},rootInternalO2}),availableN,uptake,turnover,addP,exportP,wash,drink,excrete,returnAnimalP,step,stats,enabled:()=>enabled};
}
