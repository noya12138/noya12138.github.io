import {treeCrownState,matureTreeBiomass} from "./island-allometry.js?v=layout-34";
// Persistent grass shoots and roots in each ground cell. Carbon and nitrogen
// are transferred through the existing ledgers (kg C, kg N), not created.
import {WORLD} from "./island-core.js?v=layout-34";
import {waterLimitedCarbon,waterUseEfficiency} from "./island-ecology-rates.js?v=layout-34";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const TURF_CN=18;
export function turfCarbon(c){return (c.grassShoot||0)+(c.grassRoot||0);}
export function initTurf(c,hydro){
 const amount=Math.min(.009*c.grassHabitat,c.soilCarbon||0,c.nMass*TURF_CN);
 const n=hydro.takeN(c.p,amount/TURF_CN),mass=n*TURF_CN;c.soilCarbon-=mass;
 c.grassShoot=mass*.62;c.grassRoot=mass*.38;c.grassN=n;
}
export function checkTurf(c){return [c.grassShoot,c.grassRoot,c.grassN].every(x=>Number.isFinite(x)&&x>=0)&&turfCarbon(c)<=.040&&c.grassN<=.004;}
export function advanceTurf(c,dt,daylight,hydro,carbon){
 if(!c.grassHabitat)return;
 const total=turfCarbon(c),warm=C((c.soilTemp+2)/14)*C((38-c.soilTemp)/12),water=(c.plantAvailableWater??C((c.moisture-.13)/.30))*C((.98-c.moisture)/.27+.20),oxygen=C(c.rootOxygen),trample=C(c.compaction),flood=C(c.water),snow=C(c.snow);
 const stress=C((1-water)*.55+(1-oxygen)*.45+flood*.65+trample*.80);
 const light=C(c.sun)*(1-.92*snow),capacity=.020*c.grassHabitat;
 const regrow=Math.min(Math.max(0,c.grassRoot-.00006),dt*.009*c.grassRoot*light*warm*water*oxygen*C((.30-c.grassShoot/Math.max(total,1e-12))/.30));c.grassRoot-=regrow;c.grassShoot+=regrow;
 // Daily maintenance is independent of litterfall and nutrient acquisition.
 const q10=2**((c.soilTemp-20)/10),rootMaintenance=dt/WORLD.activeSecondsPerDay*q10*.00819*c.grassRoot*(.25+.75*warm),maintenance=dt/WORLD.activeSecondsPerDay*q10*.0098*c.grassShoot+rootMaintenance;
 const availableN=Math.max(0,hydro.availableN?.(c.p)??c.nMass),storedN=Math.max(0,c.grassN-total/TURF_CN),space=Math.max(0,capacity-total);
 const potential=Math.min(dt*.022*c.grassShoot*light,dt*(c.turfLightCapacity??Infinity))*warm*water*oxygen*(1-.75*trample)*(1-.25*C((c.mossC||0)/.006))*(carbon.co2Factor?.()??1)*C(c.grassN*TURF_CN/Math.max(total,1e-12));
 const demand=Math.min(potential,maintenance+1.25*Math.min(space,(availableN+storedN)*TURF_CN));
 const waterLimited=waterLimitedCarbon(demand,q=>hydro.transpire(c.p,Math.min(q,dt*(c.turfVaporRate??Infinity)),undefined,0,c.p),waterUseEfficiency(c.airTemp??c.soilTemp,c.airHumidity)),fixed=carbon.fix(waterLimited);
 const affordable=Math.min(total+fixed,maintenance),rootOffer=maintenance>0?affordable*rootMaintenance/maintenance:0,rootPaid=hydro.consumeSoilOxygen?.(c.p,rootOffer,"root")??rootOffer,maintenancePaid=affordable-rootOffer+rootPaid,draw=Math.max(0,maintenancePaid-fixed),shootDraw=total>0?draw*c.grassShoot/total:0;
 c.grassShoot-=shootDraw;c.grassRoot-=draw-shootDraw;
 // Unpaid maintenance is oxygen stress, not growth opportunity.
 const remaining=Math.max(0,fixed-maintenance),growthOffer=Math.min(remaining/1.25,Math.max(0,capacity-turfCarbon(c))),n=hydro.takeN(c.p,Math.max(0,growthOffer/TURF_CN-storedN)),growth=Math.min(growthOffer,(n+storedN)*TURF_CN),growthCost=.25*growth,excess=Math.max(0,fixed-maintenancePaid-growth-growthCost);
 c.grassN+=n;
 const rootShare=.30+.26*(1-water)+.12*trample;
 c.grassShoot+=growth*(1-rootShare);c.grassRoot+=growth*rootShare;
 carbon.respire(maintenancePaid+growthCost);if(excess)carbon.deposit(c,excess);
 // Shoots senesce faster in cold/drought/traffic. Surviving roots support
 // regrowth; litter carbon and nitrogen return to soil, respiration to air.
 const shootLoss=Math.min(c.grassShoot,dt*c.grassShoot*(.00030+.0056*stress+.0030*(1-warm)+.0018*snow));
 const rootLoss=Math.min(c.grassRoot,dt*c.grassRoot*(.00012+.00090*stress*(1-.72*C((.25-water)/.25))));
 const pre=turfCarbon(c),loss=shootLoss+rootLoss,returned=pre>0?c.grassN*loss/pre:0;
 c.grassShoot-=shootLoss;c.grassRoot-=rootLoss;c.grassN-=returned;
 hydro.depositN(c.p,returned);carbon.deposit(c,loss);carbon.recordPlant?.("turf",demand,waterLimited,fixed,maintenance,maintenancePaid,growthCost,loss);

}
export function turfAppearance(c){
 const shoot=Math.max(0,c?.grassShoot??.0056),mass=C(shoot/.0085,0,1.45),snow=C(c?.snow||0),cold=C((10-(c?.soilTemp??13))/14),arid=C((.36-(c?.moisture??.45))/.30);
 return {density:C(mass*1.30,0,1),height:C(.24+1.05*Math.sqrt(mass),.24,1.55)*(1-.94*snow),dry:C(arid*.65+cold*.50+(1-C(mass))*.32),snow};
}
export function crownAppearance(b,season,vital,stress,needle,size=1.43,initialC=1.625){
 const shape=treeCrownState(b??matureTreeBiomass(initialC,size,needle),size,needle,initialC),leaf=C(shape.lai/(needle?5:3.5),0,1.6),{width,height}=shape;
 // The simulated foliage mass already includes dormancy and shedding.
 const phenology=1;
 const fill=C(leaf*phenology*(.50+.50*vital)*(1-.25*stress),0,1),leafSize=C(.68+.32*Math.sqrt(leaf),.68,1.08);
 return {width,height,fill,leafSize};
}
