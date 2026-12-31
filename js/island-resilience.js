import {WORLD,CALENDAR_RATE,SOIL_PROFILE,rootWaterVolume,aquiferWaterVolume} from "./island-core.js?v=layout-34";
import {rootHydraulicState} from "./island-water-cycle.js?v=layout-34";
import {saturationDensity} from "./island-environment.js?v=layout-34";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
// Reduced two-stage evaporation: atmospheric demand is already energy limited.
// In dry soil use Darcy liquid supply plus vapor diffusion through a derived dry
// skin, not an arbitrary fractional subtraction from the entire 0.6 m root zone.
export function soilEvaporationSupply(c,area,dt,{mulch=false}={}){
 const soilCap=rootWaterVolume(area),liquid=Math.max(0,c.soilV-(c.soilIceV||0)),theta=SOIL_PROFILE.rootPorosity*liquid/soilCap,deficit=C((SOIL_PROFILE.fieldCapacity-theta)/(SOIL_PROFILE.fieldCapacity-SOIL_PROFILE.residualWater)),dryDepth=.012+.14*deficit,hyd=rootHydraulicState(theta);
 const airPorosity=Math.max(0,SOIL_PROFILE.rootPorosity-theta),diffusivity=2.4e-5*airPorosity**(10/3)/SOIL_PROFILE.rootPorosity**2,deltaVapor=Math.max(0,saturationDensity(c.surfaceTemp)-saturationDensity(c.airTemp)*C(c.airHumidity??.6));
 const liquidRate=hyd.conductivityMS*(c.hydraulicScale??1)*(1+Math.min(15,Math.abs(hyd.pressureHeadM)/Math.max(.08,dryDepth)))*(1-C(c.compaction||0)*.65)*(liquid/Math.max(liquid+(c.soilIceV||0),1e-12))**3;
 const vaporRate=diffusivity*deltaVapor/Math.max(.012,dryDepth)/1000,kgM2=((c.freshLeafC||0)+(c.agedLeafC||0))*WORLD.massKg/(area*WORLD.lengthMeters**2),litterCover=1-Math.exp(-kgM2/.22);
 const cover=1-Math.exp(-((c.grassShoot||0)*WORLD.massKg/(area*WORLD.lengthMeters**2))/.10),residue=Math.min(.88,Math.max(mulch?.52:0,litterCover*.75,cover*.55));
 // Residue matters most when the surface is wet; dry-soil diffusion already
 // limits flux. No water is created by the resistance or distributed as mulch.
 const rate=(liquidRate+vaporRate)*(1-residue*(1-.72*deficit));
 return Math.min(Math.max(0,liquid-rootWaterVolume(area,SOIL_PROFILE.residualWater)),Math.max(0,rate)*area*WORLD.lengthMeters**2*dt*CALENDAR_RATE/WORLD.volumeM3);
}
export function rootingDepth(spec,root,reference,adult=false){const maximum=spec?.depthM??(adult?2.3:.65),reach=C(Math.sqrt(Math.max(0,root)/Math.max(reference,1e-12)));return Math.min(maximum,.22+(maximum-.22)*reach);}
export function rootWaterAccess(c,depthM,area=WORLD.fieldArea){
 const shallow=C(c.plantAvailableWater??0),cap=aquiferWaterVolume(area),unsat=Math.max(0,cap-c.groundV),tableDepth=Math.max(SOIL_PROFILE.rootDepthM,(c.height-c.waterTable)*WORLD.lengthMeters),reach=C((depthM-SOIL_PROFILE.rootDepthM)/Math.max(.06,tableDepth-SOIL_PROFILE.rootDepthM));
 const vLiquid=Math.max(0,c.vadoseV-(c.vadoseIceV||0)),vSe=C(vLiquid/Math.max(unsat,1e-12)),wiltingSe=(SOIL_PROFILE.wiltingPoint-SOIL_PROFILE.residualWater)/(SOIL_PROFILE.rootPorosity-SOIL_PROFILE.residualWater),fieldSe=(SOIL_PROFILE.fieldCapacity-SOIL_PROFILE.residualWater)/(SOIL_PROFILE.rootPorosity-SOIL_PROFILE.residualWater);
 const deepAvailable=Math.max(0,vLiquid-unsat*wiltingSe)*reach,deepFit=C((vSe-wiltingSe)/(fieldSe-wiltingSe))*reach;
 const tableReach=C((depthM-tableDepth)/.25),groundAvailable=Math.max(0,c.groundV-(c.groundIceV||0))*tableReach,groundFit=C(groundAvailable/(cap*.08));
 return {shallow,deepAvailable,groundAvailable,fit:Math.max(shallow,deepFit*.75,groundFit*.85),depthM,tableDepth};
}
export const HOUSEHOLD=Object.freeze({cisternCapacity:.018,captureEfficiency:.78,irrigationRate:.00022,compostDeliveryC:.00012,compostCN:22});
export function initHousehold(){return {cistern:0,temperature:13,captured:0,irrigated:0,compostC:0,compostN:0,compostP:0,lastDay:-1,lastReturns:0,deliveries:0};}
export function validHousehold(b){return b&&Object.keys(initHousehold()).every(k=>Number.isFinite(b[k]))&&b.cistern>=0&&b.cistern<=HOUSEHOLD.cisternCapacity+1e-12&&Math.abs(b.cistern-b.captured+b.irrigated)<1e-9&&["captured","irrigated","compostC","compostN","compostP","lastReturns","deliveries"].every(k=>b[k]>=0)&&b.temperature>=-60&&b.temperature<=80;}
export function catchRoofWater(b,runoff,temp){const q=Math.min(Math.max(0,runoff)*HOUSEHOLD.captureEfficiency,Math.max(0,HOUSEHOLD.cisternCapacity-b.cistern));if(q>0){b.temperature=(b.temperature*b.cistern+C(temp,-60,80)*q)/(b.cistern+q);b.cistern+=q;b.captured+=q;}return q;}
export function irrigateHousehold(b,dt,{home,daylight,deficit,accept}){if(!home||daylight<.20||deficit<.25)return 0;const q=Math.min(b.cistern,Math.max(0,dt)*HOUSEHOLD.irrigationRate*deficit),n=C(accept(q,b.temperature),0,q);b.cistern-=n;b.irrigated+=n;return n;}
export function householdCompost(b,{day,returns,available,deposit}){const arrived=returns>b.lastReturns;b.lastReturns=returns;if(!arrived||!available||day<=b.lastDay)return false;const c=HOUSEHOLD.compostDeliveryC,n=c/HOUSEHOLD.compostCN,p=n*.13;deposit(c,n,p);b.compostC+=c;b.compostN+=n;b.compostP+=p;b.lastDay=day;b.deliveries++;return true;}
export function habitatSummary(cells,items,trees,lives,locations=[],kinds=[]){const types={wetland:0,grassland:0,woodland:0,dryland:0};let moistRefuges=0;for(const c of cells){if(c.pondCell||!c.grassHabitat)continue;const h=c.hydroperiod>.35||c.surfaceDepth>.004?"wetland":(c.understoryCover>.20||locations.some(([x,z,size],i)=>lives[i]?.phase==="alive"&&trees[i]?.leaf>.025&&Math.hypot(c.p[0]-x,c.p[1]-z)<size*1.10))?"woodland":c.plantAvailableWater<.15?"dryland":"grassland";types[h]++;if(c.plantAvailableWater>.45&&c.rootOxygen>.4)moistRefuges++;}const guilds={};for(const o of items)if(o.stage==="planted"||o.stage==="woody"){const k=o.stage==="woody"?o.woodKind:o.species,m=Object.values(o.biomass||{}).reduce((s,x)=>s+x,0);if(m>1e-8)guilds[k]=(guilds[k]||0)+m;}for(let i=0;i<trees.length;i++)if(lives[i]?.phase==="alive"){const k=kinds[i]??(i===0?"conifer":"broadleaf"),m=Object.values(trees[i]).reduce((s,x)=>s+x,0);guilds[k]=(guilds[k]||0)+m;}const masses=Object.values(guilds),sum=masses.reduce((a,b)=>a+b,0),effective=sum>0?1/masses.reduce((s,m)=>s+(m/sum)**2,0):0;return {types,moistRefuges,guilds,richness:masses.length,effective};}
