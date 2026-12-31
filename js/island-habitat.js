import {rootVentilation,rootFloodStress} from "./island-stress.js?v=layout-35";
// Functional temperate herb guilds, not calibrated individual taxa. All seed
// quantities are actual reference C/N stocks; P is paired with seed N.
import {PLANTS} from "./island-systems.js?v=layout-35";
import {WORLD} from "./island-core.js?v=layout-35";
import {HERB_CN,biomassTotal} from "./island-biology.js?v=layout-35";
import {PN} from "./island-chemistry.js?v=layout-35";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const HERB_SPECIES=Object.freeze(Object.keys(PLANTS));
export const SEED_PACKET_C=.00020,SEEDLING_C=.000055;
export const emptySeedBank=()=>HERB_SPECIES.map(()=>[0,0,0,0]); // dormant C,N; ready C,N
export function seedBankC(c){let t=0;for(const a of c.herbSeedBank||[])t+=a[0]+a[2];return t;}
export function seedBankN(c){let t=0;for(const a of c.herbSeedBank||[])t+=a[1]+a[3];return t;}
export function validSeedBank(c){return Array.isArray(c.herbSeedBank)&&c.herbSeedBank.length===HERB_SPECIES.length&&c.herbSeedBank.every(a=>Array.isArray(a)&&a.length===4&&a.every(x=>Number.isFinite(x)&&x>=0))&&Number.isFinite(c.pSeed)&&c.pSeed>=0&&Math.abs(c.pSeed-PN*seedBankN(c))<1e-9;}
export function addSeed(c,species,m,n,{ready=false}={}){const i=HERB_SPECIES.indexOf(species);if(i<0||c.pondCell||!(m>0&&n>0))return false;const b=c.herbSeedBank[i],k=ready?2:0;b[k]+=m;b[k+1]+=n;c.pSeed+=n*PN;return true;}
export function initialSuccession(){return {seedRainC:0,seedRainN:0,seedRainP:0,bankedC:0,bankedN:0,germinatedC:0,germinatedN:0,decayedC:0,decayedN:0,immigrants:0,recruits:0,herbDeaths:0,exhaustionDeaths:0,stressDeaths:0};}
export function validSuccession(s){return s&&Object.keys(initialSuccession()).every(k=>Number.isFinite(s[k])&&s[k]>=0);}
export function herbEnvironment(spec,{water,moisture,oxygen,light,temp,compaction,flood,hydroperiod=0}){
 const moistureFit=C((water-spec.drought*.33)/Math.max(.10,.72-spec.drought*.33))*C(1-Math.abs(moisture-spec.moist)*1.35),thermalFit=C(1-Math.abs(temp-spec.temp)/(spec.heat-spec.temp)),lightFit=C(light/(light+spec.light*.36+1e-9)),aeration=rootVentilation(spec,oxygen,compaction,hydroperiod,flood);
 const dry=C((spec.drought-water)/Math.max(.06,spec.drought)),soak=rootFloodStress(spec,{moisture,oxygen:aeration,flood,hydroperiod}),cold=C((spec.frost-temp)/12),hot=C((temp-spec.heat)/7),stress=C(.78*dry+.82*soak+.75*cold+.85*hot+.45*C((.35-aeration)/.35)+.23*compaction);
 const lethal=(water<spec.drought*.09&&temp>spec.temp+5)||(soak>.55&&aeration<.12)||temp<spec.frost-4||temp>spec.heat+3;
 return {moistureFit,thermalFit,lightFit,rootAeration:aeration,stress,dry,soak,lethal,droughtDormancy:spec.quiescence*dry};
}
export function initHerbViability(b){return {initialC:biomassTotal(b),exhaustedDays:0,criticalDays:0};}
export function validHerbViability(v){return v&&["initialC","exhaustedDays","criticalDays"].every(k=>Number.isFinite(v[k])&&v[k]>=0);}
export function updateHerbViability(v,b,dt,spec,env){const days=dt/WORLD.activeSecondsPerDay,total=biomassTotal(b),viable=b.root+b.reserve;v.exhaustedDays=viable<Math.max(.000002,v.initialC*.03)?v.exhaustedDays+days:Math.max(0,v.exhaustedDays-2*days);v.criticalDays=env.lethal?v.criticalDays+days:Math.max(0,v.criticalDays-days);if(total<Math.min(.000025,v.initialC*.05)||v.exhaustedDays>=4)return "exhaustion";if(v.criticalDays>=spec.criticalDays)return "stress";return "";}
// Daily seed cohort processes remain dormant until weather/site cues match.
// Decay moves banked elemental stocks back to soil (no new biomass).
export function advanceHerbSeedBank(c,days,{recruit,returnToSoil,stats}){
 if(c.pondCell)return;
 for(let i=0;i<HERB_SPECIES.length;i++){const species=HERB_SPECIES[i],spec=PLANTS[species],b=c.herbSeedBank[i];if(b[0]+b[2]<=0)continue;
 const wet=C(c.plantAvailableWater??c.moisture),temp=c.soilTemp,depth=c.surfaceDepth*WORLD.lengthMeters,light=C(Math.max(c.sun,.60*(1-(c.shelter||0)))),chill=temp>=-1&&temp<8&&wet>.2,drawdown=depth<.005&&wet>.38;
 const cue=spec.seedDormancy==="chill"?(chill?.12:0):spec.seedDormancy==="drawdown"?(drawdown?.12:0):(.025+.09*C((temp-5)/20)*(1-wet));
 let f=-Math.expm1(-days*cue),m=b[0]*f,n=b[1]*f;b[0]-=m;b[1]-=n;b[2]+=m;b[3]+=n;
 f=-Math.expm1(-days*spec.seedDecay*(1+.6*wet*C((temp+4)/25)));
 for(const k of [0,2]){m=b[k]*f;n=b[k+1]*f;b[k]-=m;b[k+1]-=n;c.pSeed=Math.max(0,c.pSeed-PN*n);returnToSoil(c,m,n,PN*n);stats.decayedC+=m;stats.decayedN+=n;}
 const germinationFit=temp>5&&temp<spec.heat-5&&wet>Math.max(.20,spec.drought*.75)&&depth<.005&&c.rootOxygen>.18&&c.compaction<.70&&light>spec.light*.12&&c.grassShoot<.013&&c.freshLeafC<.035;
 if(!germinationFit||b[2]<SEEDLING_C||b[3]<SEEDLING_C/HERB_CN*.65)continue;
 m=Math.min(b[2],SEED_PACKET_C,Math.max(SEEDLING_C,b[2]*.35));n=b[3]*m/b[2];if(recruit(c,species,m,n)){b[2]-=m;b[3]-=n;c.pSeed=Math.max(0,c.pSeed-PN*n);c.pBiota+=PN*n;stats.germinatedC+=m;stats.germinatedN+=n;stats.recruits++;}
 }
}
export function immigrantExpectation(areaM2,season){const factor=season==="winter"?.10:season==="spring"?.45:season==="summer"?.80:1;return areaM2*.001/WORLD.massKg/365.2425/SEED_PACKET_C*factor;}

export function seedLandingCells(cells,{edgeDistance,isFree}){return cells.filter(c=>!c.pondCell&&edgeDistance(c.p)<=WORLD.fieldSpacing*2.1&&isFree(c.p));}
