// Reduced-order shared resource and stress response; physical stocks remain in their owning ledgers.
import {WORLD} from "./island-core.js?v=layout-29";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function rootGasState(c){
 const sat=C(c.soilSaturation??c.moisture??0),air=1-sat,compaction=C(c.compaction||0),cover=C(c.water||0),ice=C(c.ice||0);
 // Air-filled porosity determines connected gas pathways, with a small aqueous
 // reservoir at full saturation. Oxygen concentration is a reference stock.
 const capacity=12*(air+.02*sat)*(1-.35*compaction),relativeDiffusion=C((air/.38)**(10/3),0,1)*(1-.8*cover)*(1-.9*ice)*(1-.6*compaction);
 return {capacity,relativeDiffusion,target:capacity*(1-.8*cover)*(1-.85*ice)};
}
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
