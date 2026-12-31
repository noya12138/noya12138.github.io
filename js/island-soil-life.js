// Persistent, simplified soil food web. C and N pools use kg of element.
// Microbial biomass is explicit, not a rendered population of individuals.
import {waterLimitedCarbon,waterUseEfficiency} from "./island-ecology-rates.js?v=0.1.11.0";
import {turfCapacity,turfEstablishment,turfPatch} from "./island-vegetation.js?v=0.1.11.0";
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
   allocate("grassSeed",.00007+.00033*turfPatch(c),GRASS_CN);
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
 const growth=Math.min(substrate*.40,(hydro.availableN?.(c.p)??c.nMass)*CN,Math.max(0,.014-c.microbeC)),n=hydro.takeN(c.p,growth/CN);
 c.soilCarbon-=substrate;c.microbeC+=growth;c.microbeN+=n;carbon.respire(substrate-growth,"soilRespiration");
 const mortality=Math.min(c.microbeC,dt*c.microbeC*(.0007+.0010*(1-C(activity))));
 const release=c.microbeC>0?c.microbeN*mortality/c.microbeC:0;c.microbeC-=mortality;c.microbeN-=release;carbon.deposit(c,mortality*.84);carbon.respire(mortality*.16,"soilRespiration");hydro.depositN(c.p,release);
 if(c.grassHabitat<=0)return;
 const shade=C(1-c.sun),warm=C((c.soilTemp+3)/18)*C((35-c.soilTemp)/10),wet=C((c.moisture-.25)/.28)*C((1.02-c.moisture)/.25+.15),competition=C(1-(c.grassShoot||0)/.014,.12,1),light=C(daylight*2)*(.42+.58*shade)*(1-.85*c.snow);
 const capacity=.0048*(.15+.85*shade)*c.grassHabitat;
 const potential=Math.min(Math.max(0,capacity-c.mossC),dt*.018*c.mossC*warm*wet*competition*light*(1-.85*c.compaction),(hydro.availableN?.(c.p)??c.nMass)*MOSS_CN),q=carbon.fix(waterLimitedCarbon(potential,v=>hydro.transpire(c.p,v),waterUseEfficiency(c.airTemp??c.soilTemp,c.airHumidity)));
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
   const wet=C((c.moisture-.20)/.35),suit=turfEstablishment(c),capacity=turfCapacity(c),open=C(1-turfMass(c)/Math.max(1e-12,capacity));
   const germRate=season==="spring"?.004:season==="summer"?.00012:0;
   const germ=Math.min(c.grassSeedC,dt*germRate*c.grassSeedC*suit*open,Math.max(0,capacity-turfMass(c)));
   const gn=c.grassSeedC>0?Math.min(c.grassSeedN,c.grassSeedN*(germ/c.grassSeedC)):0;c.grassSeedC-=germ;c.grassSeedN-=gn;c.grassShoot+=germ*.60;c.grassRoot+=germ*.40;c.grassN+=gn;
   const dead=Math.min(c.grassSeedC,dt*c.grassSeedC*(.000015+.000035*(1-wet))),dn=c.grassSeedC>0?Math.min(c.grassSeedN,c.grassSeedN*(dead/c.grassSeedC)):0;c.grassSeedC-=dead;c.grassSeedN-=dn;carbon.deposit(c,dead);hydro.depositN(c.p,dn);
   if(c.mossC>.001&&suit>.10){const nearby=c.neighbors.filter(n=>!n.pondCell&&n.grassHabitat>0&&n.mossC<.003&&n.moisture>.35&&n.compaction<.5);if(nearby.length){const to=nearby[Math.abs(Math.imul(c.i+17*c.j+1,1664525)^tick)%nearby.length],m=Math.min(c.mossC*.02,dt*.015*c.mossC*suit),n=c.mossN*m/c.mossC;c.mossC-=m;c.mossN-=n;hydro.transferBioticP?.(c.p,to.p,n);const q=mossCredits.get(to)||[0,0];q[0]+=m;q[1]+=n;mossCredits.set(to,q);}}
   if((season==="summer"||season==="autumn")&&c.grassShoot>.0018&&suit>.08){
     const seed=Math.min(Math.max(0,.003*c.grassHabitat-c.grassSeedC),Math.max(0,c.grassShoot-.0012*c.grassHabitat),dt*.0015*c.grassShoot*(.40+.60*suit)),n=Math.min(c.grassN,c.grassN*seed/Math.max(turfMass(c),1e-12));c.grassShoot-=seed;c.grassN-=n;c.grassSeedC+=seed;c.grassSeedN+=n;
   }
   if(c.grassShoot<.0018||suit<.12||(season!=="summer"&&season!=="autumn"))continue;
   // Wind biases neighboring destinations; seed banks may remain dormant.
   // Reserve destination capacity across donors before applying credits.
   const candidates=[];
   for(const to of c.neighbors){
     if(to.pondCell||!(to.grassHabitat>0))continue;
     const room=Math.max(0,.003*to.grassHabitat-to.grassSeedC-(credits.get(to)?.[0]||0));
     if(!room)continue;
     const dx=to.p[0]-c.p[0],dz=to.p[1]-c.p[1],length=Math.hypot(dx,dz),speed=Math.hypot(c.windX||0,c.windZ||0);
     const flow=length>0&&speed>0?((c.windX||0)*dx+(c.windZ||0)*dz)/(speed*length):0;
     const gap=C(1-turfMass(to)/Math.max(1e-12,turfCapacity(to)));
     const weight=(.12+.88*gap)*(.55+.45*(1+flow*C(speed/5)));
     candidates.push({to,room,weight});
   }
   const weightSum=candidates.reduce((a,b)=>a+b.weight,0);
   if(!weightSum)continue;
   const shootBefore=c.grassShoot,seedBudget=Math.min(shootBefore*.04,dt*.0012*shootBefore*suit);
   for(const {to,room,weight} of candidates){
     const mass=Math.min(room,seedBudget*weight/weightSum,c.grassShoot);
     const n=Math.min(c.grassN,c.grassN*mass/Math.max(1e-12,turfMass(c)));
     c.grassShoot-=mass;c.grassN-=n;
     hydro.transferBioticP?.(c.p,to.p,n);const q=credits.get(to)||[0,0];q[0]+=mass;q[1]+=n;credits.set(to,q);
   }
 }
 for(const [c,[m,n]] of credits){c.grassSeedC+=m;c.grassSeedN+=n;}for(const [c,[m,n]] of mossCredits){c.mossC+=m;c.mossN+=n;}
}
export function soilLifeStats(cells){return cells.reduce((a,c)=>{a.microbeC+=c.microbeC||0;a.mossC+=c.mossC||0;a.seedC+=c.grassSeedC||0;a.nitrogen+=soilLifeN(c);a.mossCover+=c.mossC>.0007?1:0;a.grassCover+=c.grassShoot>.001?1:0;return a;},{microbeC:0,mossC:0,seedC:0,nitrogen:0,mossCover:0,grassCover:0});}
