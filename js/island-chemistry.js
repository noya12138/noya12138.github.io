// Conserved reference-equivalent P and soil oxygen, plus local mineral-N speciation.
// Rates are illustrative effective kinetics, not calibrated field chemistry.
// Soil P is lumped across the biological community; it does not pretend to
// attach a separate elemental inventory to every rendered plant or animal.
import {compensatedAdd,emptyCorrection,restoreCorrection,stableSum} from "./island-numerics.js?v=0.1.11.1";
import {soilNutrientProfile} from './island-soil-nutrients.js?v=0.1.11.1';
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const PN=.13;
export const P_FIELDS=Object.freeze(["soilP","surfaceP","groundP","surfacePOP","pSorbed","pOrganic","pBiota","pMineral"]);
export const CHEM_FIELDS=Object.freeze([...P_FIELDS,"soilO2","ammoniumN","mineralNLast","soilPH","redox"]);
const KEYS=["initialP","inputP","exportP","animalP","initialO2","oxygenIn","oxygenOut","respirationO2","nitrificationO2","nitrified","denitrified","weathered","adsorbed","desorbed","mineralized","uptake","turnover","washoff"];
const zero=()=>Object.fromEntries(KEYS.map(k=>[k,0]));
const sum=(cs,k)=>cs.reduce((a,c)=>a+(c[k]||0),0);
const warm=c=>C((c.soilTemp+4)/24,0,1.6);
const capacity=c=>12*C(1-.78*c.moisture-.15*c.compaction,.06,1);
export function createSoilChemistry(cells,pond,initialSoilProfile=null){
 let ledger=zero(),correction=emptyCorrection(KEYS),enabled=false;
 const add=(k,q)=>compensatedAdd(ledger,correction,k,q);
 const land=cells.filter(c=>!c.pondCell);
 const pTotal=()=>P_FIELDS.reduce((s,k)=>s+sum(cells,k),0)+pond.phosphorus().total+ledger.animalP;
 const oTotal=()=>sum(cells,"soilO2");
 function initialize(){
  ledger=zero();correction=emptyCorrection(KEYS);for(const c of cells){for(const k of CHEM_FIELDS)c[k]=0;c.soilPH=6.7;c.redox=0;
   if(c.pondCell)continue;
   const cover=C(c.grassHabitat||0),root=C((c.grassRoot||0)/.008);
   c.soilP=.0026+.0010*cover;c.pSorbed=.009+.006*cover;c.pOrganic=.004+.005*cover;c.pMineral=.021;
   c.pBiota=.0005+.0012*root;c.soilO2=capacity(c)*C(c.rootOxygen,.08,1);
   c.ammoniumN=c.nMass*.32;c.mineralNLast=c.nMass;c.soilPH=6.5+.4*C(c.moisture);c.redox=C(c.rootOxygen);
   const profile=initialSoilProfile?.(c.p);if(profile){const q=soilNutrientProfile(c,profile);c.soilP=q.labileP;c.pSorbed=q.sorbedP;c.pOrganic=q.organicP;c.pMineral=q.mineralP;c.soilPH=q.pH;
    // Initial live organisms acquired finite P from the existing soil reserve.
    const target=PN*((c.grassN||0)+(c.grassSeedN||0)+(c.microbeN||0)+(c.mossN||0)),labile=Math.min(c.soilP,target),sorbed=Math.min(c.pSorbed,target-labile);
    c.soilP-=labile;c.pSorbed-=sorbed;c.pBiota=labile+sorbed;}}
  enabled=true;ledger.initialP=pTotal();ledger.initialO2=oTotal();
 }
 function pause(){enabled=false;}
 function restore(s){if(!s||KEYS.some(k=>!Number.isFinite(s[k])||s[k]<0)||cells.some(c=>CHEM_FIELDS.some(k=>!Number.isFinite(c[k])||c[k]<0)||c.redox>1||c.soilPH<3||c.soilPH>10))throw Error("Invalid soil chemistry checkpoint");ledger=Object.fromEntries(KEYS.map(k=>[k,s[k]]));correction=restoreCorrection(s.compensation,KEYS);enabled=true;}
 function availableN(c){return enabled&&!c.pondCell?Math.min(c.nMass,c.soilP/PN):c.nMass;}
 function uptake(c,n){if(!enabled||c.pondCell)return;const p=Math.min(c.soilP,Math.max(0,n)*PN);c.soilP-=p;c.pBiota+=p;ledger.uptake+=p;}
 function turnover(c,n){if(!enabled||c.pondCell)return;const p=Math.min(c.pBiota,Math.max(0,n)*PN);c.pBiota-=p;c.pOrganic+=p;ledger.turnover+=p;}
 function transferBioticP(from,to,n){if(!enabled||from===to||from.pondCell||to.pondCell)return 0;const p=Math.min(from.pBiota,Math.max(0,n)*PN);from.pBiota-=p;to.pBiota+=p;return p;}
 function consumeBioticP(c,n){if(!enabled||c.pondCell)return 0;const p=Math.min(c.pBiota,Math.max(0,n)*PN);c.pBiota-=p;ledger.animalP+=p;return p;}
 function addP(c,q){if(!enabled)return;const p=Math.max(0,q);if(c.pondCell)pond.addPhosphate(p);else c.soilP+=p;ledger.inputP+=p;}
 function exportP(load){if(enabled)ledger.exportP+=Math.max(0,(load?.dip||0)+(load?.pop||0));}
 function wash(c,water,sediment){if(!enabled||c.pondCell)return {dip:0,pop:0};
  const dip=Math.min(c.soilP,c.soilP*C(.10*water/Math.max(.01,c.soilV+water)),water*.0005),pop=Math.min(c.pSorbed,c.pSorbed*C(sediment/.14));c.soilP-=dip;c.pSorbed-=pop;ledger.washoff+=dip+pop;return {dip,pop};}
 function drink(load){if(enabled)ledger.animalP+=(load?.dip||0)+(load?.pop||0);}
 function returnAnimalP(c,fraction){if(!enabled)return 0;const q=ledger.animalP*C(fraction);ledger.animalP-=q;if(c.pondCell)pond.addPhosphate(q);else c.pOrganic+=q;return q;}
 function excrete(c,water){if(!enabled)return;const q=Math.min(ledger.animalP,ledger.animalP*C(water/.00075));ledger.animalP-=q;if(c.pondCell)pond.addPhosphate(q);else c.pOrganic+=q;}
 function step(c,dt){
  if(!enabled||c.pondCell)return 0;
  const w=warm(c),wet=C(c.moisture),airCap=capacity(c),target=airCap*C(1-.55*c.water-.35*c.ice,.05,1);
  // Exchange with atmospheric O2, then respiration and nitrification draw
  // from the same finite soil oxygen reservoir.
  const gas=(target-c.soilO2)*(1-Math.exp(-dt*(.08+.34*(1-wet)**2)));c.soilO2+=gas;
  if(gas>0)add("oxygenIn",gas);else add("oxygenOut",-gas);
  let ox=C(c.soilO2/Math.max(.001,airCap));
  const resp=Math.min(c.soilO2,dt*.04*w*(.25+C((c.microbeC||0)/.004,0,3)+C((c.grassRoot||0)/.008))*C(wet/.3));
  c.soilO2-=resp;add("respirationO2",resp);
  // N pools are an explicit NH4/NO3 partition of existing mineral N.
  // Net transfers by the old hydrology are apportioned proportionally for
  // losses, with new mineralization treated primarily as ammonium.
  const now=c.nMass,last=c.mineralNLast;
  if(now>last)c.ammoniumN+=(now-last)*.75;else if(last>0)c.ammoniumN*=now/last;
  c.ammoniumN=C(c.ammoniumN,0,now);
  const oxidized=Math.min(c.ammoniumN,dt*.010*c.ammoniumN*w*ox,c.soilO2/4570);
  c.ammoniumN-=oxidized;c.soilO2-=oxidized*4570;ledger.nitrified+=oxidized;add("nitrificationO2",oxidized*4570);
  ox=C(c.soilO2/Math.max(.001,airCap));const reduced=Math.min(c.nMass-c.ammoniumN,dt*.00010*(c.nMass-c.ammoniumN)*w*(1-ox)**2*C((wet-.5)/.5));
  c.nMass-=reduced;ledger.denitrified+=reduced;c.mineralNLast=c.nMass;
  c.redox=ox;c.rootOxygen=C(.80*c.rootOxygen+.20*ox,.01,1);
  // Buffered soil pH; nitrification acidifies, weathering/reserves buffer.
  c.soilPH=C(c.soilPH+dt*.0018*(6.65-c.soilPH)-oxidized*17,4.5,8.5);
  const acidity=C(Math.abs(c.soilPH-6.5)/2),mobility=C(wet/.30);
  // Slowly replenish finite labile P from parent mineral dissolution.
  const weather=c.pMineral*(1-Math.exp(-dt*.000004*w*mobility*(.65+.35*acidity)));c.pMineral-=weather;c.soilP+=weather;ledger.weathered+=weather;
  // Reversible adsorption/desorption around a finite sorption partition. The
  // two gross exchange fluxes have matching equilibrium; concentration declines
  // automatically drive net desorption even when soil is well aerated.
  const labileFrac=C(.065*(1-.60*acidity)+.07*(1-ox),.015,.14),exchange=1-Math.exp(-dt*.018*mobility);
  const ads=c.soilP*(1-labileFrac)*exchange,des=c.pSorbed*labileFrac*exchange;
  c.soilP+=des-ads;c.pSorbed+=ads-des;ledger.adsorbed+=ads;ledger.desorbed+=des;
  // P mineralization from decomposing finite organic matter, strongly gated
  // by temperature, moisture and biological activity; no external P creation.
  const activity=C((c.microbeC||0)/.002,.05,2.5);
  const min=c.pOrganic*(1-Math.exp(-dt*.000008*w*mobility*(.15+.85*ox)*activity));c.pOrganic-=min;c.soilP+=min;ledger.mineralized+=min;
  // Living biomass turnover is already coupled to biological N turnover via
  // depositN/turnover; don't mineralize intact live tissue a second time.
  // Dry surface stores remain in soil rather than becoming phantom dissolved P.
  if(c.surfaceV<1e-8){c.soilP+=c.surfaceP;c.pSorbed+=c.surfacePOP;c.surfaceP=c.surfacePOP=0;}
  return reduced;
 }
 function stats(){
  const total=pTotal(),oxygen=oTotal(),p=pond.phosphorus();return {...ledger,total,error:total-ledger.initialP-ledger.inputP+ledger.exportP,
   soilLabile:sum(cells,"soilP"),soilSorbed:sum(cells,"pSorbed"),soilOrganic:sum(cells,"pOrganic"),soilBiota:sum(cells,"pBiota"),mineralP:sum(cells,"pMineral"),surface:sum(cells,"surfaceP")+sum(cells,"surfacePOP"),ground:sum(cells,"groundP"),pond:p,
   oxygen,oxygenError:stableSum([oxygen,-ledger.initialO2,-ledger.oxygenIn,ledger.oxygenOut,ledger.respirationO2,ledger.nitrificationO2]),soilRedox:sum(land,"redox")/Math.max(1,land.length),soilPHMean:sum(land,"soilPH")/Math.max(1,land.length),
   ammonium:land.reduce((s,c)=>s+C(c.ammoniumN,0,c.nMass),0),nitrate:land.reduce((s,c)=>s+Math.max(0,c.nMass-c.ammoniumN),0)};
 }
 return {initialize,pause,restore,save:()=>({...ledger,compensation:{...correction}}),availableN,uptake,turnover,transferBioticP,consumeBioticP,addP,exportP,wash,drink,excrete,returnAnimalP,step,stats,enabled:()=>enabled};
}
