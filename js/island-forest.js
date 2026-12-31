import {ACTIVE_LAYOUT} from "./island-layout.js?v=layout-30";
// Reduced-order woody cohorts and differentiated soil fungal guilds.
// All stocks remain reference-equivalent elemental mass, not calibrated field inventories.
import {WORLD} from "./island-core.js?v=layout-30";
import {PN} from "./island-chemistry.js?v=layout-30";
import {biomassTotal,makeBiomass} from "./island-biology.js?v=layout-30";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const days=dt=>dt/WORLD.activeSecondsPerDay;
export const WOODY=Object.freeze({conifer:{depthM:2.15,temp:14,heat:37,moist:.47,drought:.24,flood:.25,light:.64,roots:1.15,frost:-25,quiescence:.70,criticalDays:10,maturity:.55,needle:true},broadleaf:{depthM:2.35,temp:18,heat:41,moist:.62,drought:.31,flood:.35,light:.46,roots:1.20,frost:-19,quiescence:.75,criticalDays:10,maturity:.55},shrub:{depthM:1.35,temp:20,heat:45,moist:.43,drought:.20,flood:.25,light:.54,roots:1.05,frost:-17,quiescence:.80,criticalDays:12,maturity:.48},...(ACTIVE_LAYOUT.mosaic?{riparian:{depthM:2.05,temp:18,heat:42,moist:.82,drought:.45,flood:.88,light:.60,roots:1.35,frost:-23,quiescence:.65,criticalDays:12,maturity:.50,wetAdapted:true},xeric:{depthM:2.5,temp:22,heat:49,moist:.37,drought:.12,flood:.16,light:.78,roots:1.45,frost:-17,quiescence:.87,criticalDays:18,maturity:.52}}:{})});
export const WOODY_SPECIES=Object.freeze(Object.keys(WOODY)),WOOD_SEED_C=.00035,WOOD_RECRUIT_C=.00012,WOOD_CN=25,FUNGUS_CN=12;
export const emptyWoodBank=()=>WOODY_SPECIES.map(()=>[0,0,0,0]);
export function woodSeedC(c){let n=0;for(const a of c.woodSeedBank||[])n+=a[0]+a[2];return n;}
export function woodSeedN(c){let n=0;for(const a of c.woodSeedBank||[])n+=a[1]+a[3];return n;}
export const forestCellC=c=>(c.fungalC||0)+(c.mycoC||0)+(c.woodC||0)+woodSeedC(c);
export const forestCellN=c=>(c.fungalN||0)+(c.mycoN||0)+(c.woodN||0)+woodSeedN(c);
export const FOREST_FIELDS=["fungalC","fungalN","mycoC","mycoN","woodC","woodN","pFungal","pMyco","pWood","pWoodSeed"];
export function initForestCell(c,rootCover=0){for(const k of FOREST_FIELDS)c[k]=0;c.woodSeedBank=emptyWoodBank();c.woodAz=0;c.understoryCover=0;if(c.pondCell)return;const f=.25,m=.10*C(rootCover),oldC=c.microbeC||0,oldN=c.microbeN||0;c.fungalC=oldC*f;c.fungalN=oldN*f;c.mycoC=oldC*m;c.mycoN=oldN*m;c.microbeC=oldC-c.fungalC-c.mycoC;c.microbeN=oldN-c.fungalN-c.mycoN;const p=c.pBiota||0;c.pFungal=Math.min(p*f,c.fungalN*PN);c.pMyco=Math.min(p*m,c.mycoN*PN);c.pBiota-=c.pFungal+c.pMyco;}
export function validForestCell(c){return FOREST_FIELDS.every(k=>Number.isFinite(c[k])&&c[k]>=0)&&Array.isArray(c.woodSeedBank)&&c.woodSeedBank.length===WOODY_SPECIES.length&&c.woodSeedBank.every(b=>Array.isArray(b)&&b.length===4&&b.every(x=>Number.isFinite(x)&&x>=0))&&Math.abs(c.pWoodSeed-PN*woodSeedN(c))<1e-9&&Number.isFinite(c.woodAz)&&Number.isFinite(c.understoryCover)&&c.understoryCover>=0&&c.understoryCover<=1;}
export function initialForest(){return {mycoPaymentC:0,mycoHostN:0,mycoHostP:0,fungalDecayC:0,fungalDecayN:0,fungalDecayP:0,woodDepositedC:0,woodDepositedN:0,woodDepositedP:0,woodDecayC:0,woodSeedRainC:0,woodSeedRainN:0,woodSeedRainP:0,woodBankedC:0,woodRecruits:0,woodDeaths:0,woodSeedDecayC:0,snagBreaks:0};}
export function validForest(s){return s&&Object.keys(initialForest()).every(k=>Number.isFinite(s[k])&&s[k]>=0);}
export function addWoodSeed(c,species,m,n,ready=false){const i=WOODY_SPECIES.indexOf(species);if(c.pondCell||i<0||!(m>0&&n>0))return false;const k=ready?2:0;c.woodSeedBank[i][k]+=m;c.woodSeedBank[i][k+1]+=n;c.pWoodSeed+=PN*n;return true;}
export function addDeadwood(c,m,n,p,stats,angle=null){if(!(m>0||n>0||p>0)||c.pondCell)return false;if(Number.isFinite(angle))c.woodAz=angle;c.woodC+=m;c.woodN+=n;c.pWood+=p;stats.woodDepositedC+=m;stats.woodDepositedN+=n;stats.woodDepositedP+=p;return true;}
export function fungalActivity(c){const t=C(1.7**((c.soilTemp-18)/10),.03,2),water=C((c.moisture-.07)/.28)*C((1.07-c.moisture)/.37+.12),oxygen=C(c.rootOxygen);return t*water*oxygen*C(c.fungalC/.0015,0,3);}
// Fungi decompose lignocellulose/aged litter. Mineralization, humification,
// growth and respiration are bounded by donor C/N/P and do not duplicate soil microbes.
export function advanceForestSoil(c,dt,carbon,stats,hydro){if(c.pondCell)return;const d=days(dt),activity=fungalActivity(c);
 function decompose(ck,nk,pk,rate){const old=c[ck];if(!(old>0&&activity>0))return;const q=Math.min(old*-Math.expm1(-d*rate*activity),Math.max(0,c.soilO2)/2666.6666666667),n=c[nk]*q/old,p=Math.min(c[pk],pk==="pWood"?c[pk]*q/old:n*PN),g=Math.min(q*.35,n*FUNGUS_CN,p/PN*FUNGUS_CN),gn=g/FUNGUS_CN,gp=gn*PN;c[ck]-=q;c[nk]-=n;c[pk]-=p;c.fungalC+=g;c.fungalN+=gn;c.pFungal+=gp;const rest=q-g,humus=rest*.35;c.humusC+=humus;c.humusN+=(n-gn)*.35;c.pOrganic+=(p-gp)*.35;const resp=hydro.consumeFungalOxygen(c.p,rest-humus);carbon.respire(resp,"soilRespiration");c.humusC+=rest-humus-resp;c.nMass+=(n-gn)*.65;c.soilP+=(p-gp)*.65;stats.fungalDecayC+=q;stats.fungalDecayN+=n;stats.fungalDecayP+=p;if(ck==="woodC")stats.woodDecayC+=q;}
 decompose("woodC","woodN","pWood",.0015);decompose("agedLeafC","agedLeafN","pOrganic",.025);
 for(const [ck,nk,pk,rate] of [["fungalC","fungalN","pFungal",.008],["mycoC","mycoN","pMyco",.012]]){const f=-Math.expm1(-d*rate*(1+.6*(1-C(activity)))),m=c[ck]*f,n=c[nk]*f,p=c[pk]*f;c[ck]-=m;c[nk]-=n;c[pk]-=p;const resp=hydro.consumeFungalOxygen(c.p,m*.30);c.humusC+=m-resp;c.humusN+=n;c.pOrganic+=p;carbon.respire(resp,"soilRespiration");}
}
// Explicit trade: host pays existing reserve carbon; partner acquires finite
// mineral N/P, retains a share, and returns the rest to the host. No partner
// growth or nutrient delivery on empty reserve or absent local fungal biomass.
export function mycorrhizalTrade(c,b,dt,{hydro,carbon,stats,rootFit=1,needN=Infinity}){
 if(c.pondCell||!(c.mycoC>0)||!(b.reserve>0)||!(b.root>0)||rootFit<=0||needN<=0)return 0;
 const floor=.015*(b.root+b.stem+b.leaf),maxPay=Math.min(Math.max(0,b.reserve-floor),dt*.0025*b.root*C(rootFit)*C(c.mycoC/.00015),Math.max(0,c.soilO2)/(2666.6666666667*.54)),available=hydro.availableN(c.p),demand=Math.min(needN/.65,maxPay/6,available);if(!(demand>0))return 0;
 const n=hydro.takeN(c.p,demand),cost=Math.min(maxPay,n*6),keep=n*.35,pKeep=Math.min(c.pBiota,keep*PN),returned=n-keep; b.reserve-=cost;c.mycoC+=cost*.46;c.mycoN+=keep;c.pBiota-=pKeep;c.pMyco+=pKeep;const resp=hydro.consumeFungalOxygen(c.p,cost*.54);carbon.respire(resp,"soilRespiration");c.humusC+=cost*.54-resp;stats.mycoPaymentC+=cost;stats.mycoHostN+=returned;stats.mycoHostP+=returned*PN;return returned;
}
export function advanceWoodSeedBank(c,d,{recruit,stats,carbon}){if(c.pondCell)return;const temp=c.soilTemp,wet=C(c.plantAvailableWater??c.moisture),light=C(Math.max(c.sun,.60*(1-(c.shelter||0)))),depth=c.surfaceDepth*WORLD.lengthMeters;for(let i=0;i<WOODY_SPECIES.length;i++){const kind=WOODY_SPECIES[i],spec=WOODY[kind],b=c.woodSeedBank[i];if(b[0]+b[2]<=0)continue;const cue=kind==="shrub"?.025+.06*C((temp-6)/18)*(1-wet):temp>=-2&&temp<10&&wet>.15?.08:.008,f=-Math.expm1(-d*cue);let m=b[0]*f,n=b[1]*f;b[0]-=m;b[1]-=n;b[2]+=m;b[3]+=n;const decay=-Math.expm1(-d*.0015*(1+.6*wet));for(const k of [0,2]){m=b[k]*decay;n=b[k+1]*decay;b[k]-=m;b[k+1]-=n;c.pWoodSeed=Math.max(0,c.pWoodSeed-PN*n);c.soilP+=PN*n;c.nMass+=n;carbon.deposit(c,m);stats.woodSeedDecayC+=m;}
  if(!(temp>5&&temp<spec.heat-5&&wet>Math.max(.26,spec.drought*.85)&&depth<.005&&c.rootOxygen>.22&&light>spec.light*.13&&c.compaction<.65&&c.grassShoot<.012&&b[2]>=WOOD_RECRUIT_C))continue;m=Math.min(b[2],WOOD_SEED_C,Math.max(WOOD_RECRUIT_C,b[2]*.4));n=b[3]*m/b[2];if(n>m/WOOD_CN*.45&&recruit(c,kind,m,n)){b[2]-=m;b[3]-=n;c.pWoodSeed=Math.max(0,c.pWoodSeed-PN*n);c.pBiota+=PN*n;stats.woodRecruits++;}}
}
export function forestSummary(cells,s,items){const v={...s,bacterialC:0,fungalC:0,mycoC:0,deadwoodC:0,deadwoodN:0,deadwoodP:0,seedC:0,seedN:0,woody:Object.fromEntries(WOODY_SPECIES.map(k=>[k,0]))};for(const c of cells){v.bacterialC+=c.microbeC;v.fungalC+=c.fungalC;v.mycoC+=c.mycoC;v.deadwoodC+=c.woodC;v.deadwoodN+=c.woodN;v.deadwoodP+=c.pWood;v.seedC+=woodSeedC(c);v.seedN+=woodSeedN(c);}for(const o of items)if(o.stage==="woody")v.woody[o.woodKind]++;return v;}
