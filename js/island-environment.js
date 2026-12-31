// Physically motivated environmental laws in SI; reference-volume and active
// time conversion is explicit. Coefficients are effective, not field-calibrated.
import {WORLD,CALENDAR_RATE,VELOCITY_TO_MS,toMeters,SOIL_PROFILE} from "./island-core.js?v=layout-35";
import {compensatedAdd,emptyCorrection,restoreCorrection,stableSum} from "./island-numerics.js?v=precision-7";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),R=Math.PI/180;
export const ENV=Object.freeze({latitudeDeg:42,longitudeDeg:0,solarConstant:1361,stefanBoltzmann:5.670374419e-8,airHeatCapacity:5e6,waterDensity:1000,hydraulicSecondsPerActiveSecond:CALENDAR_RATE,referenceThermalFlux:WORLD.fieldArea*WORLD.lengthMeters**2*CALENDAR_RATE/WORLD.thermalJ});
// NOAA fractional-year series; local mean solar clock at a fictitious meridian.
// x east, y up, z south. Geometric direction and apparent day length separated.
export function solarPosition(cal,phase=cal.phase,latitude=ENV.latitudeDeg){
 const start=Date.UTC(cal.year,0,1),days=(Date.UTC(cal.year+1,0,1)-start)/86400000,n=(Date.UTC(cal.year,cal.month-1,cal.day)-start)/86400000;
 const g=2*Math.PI/days*(n+phase-.5),decl=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
 const equation=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
 const lat=latitude*R,h=(phase-.5+equation/1440)*2*Math.PI,sinE=Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.cos(h);
 const east=-Math.cos(decl)*Math.sin(h),north=Math.cos(lat)*Math.sin(decl)-Math.sin(lat)*Math.cos(decl)*Math.cos(h);
 const az=(Math.atan2(east,north)/R+360)%360,lim=-(Math.sin(.833*R)+Math.sin(lat)*Math.sin(decl))/(Math.cos(lat)*Math.cos(decl)),hs=Math.acos(C(lim,-1,1));
 return {declinationDeg:decl/R,equationMinutes:equation,altitudeDeg:Math.asin(C(sinE,-1,1))/R,azimuthDeg:az,vector:[east,sinE,-north],cosZenith:Math.max(0,sinE),dayLength:hs/Math.PI,sunrisePhase:.5-equation/1440-hs/(2*Math.PI),sunsetPhase:.5-equation/1440+hs/(2*Math.PI),distanceFactor:1+.033*Math.cos(2*Math.PI*n/days)};
}
export function saturationVaporPa(t){return 610.94*Math.exp(17.625*C(t,-60,65)/(243.04+C(t,-60,65)));}
export function saturationDensity(t){return saturationVaporPa(t)/(461.5*(C(t,-60,65)+273.15));}
export function vaporCapacityRatio(t){return C(saturationDensity(t)/saturationDensity(13),.32,2.45);}
export function vaporDeficitPa(t,rh){return saturationVaporPa(t)*(1-C(rh));}
// Bulk aerodynamic dew/frost flux, not precipitation from a supersaturated
// upper atmospheric reservoir. Near-surface RH is bounded by saturation;
// excess inventory remains available to the existing cloud condensation model.
export function surfaceDeposition({airTemp,surfaceTemp,humidity,wind,capacity=Infinity},area,dt){
 const frozen=surfaceTemp<0,a=frozen?22.46:17.625,b=frozen?272.62:243.04;
 const ea=saturationVaporPa(airTemp)*C(humidity),ts=C(surfaceTemp,-60,85),es=610.94*Math.exp(a*ts/(b+ts));
 if(ea<=es||ea<=0||dt<=0)return {volume:0,frozen};
 const densityDifference=(ea-es)/(461.5*(C(airTemp,-60,65)+273.15));
 const airDensity=1.2,cpAir=1005,h=12+7*C(wind,0,18),velocity=h/(airDensity*cpAir);
 const proposed=densityDifference*velocity*area*WORLD.lengthMeters**2*CALENDAR_RATE*dt/(1000*WORLD.volumeM3);
 const g=Math.log(ea/610.94),equilibrium=b*g/(a-g),latent=2.45e9+(frozen?334e6:0);
 const equilibriumLimit=Math.max(0,equilibrium-surfaceTemp)*capacity/latent;
 return {volume:Math.min(proposed,equilibriumLimit),frozen};
}
export function radiationBudget(solar,{cloud=0,shade=0,albedo=.20,airTemp=13,surfaceTemp=13,humidity=.55,normal=[0,1,0]}={}){
 const cos=solar.cosZenith||0,toa=ENV.solarConstant*(solar.distanceFactor||1)*cos;
 const clear=cos>0?Math.exp(-.16/Math.max(.065,cos)):0,covered=C(cloud),transmission=Math.exp(-2.2*covered*covered);
 const incident=Math.max(0,solar.vector[0]*normal[0]+solar.vector[1]*normal[1]+solar.vector[2]*normal[2]);
 const directUnshaded=Math.max(0,ENV.solarConstant*(solar.distanceFactor||1)*clear*transmission*incident),direct=directUnshaded*(1-C(shade));
 const diffuseUnshaded=toa*(.10+.27*covered),diffuse=diffuseUnshaded*(1-.25*C(shade)),short=Math.max(0,(direct+diffuse)*(1-C(albedo,0,.95)));
 const Tk=C(airTemp,-60,70)+273.15,Ts=C(surfaceTemp,-60,85)+273.15,actualHpa=saturationVaporPa(airTemp)*C(humidity)/100;
 const emissivity=C(1.24*Math.pow(Math.max(.02,actualHpa)/Tk,1/7),.45,.98),sky=emissivity+(1-emissivity)*covered*covered;
 const down=sky*ENV.stefanBoltzmann*Tk**4,up=.96*ENV.stefanBoltzmann*Ts**4,long=down-up;
 return {direct,diffuse,directUnshaded,diffuseUnshaded,shortwave:short,longwave:long,net:short+long,albedo:C(albedo,0,.95),skyEmissivity:sky,toa};
}
export function terrainNormal(c){let dx=0,dz=0,nx=0,nz=0;for(const b of c.neighbors||[]){const x=b.p[0]-c.p[0],z=b.p[1]-c.p[1];if(Math.abs(x)>1e-8){dx+=(b.height-c.height)/x;nx++;}if(Math.abs(z)>1e-8){dz+=(b.height-c.height)/z;nz++;}}dx/=Math.max(1,nx);dz/=Math.max(1,nz);const m=Math.hypot(dx,1,dz);return [-dx/m,1/m,-dz/m];}
// Net available energy and aerodynamic vapor-pressure deficit constrain demand.
// A separate effective transfer coefficient for accelerated turbulent exchange.
export function sensibleFlux(air,surface,wind){return (12+7*C(wind,0,18))*(air-surface);}
export function evaporationLimit({airTemp,surfaceTemp,humidity,wind,netRadiation,wetness=1,aeroFraction=1},area,dt){
 const deficit=Math.max(0,saturationVaporPa(surfaceTemp)-saturationVaporPa(airTemp)*C(humidity));
 const radiation=Math.max(0,netRadiation),advective=(.025+.010*C(wind,0,15))*deficit;
 const available=Math.max(0,radiation+C(aeroFraction)*(advective+.10*Math.max(0,sensibleFlux(airTemp,surfaceTemp,wind))))*C(wetness);
 return {volume:available*area*WORLD.lengthMeters**2*CALENDAR_RATE*dt/WORLD.thermalJ/2.45e9,energyWm2:available,deficitPa:deficit};
}
// Column canopy radiation: one incident shortwave split into absorbed
// foliage, absorbed ground and reflection. Approximate leaves at air
// temperature and pair internal ground-canopy longwave exchange.
export const CANOPY_ALBEDO=.15;
export function canopyRadiationBudget({incident,intercepted,cover,albedo,skyEmissivity,airTemp,surfaceTemp,groundSkyLongwave}){const incoming=Math.max(0,incident),capture=C(intercepted,0,incoming),f=C(cover),groundSW=(incoming-capture)*(1-C(albedo,0,.95)),canopySW=capture*(1-CANOPY_ALBEDO),reflected=incoming-groundSW-canopySW,ta=C(airTemp,-60,70)+273.15,ts=C(surfaceTemp,-60,85)+273.15,sigma=ENV.stefanBoltzmann,internal=f*.96*sigma*(ta**4-ts**4),canopySky=f*(C(skyEmissivity,0,1)-.96)*sigma*ta**4,groundLW=(1-f)*groundSkyLongwave+internal,canopyLW=canopySky-internal;return {groundSW,canopySW,reflected,groundLW,canopyLW,internal,skyLW:(1-f)*groundSkyLongwave+canopySky};}
// Neutral bulk water/air transfer (USGS SIR 2009-5184, CE=0.0015).
// Positive vapor flux is from water to air; positive sensible heat warms the
// water. Radiation is a separate boundary flux, never an added vapor demand.
export const POND_TRANSFER=Object.freeze({coefficient:.0015,pressurePa:101325,cpAir:1005});
export function pondTurbulentFlux({airTemp,surfaceTemp,humidity,wind,pressurePa=POND_TRANSFER.pressurePa,frozen=false}){
 const pa=C(pressurePa,80000,110000),ea=saturationVaporPa(airTemp)*C(humidity),ts=C(surfaceTemp,-60,65),a=frozen?22.46:17.625,b=frozen?272.62:243.04,es=610.94*Math.exp(a*ts/(b+ts));
 const specific=e=>.622*e/(pa-.378*e),rho=(pa-.378*ea)/(287.05*(C(airTemp,-60,65)+273.15)),transfer=POND_TRANSFER.coefficient*Math.max(0,wind)*rho;
 const g=Math.log(Math.max(ea,1e-9)/610.94),equilibriumTemp=b*g/(a-g);
 return {vaporKgM2S:transfer*(specific(es)-specific(ea)),sensibleWm2:transfer*POND_TRANSFER.cpAir*(airTemp-surfaceTemp),equilibriumTemp};
}
export function pondVaporExchange(flux,area,dt,{capacity=Infinity,surfaceTemp,latent=2.45e9}={}){
 const q=flux.vaporKgM2S*area*WORLD.lengthMeters**2*CALENDAR_RATE*dt/(1000*WORLD.volumeM3);
 // The heat capacity limits the finite-step approach to saturation. No
 // artificial evaporation from a saturated surface or heat below dew point.
 if(q===0||area<=0||dt<=0)return 0;
 const bound=Number.isFinite(capacity)?Math.abs(surfaceTemp-flux.equilibriumTemp)*Math.max(0,capacity)/latent:Infinity;
 return Math.sign(q)*Math.min(Math.abs(q),bound);
}
export function soilRoughness(c){const roots=C((c.grassRoot||0)/.008),moss=C((c.mossC||0)/.004),ice=C(c.ice||0);return (.045+.12*roots+.065*moss+.045*C(c.snow||0))*(1-.75*ice);}
export function manningFlow({depthM,slope,widthM,roughness}){if(depthM<=0||slope<=0||widthM<=0||roughness<=0)return {velocity:0,discharge:0,shearPa:0};const v=depthM**(2/3)*Math.sqrt(slope)/roughness;return {velocity:v,discharge:widthM*depthM*v,shearPa:ENV.waterDensity*WORLD.gravityMS2*depthM*slope};}
export function criticalShear(c){const roots=C((c.grassRoot||0)/.008),moss=C((c.mossC||0)/.004);return 1.6+12*roots+7*moss+5*C(c.compaction||0)+9*C(c.ice||0);}
export function infiltrationCapacity(c,area,dt,frontM,mulch=false){
 const dry=1-C(c.soilSaturation??c.moisture??0),roots=C((c.grassRoot||0)/.008),moss=C((c.mossC||0)/.004);
 const k=2.9e-6*(c.hydraulicScale??1)*(1-.65*C(c.compaction||0))*(1-.90*C(c.ice||0))*((c.soilV||0)>0?Math.max(0,1-(c.soilIceV||0)/c.soilV)**3:1)*(1+.35*roots+.24*moss+(mulch?.18:0));
 const rate=k*C(1+.11*dry*SOIL_PROFILE.rootPorosity/Math.max(.018,frontM),1,5.5);
 return {volume:rate*area*WORLD.lengthMeters**2*CALENDAR_RATE*dt/WORLD.volumeM3,rateMmHr:rate*3.6e6};
}
export function darcyVolume({conductivity,faceM2,gradient,dt}){return Math.max(0,conductivity*faceM2*gradient*dt*CALENDAR_RATE/WORLD.volumeM3);}
// A sensible-heat control volume for effective air, with explicit boundary
// forcing, cloud phase transfer and equal/opposite land-sensible coupling.
const AKEY=["regional","cloudPhase","landSensible","pondSensible","ventilation","refugeSensible"];
export function createAirHeat(cells){
 let initial=0,baseline=0,pondBaseline=0,refugeBaseline=0,ledger={},correction=emptyCorrection(AKEY);
 const add=(k,q)=>compensatedAdd(ledger,correction,k,q);
 const energy=()=>cells.reduce((s,c)=>s+ENV.airHeatCapacity*c.airTemp,0);
 function reset(landAir=0,pondAir=0,refugeAir=0){initial=energy();baseline=landAir;pondBaseline=pondAir;refugeBaseline=refugeAir;ledger=Object.fromEntries(AKEY.map(k=>[k,0]));correction=emptyCorrection(AKEY);}
 reset();
 function boundary(before){add("regional",energy()-before);}
 function step(){
  for(const c of cells){const a=c.airPhaseHeat||0,l=c.airSensiblePending||0,p=c.pondSensiblePending||0;add("cloudPhase",a);add("landSensible",l);add("pondSensible",p);c.airPhaseHeat=c.airSensiblePending=c.pondSensiblePending=0;
   const proposed=c.airTemp+(a+l+p)/ENV.airHeatCapacity,next=C(proposed,-42,55);add("ventilation",(next-proposed)*ENV.airHeatCapacity);c.airTemp=next;}
 }
 function refugeExchange(c,q){add("refugeSensible",q);const proposed=c.airTemp+q/ENV.airHeatCapacity,next=C(proposed,-42,55);add("ventilation",(next-proposed)*ENV.airHeatCapacity);c.airTemp=next;}
 function stats(landAir=0,pondAir=0,refugeAir=0){const e=energy(),net=stableSum(AKEY.map(k=>ledger[k]));return {energy:e,initial,net,exchange:{...ledger},error:e-initial-net,landPairError:ledger.landSensible+landAir-baseline,pondPairError:ledger.pondSensible+pondAir-pondBaseline,refugePairError:ledger.refugeSensible+refugeAir-refugeBaseline};}
 function save(){return {initial,baseline,pondBaseline,refugeBaseline,exchange:{...ledger},compensation:{...correction}};}
 function restore(raw,version,landAir,pondAir,refugeAir=0){if(version<17){reset(landAir,pondAir,refugeAir);return;}if(!raw||![raw.initial,raw.baseline,raw.pondBaseline,...AKEY.map(k=>k==="refugeSensible"?(raw.exchange?.[k]??0):raw.exchange?.[k]),raw.refugeBaseline??0].every(Number.isFinite))throw Error("Invalid atmospheric energy ledger");({initial,baseline,pondBaseline}=raw);refugeBaseline=raw.refugeBaseline??0;ledger=Object.fromEntries(AKEY.map(k=>[k,raw.exchange?.[k]??0]));correction=restoreCorrection(raw.compensation?{refugeSensible:0,...raw.compensation}:undefined,AKEY);}
 return {energy,boundary,step,refugeExchange,stats,save,restore};
}
