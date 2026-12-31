// Persistent grass shoots and roots in each ground cell. Carbon and nitrogen
// are transferred through the existing ledgers (kg C, kg N), not created.
import {waterLimitedCarbon,waterUseEfficiency} from "./island-ecology-rates.js?v=0.1.11.0";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const TURF_CN=18;
// Optical cover per living shoot carbon, reflecting overlapping tillers.
// Display calibration only; no change to the stored mass or growth budget.
export const TURF_COVER_COEFFICIENT=3.8;
// Smooth terrain-scale variation in establishment, not an independent visual mask.
// No new state or nutrients; every gram still comes from the original local soil.
const hash=(i,j)=>{let h=Math.imul(i+8791,1597334677)^Math.imul(j-4937,3812015801);h=Math.imul(h^(h>>>16),2246822507);return ((h^(h>>>13))>>>0)/4294967296;};
function patchNoise(x,z){const i=Math.floor(x),j=Math.floor(z),a=x-i,b=z-j,u=a*a*(3-2*a),v=b*b*(3-2*b);return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v;}
export function turfPatch(c){
 const [x,z]=c.p||[0,0],coarse=patchNoise(x*.42+11,z*.42-8),fine=patchNoise(x*1.18-3,z*1.18+5);
 const q=C(.78*coarse+.22*fine);
 return C((q-.14)/.68);
}
export function turfCapacity(c){return .020*(c.grassHabitat||0)*(.64+.36*turfPatch(c));}
export function turfEstablishment(c){
 const water=C(((c.moisture??.45)-.17)/.34),oxygen=C(c.rootOxygen??1),warm=C(((c.soilTemp??13)-2)/14)*C((38-(c.soilTemp??13))/12),light=C((c.sun??.8)*1.5);
 return water*oxygen*warm*light*(1-.85*C(c.compaction||0))*(1-.90*C(c.water||0))*(1-.95*C(c.snow||0));
}
export function turfCarbon(c){return (c.grassShoot||0)+(c.grassRoot||0);}
export function initTurf(c,hydro){
 const patch=turfPatch(c),initialWater=C((c.moisture-.25)/.30);
 const cover=.035+1.28*patch*patch;
 const amount=Math.min(turfCapacity(c),.009*c.grassHabitat*cover*(.75+.50*initialWater),c.soilCarbon||0,c.nMass*TURF_CN);
 const n=hydro.takeN(c.p,amount/TURF_CN),mass=n*TURF_CN;c.soilCarbon-=mass;
 c.grassShoot=mass*.62;c.grassRoot=mass*.38;c.grassN=n;
}
export function checkTurf(c){return [c.grassShoot,c.grassRoot,c.grassN].every(x=>Number.isFinite(x)&&x>=0)&&turfCarbon(c)<=.040&&c.grassN<=.004;}
export function advanceTurf(c,dt,daylight,hydro,carbon){
 if(!c.grassHabitat)return;
 const total=turfCarbon(c),warm=C((c.soilTemp+2)/14)*C((38-c.soilTemp)/12),water=(c.plantAvailableWater??C((c.moisture-.13)/.30))*C((.98-c.moisture)/.27+.20),oxygen=C(c.rootOxygen),trample=C(c.compaction),flood=C(c.water),snow=C(c.snow);
 const stress=C((1-water)*.55+(1-oxygen)*.45+flood*.65+trample*.80);
 const light=C(c.sun)*C(daylight*2)*(1-.92*snow),capacity=turfCapacity(c);
 // Stored root carbohydrates support spring foliage without creating carbon.
 // Preserve structural roots: maximum allocation is the live-root surplus.
 const reserve=Math.min(Math.max(0,c.grassRoot-.40*total),Math.max(0,capacity*.58-c.grassShoot));
 const sprout=Math.min(reserve,dt*.006*reserve*light*warm*water*oxygen*(1-trample)*(1-flood));
 c.grassRoot-=sprout;c.grassShoot+=sprout;
 const demand=Math.min(Math.max(0,capacity-total),dt*.022*c.grassShoot*light*warm*water*oxygen*(1-.85*flood)*(1-.75*trample)*(1-.25*C((c.mossC||0)/.006)),(hydro.availableN?.(c.p)??c.nMass)*TURF_CN);
 const fixed=carbon.fix(waterLimitedCarbon(demand,q=>hydro.transpire(c.p,q),waterUseEfficiency(c.airTemp??c.soilTemp,c.airHumidity))),n=hydro.takeN(c.p,fixed/TURF_CN);c.grassN+=n;
 const rootShare=.30+.26*(1-water)+.12*trample;
 c.grassShoot+=fixed*(1-rootShare);c.grassRoot+=fixed*rootShare;
 // Shoots senesce faster in cold/drought/traffic. Surviving roots support
 // regrowth; litter carbon and nitrogen return to soil, respiration to air.
 const shootLoss=Math.min(c.grassShoot,dt*c.grassShoot*(.00030+.0056*stress+.0030*(1-warm)+.0018*snow));
 const rootLoss=Math.min(c.grassRoot,dt*c.grassRoot*(.00012+.00090*stress));
 const pre=turfCarbon(c),loss=shootLoss+rootLoss,returned=pre>0?c.grassN*loss/pre:0;
 c.grassShoot-=shootLoss;c.grassRoot-=rootLoss;c.grassN-=returned;
 hydro.depositN(c.p,returned);carbon.deposit(c,loss*.86);carbon.respire(loss*.14);

}
export function turfAppearance(c){
 const shoot=Math.max(0,c?.grassShoot??0),mass=C(shoot/.0085,0,1.45),snow=C(c?.snow||0),cold=C((10-(c?.soilTemp??13))/14),arid=C((.36-(c?.moisture??.45))/.30);
 // Cover rises smoothly with live mass. Zero biomass cannot leave phantom leaves.
 return {density:C(1-Math.exp(-TURF_COVER_COEFFICIENT*mass),0,1),height:mass>0?C(.20+1.15*Math.sqrt(mass),.20,1.55)*(1-.94*snow):0,dry:C(arid*.65+cold*.50+(1-C(mass))*.32),snow};
}
export function crownAppearance(b,season,vital,stress,needle){
 const wood=C((b?.stem??.34125)/.34125,.18,2.3),leaf=C((b?.leaf??.585)/.585,0,1.6),width=C(Math.sqrt(wood),.70,1.25),height=C(Math.cbrt(wood),.72,1.22);
 // The simulated foliage mass already includes dormancy and shedding.
 const phenology=1;
 const fill=C(leaf*phenology*(.50+.50*vital)*(1-.25*stress),0,1),leafSize=C(.68+.32*Math.sqrt(leaf),.68,1.08);
 return {width,height,fill,leafSize};
}
