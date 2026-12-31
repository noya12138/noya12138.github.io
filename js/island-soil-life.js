// Persistent, simplified soil food web. C and N pools use kg of element.
// Microbial biomass is explicit, not a rendered population of individuals.
import {waterLimitedCarbon,waterUseEfficiency} from "./island-ecology-rates.js?v=layout-35";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const CN=9,MOSS_CN=24,GRASS_CN=18;
const turfMass=c=>(c.grassShoot||0)+(c.grassRoot||0);
export const soilLifeC=c=>(c.microbeC||0)+(c.mossC||0)+(c.grassSeedC||0);
export const soilLifeN=c=>(c.microbeN||0)+(c.mossN||0)+(c.grassSeedN||0);
const keys=["microbeC","microbeN","mossC","mossN","grassSeedC","grassSeedN"];
export function checkSoilLife(c){return keys.every(k=>Number.isFinite(c[k])&&c[k]>=0)&&c.microbeC<1&&c.mossC<.1&&c.grassSeedC<.1;}
export function initSoilLife(c,hydro){
 for(const k of keys)c[k]=0;
 if(c.pondCell)return;
 function allocate(name,q,cn){const m=Math.min(q,c.soilCarbon,c.nMass*cn),n=hydro.takeN(c.p,m/cn);c[name+"C"]=n*cn;c[name+"N"]=n;c.soilCarbon-=n*cn;}
 allocate("microbe",.0018+.001*c.moisture,CN);
 if(c.grassHabitat>0){
   const patch=.5+.5*Math.sin(c.i*2.7+c.j*3.9);
   allocate("moss",.00035+.0012*patch*(1-c.grassHabitat*.35),MOSS_CN);
   allocate("grassSeed",.00014+.00025*patch,GRASS_CN);
 }
}
export function soilMicrobialActivity(c){
 if(c.pondCell)return 0;
 const t=C(Math.pow(1.8,((c.soilTemp??13)-18)/10),.12,2.6),water=C((c.moisture-.08)/.35)*C((1.03-c.moisture)/.30+.12);
 return t*water*C(.12+.88*c.rootOxygen)*C((c.microbeC||0)/.002,.04,3);
}
export function advanceSoilLife(c,dt,daylight,hydro,carbon){
 if(c.pondCell)return;
 const activity=soilMicrobialActivity(c),substrate=Math.min(c.soilCarbon,dt*.00012*c.soilCarbon*activity);
 // Carbon use efficiency depends on oxygen and mineral N. Growth immobilizes N;
 // respiration, turnover and necromass remain in the existing system ledger.
 const offer=Math.min(substrate*.40,(hydro.availableN?.(c.p)??c.nMass)*CN,Math.max(0,.014-c.microbeC)),respirationOffer=substrate-offer,resp=hydro.consumeSoilOxygen?.(c.p,respirationOffer,"microbe")??respirationOffer,scale=respirationOffer>0?C(resp/respirationOffer):0,n=hydro.takeN(c.p,offer*scale/CN),growth=n*CN;
 c.soilCarbon-=resp+growth;c.microbeC+=growth;c.microbeN+=n;carbon.respire(resp,"soilRespiration");
 const mortality=Math.min(c.microbeC,dt*c.microbeC*(.0007+.0010*(1-C(activity))));
 const release=c.microbeC>0?c.microbeN*mortality/c.microbeC:0;c.microbeC-=mortality;c.microbeN-=release;carbon.deposit(c,mortality);hydro.depositN(c.p,release);
 if(c.grassHabitat<=0)return;
 const shade=C(1-c.sun),warm=C((c.soilTemp+3)/18)*C((35-c.soilTemp)/10),wet=C((c.moisture-.25)/.28)*C((1.02-c.moisture)/.25+.15),competition=C(1-(c.grassShoot||0)/.014,.12,1),light=C(daylight*2)*(.42+.58*shade)*(1-.85*c.snow);
 const capacity=.0048*(.15+.85*shade)*c.grassHabitat;
 const potential=Math.min(Math.max(0,capacity-c.mossC),Math.min(dt*.018*c.mossC*light,dt*(c.mossLightCapacity??Infinity))*warm*wet*competition*(1-.85*c.compaction),(hydro.availableN?.(c.p)??c.nMass)*MOSS_CN),q=carbon.fix(waterLimitedCarbon(potential,v=>hydro.transpire(c.p,Math.min(v,dt*(c.mossVaporRate??Infinity)),undefined,0,c.p),waterUseEfficiency(c.airTemp??c.soilTemp,c.airHumidity)));
 c.mossC+=q;c.mossN+=hydro.takeN(c.p,q/MOSS_CN);
 const loss=Math.min(c.mossC,dt*c.mossC*(.00045+.00375*(1-wet)+.00255*c.compaction+.0021*(1-warm)+.00075*(1-shade)*(1-wet)+.00225*c.water));
 const lostN=c.mossC>0?c.mossN*loss/c.mossC:0;c.mossC-=loss;c.mossN-=lostN;carbon.deposit(c,loss);hydro.depositN(c.p,lostN);

}
// All propagules are biomass transferred from existing grass, not newly
// generated mass. Evaluate donors once, then credit destinations together.
export function spreadGroundLife(cells,dt,tick,hydro,carbon,season="spring"){
 // A persistent seed bank stores a fraction of actual late-season production.
 // Germination is seasonal; viable seeds lose only a fraction over a year.
 const credits=new Map(),mossCredits=new Map();
 for(const c of cells){
   if(c.pondCell||c.grassHabitat<=0)continue;
   const wet=C((c.moisture-.20)/.35),warm=C((c.soilTemp-2)/15),suit=wet*warm*C(c.rootOxygen)*(1-.75*c.compaction)*(1-.8*c.water)*(1-.9*c.snow);
   const germRate=season==="spring"?.004:season==="summer"?.00012:0;
   const germ=Math.min(c.grassSeedC,dt*germRate*c.grassSeedC*suit,Math.max(0,.020*c.grassHabitat-(c.grassShoot+c.grassRoot)));
   const gn=c.grassSeedC>0?Math.min(c.grassSeedN,c.grassSeedN*(germ/c.grassSeedC)):0;c.grassSeedC-=germ;c.grassSeedN-=gn;c.grassShoot+=germ*.60;c.grassRoot+=germ*.40;c.grassN+=gn;
   const dead=Math.min(c.grassSeedC,dt*c.grassSeedC*(.000015+.000035*(1-wet))),dn=c.grassSeedC>0?Math.min(c.grassSeedN,c.grassSeedN*(dead/c.grassSeedC)):0;c.grassSeedC-=dead;c.grassSeedN-=dn;carbon.deposit(c,dead);hydro.depositN(c.p,dn);
   if(c.mossC>.001&&suit>.10){const nearby=c.neighbors.filter(n=>!n.pondCell&&n.grassHabitat>0&&n.mossC<.003&&n.moisture>.35&&n.compaction<.5);if(nearby.length){const to=nearby[Math.abs(Math.imul(c.i+17*c.j+1,1664525)^tick)%nearby.length],m=Math.min(c.mossC*.02,dt*.015*c.mossC*suit),n=c.mossN*m/c.mossC;c.mossC-=m;c.mossN-=n;const q=mossCredits.get(to)||[0,0];q[0]+=m;q[1]+=n;mossCredits.set(to,q);}}
   if((season==="summer"||season==="autumn")&&c.grassShoot>.0018&&suit>.08){
     const seed=Math.min(Math.max(0,.003*c.grassHabitat-c.grassSeedC),Math.max(0,c.grassShoot-.0012*c.grassHabitat),dt*.0015*c.grassShoot*(.40+.60*suit)),n=Math.min(c.grassN,c.grassN*seed/Math.max(turfMass(c),1e-12));c.grassShoot-=seed;c.grassN-=n;c.grassSeedC+=seed;c.grassSeedN+=n;
   }
   if(c.grassShoot<.0018||suit<.16||season==="winter")continue;
   const candidates=c.neighbors.filter(n=>!n.pondCell&&n.grassHabitat>0&&n.grassShoot+n.grassRoot+n.grassSeedC<.016*n.grassHabitat);
   if(!candidates.length)continue;
   const pick=Math.abs(Math.imul(c.i*31+c.j+1,1103515245)^Math.imul(tick+1,12345))%candidates.length,to=candidates[pick];
   const mass=Math.min(c.grassShoot*.04,dt*.0012*c.grassShoot*suit,Math.max(0,.012*to.grassHabitat-to.grassSeedC)),n=c.grassN*mass/Math.max(1e-12,c.grassShoot+c.grassRoot);
   c.grassShoot-=mass;c.grassN-=n;
   const q=credits.get(to)||[0,0];q[0]+=mass;q[1]+=n;credits.set(to,q);
 }
 for(const [c,[m,n]] of credits){c.grassSeedC+=m;c.grassSeedN+=n;}for(const [c,[m,n]] of mossCredits){c.mossC+=m;c.mossN+=n;}
}
export function soilLifeStats(cells){return cells.reduce((a,c)=>{a.microbeC+=c.microbeC||0;a.mossC+=c.mossC||0;a.seedC+=c.grassSeedC||0;a.nitrogen+=soilLifeN(c);a.mossCover+=c.mossC>.0007?1:0;a.grassCover+=c.grassShoot>.001?1:0;return a;},{microbeC:0,mossC:0,seedC:0,nitrogen:0,mossCover:0,grassCover:0});}
