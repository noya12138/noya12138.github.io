// Reduced-order shared resource and stress response; physical stocks remain in their owning ledgers.
import {WORLD,SOIL_PROFILE,CALENDAR_RATE} from "./island-core.js?v=layout-35";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
// Millington-Quirk pore diffusivity and physical reference-volume oxygen stock.
// Gas and dissolved phases are represented by one equilibrium-equivalent pool.
export function rootGasState(c){
 const sat=C(c.soilSaturation??c.moisture??0),liquid=C(c.moisture??sat,0,sat),phi=SOIL_PROFILE.rootPorosity,airPor=phi*(1-sat),liqPor=phi*liquid,compaction=C(c.compaction||0),ice=C(c.ice||0),temp=C(c.soilTemp??18,0,45);
 const gasG=0.2095*101325*32/(8.314462618*(temp+273.15)),dissolvedG=14.6*Math.exp(-.024*temp),bulk=WORLD.fieldArea*WORLD.lengthMeters**2*SOIL_PROFILE.rootDepthM;
 const capacity=bulk*(airPor*gasG+liqPor*dissolvedG)/WORLD.massKg;
 const relativeDiffusion=airPor**(10/3)/phi**2*(1-.65*compaction);
 const liquidDiffusion=liqPor**(10/3)/phi**2,waterDepth=Math.max(0,(c.surfaceDepth??(c.water||0)*.05)*WORLD.lengthMeters),cover=C(waterDepth/.005),exposed=(1-cover)*(1-.98*ice);
 const area=WORLD.fieldArea*WORLD.lengthMeters**2,path=SOIL_PROFILE.rootDepthM/2;
 const gasFlux=2.0e-5*relativeDiffusion*area/path*gasG*exposed;
 const liquidFlux=2.0e-9*liquidDiffusion*area/(path+waterDepth)*dissolvedG*(1-.98*ice);
 const exchangeRate=capacity>0?(gasFlux+liquidFlux)*CALENDAR_RATE/WORLD.massKg/capacity:0;
 const accessibility=C((airPor+.02*liqPor)/.10);
 return {capacity,relativeDiffusion,target:capacity,exchangeRate,accessibility,airPor,liqPor};
}
export function rootOxygenFit(stock,gas){return gas.capacity>0?C(stock/gas.capacity)*gas.accessibility:0;}
export function rootVentilation(spec,oxygen,compaction,hydroperiod,flood){
 const a=C(oxygen)*(1-.35*C(compaction)),wet=spec.wetAdapted||spec.shape==="marsh";
 // Flood-adapted functional types can supply some root oxygen via shoots;
 // this changes physiological access only, not soil or atmospheric O2 stocks.
 const adapted=wet?.60*C(hydroperiod)*C(.25+flood):0;
 return C(a+(1-a)*adapted);
}
export function rootFloodStress(spec,{moisture,oxygen,flood,hydroperiod}){
 const saturation=C((moisture-.82)/.18),contact=C(Math.max(flood,saturation)),lack=C((.45-oxygen)/.45);
 return C(contact*(1-spec.flood)*(.30+.70*lack)+.50*C(hydroperiod)*(1-spec.flood)*lack);
}
export function faunaHabitat(c,k){
 const t=C((c.soilTemp+4)/18)*C((39-c.soilTemp)/11),m=C(c.moisture),o=C(c.rootOxygen),depth=Math.max(0,(c.surfaceDepth||0)*WORLD.lengthMeters);
 return k==="shoreC"?t*C((m-.42)/.45)*C((.14-depth)/.11)*C((o+.16)/.65):t*C((m-.08)/.33)*C((1.05-m)/.40)*o*C(1-depth/.04);
}
export function faunaResourceFit(c,k){
 const resource=k==="arthropodC"?(c.grassShoot||0)+(c.detritivoreC||0):(c.agedLeafC||0)+(c.fungalC||0);
 return C(resource/(resource+.5*(c[k]||0)+.000025));
}
