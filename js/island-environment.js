import {utcDate} from "./island-date.js?v=0.1.11.1";
// Physically motivated environmental laws in SI; reference-volume and active
// time conversion is explicit. Coefficients are effective, not field-calibrated.
import {WORLD,CALENDAR_RATE,VELOCITY_TO_MS,toMeters,SOIL_PROFILE} from "./island-core.js?v=0.1.11.1";
import {compensatedAdd,emptyCorrection,restoreCorrection,stableSum} from "./island-numerics.js?v=0.1.11.1";
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),R=Math.PI/180;
export const ENV=Object.freeze({latitudeDeg:42,longitudeDeg:0,solarConstant:1361,stefanBoltzmann:5.670374419e-8,airHeatCapacity:5e6,waterDensity:1000,hydraulicSecondsPerActiveSecond:CALENDAR_RATE,referenceThermalFlux:WORLD.fieldArea*WORLD.lengthMeters**2*CALENDAR_RATE/WORLD.thermalJ});
// NOAA fractional-year series; civil time is local mean solar time at the
// island's fictitious 0-degree meridian. x east, y up, z south. The apparent
// sunrise includes the standard refraction/solar-disc correction (−0.833°);
// actual solar direction is geometric and never clamped above the horizon.
function solarTerms(g){
 return {decl:.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g),
  equation:229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g)),
  distanceFactor:1.000110+.034221*Math.cos(g)+.001280*Math.sin(g)+.000719*Math.cos(2*g)+.000077*Math.sin(2*g)};
}
export function solarPosition(cal,phase=cal.phase,latitude=ENV.latitudeDeg){
 const start=utcDate(cal.year,0,1),days=(utcDate(cal.year+1,0,1)-start)/86400000,n=(utcDate(cal.year,cal.month-1,cal.day)-start)/86400000;
 const g=2*Math.PI/days*(n+phase-.5),{decl,equation,distanceFactor}=solarTerms(g),noon=solarTerms(2*Math.PI*n/days);
 const lat=latitude*R,h=(phase-.5+equation/1440)*2*Math.PI,sinE=Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.cos(h);
 const east=-Math.cos(decl)*Math.sin(h),north=Math.cos(lat)*Math.sin(decl)-Math.sin(lat)*Math.cos(decl)*Math.cos(h),az=(Math.atan2(east,north)/R+360)%360;
 // Daily apparent/geometric day lengths use one noon declination; the sun
 // itself still moves continuously with the fractional civil day.
 const half=alt=>Math.acos(C((Math.sin(alt*R)-Math.sin(lat)*Math.sin(noon.decl))/(Math.cos(lat)*Math.cos(noon.decl)),-1,1)),hs=half(-.833),geo=half(0),mid=.5-noon.equation/1440;
 return {declinationDeg:decl/R,equationMinutes:equation,altitudeDeg:Math.asin(C(sinE,-1,1))/R,azimuthDeg:az,vector:[east,sinE,-north],cosZenith:Math.max(0,sinE),dayLength:hs/Math.PI,sunrisePhase:mid-hs/(2*Math.PI),sunsetPhase:mid+hs/(2*Math.PI),geometricDayLength:geo/Math.PI,geometricSunrisePhase:mid-geo/(2*Math.PI),geometricSunsetPhase:mid+geo/(2*Math.PI),solarNoonPhase:mid,distanceFactor};
}
// Kasten-Young optical airmass for the above-horizon geometric sun. A common
// DNI/DHI model feeds the physical radiation ledger and the scene lights;
// a directional light receives DNI, not a second horizontal projection.
export const SOLAR_CLOUD_OPTICAL_DEPTH=2.2;
export function solarIrradiance(solar,{cloud=0}={}){
 const mu=C(solar?.vector?.[1]??solar?.cosZenith??0,0,1),altitude=Math.asin(mu)/R,covered=C(cloud),transmission=Math.exp(-SOLAR_CLOUD_OPTICAL_DEPTH*covered*covered),
  normalTOA=ENV.solarConstant*(solar?.distanceFactor??1),toa=normalTOA*mu,
  airmass=mu>0?1/(mu+.50572*(altitude+6.07995)**-1.6364):Infinity,
  directNormal=mu>0?normalTOA*Math.exp(-.16*airmass)*transmission:0,diffuseHorizontal=toa*(.10+.27*covered);
 return {directNormal,diffuseHorizontal,horizontal:directNormal*mu+diffuseHorizontal,cosZenith:mu,airmass,cloudTransmission:transmission,toa};
}
// A reference vertical object of height H on level ground casts exactly the
// opposite horizontal solar ray. No finite geometric solar shadow at night.
export function solarShadowOffset(solar,height=1){
 const [x,y,z]=solar?.vector??[0,0,0];return y>0?[-height*x/y,-height*z/y]:null;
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
 const beam=solarIrradiance(solar,{cloud}),covered=C(cloud),toa=beam.toa;
 const incident=Math.max(0,solar.vector[0]*normal[0]+solar.vector[1]*normal[1]+solar.vector[2]*normal[2]);
 const direct=beam.directNormal*incident*(1-C(shade));
 // Isotropic diffuse sky view factor (horizontal = 1, vertical = 1/2).
 const diffuse=beam.diffuseHorizontal*(1+C(normal[1],-1,1))*.5*(1-.25*C(shade)),short=Math.max(0,(direct+diffuse)*(1-C(albedo,0,.95)));
 const Tk=C(airTemp,-60,70)+273.15,Ts=C(surfaceTemp,-60,85)+273.15,actualHpa=saturationVaporPa(airTemp)*C(humidity)/100;
 const emissivity=C(1.24*Math.pow(Math.max(.02,actualHpa)/Tk,1/7),.45,.98),sky=emissivity+(1-emissivity)*covered*covered;
 const down=sky*ENV.stefanBoltzmann*Tk**4,up=.96*ENV.stefanBoltzmann*Ts**4,long=down-up;
 return {direct,diffuse,shortwave:short,longwave:long,net:short+long,albedo:C(albedo,0,.95),skyEmissivity:sky,toa};
}
export function terrainNormal(c){let dx=0,dz=0,nx=0,nz=0;for(const b of c.neighbors||[]){const x=b.p[0]-c.p[0],z=b.p[1]-c.p[1];if(Math.abs(x)>1e-8){dx+=(b.height-c.height)/x;nx++;}if(Math.abs(z)>1e-8){dz+=(b.height-c.height)/z;nz++;}}dx/=Math.max(1,nx);dz/=Math.max(1,nz);const m=Math.hypot(dx,1,dz);return [-dx/m,1/m,-dz/m];}
// Net available energy and aerodynamic vapor-pressure deficit constrain demand.
// A separate effective transfer coefficient for accelerated turbulent exchange.
export function sensibleFlux(air,surface,wind){return (12+7*C(wind,0,18))*(air-surface);}
export function evaporationLimit({airTemp,surfaceTemp,humidity,wind,netRadiation,wetness=1},area,dt){
 const deficit=Math.max(0,saturationVaporPa(surfaceTemp)-saturationVaporPa(airTemp)*C(humidity));
 const radiation=Math.max(0,netRadiation),advective=(.025+.010*C(wind,0,15))*deficit;
 const available=Math.max(0,radiation+advective+.10*Math.max(0,sensibleFlux(airTemp,surfaceTemp,wind)))*C(wetness);
 return {volume:available*area*WORLD.lengthMeters**2*CALENDAR_RATE*dt/WORLD.thermalJ/2.45e9,energyWm2:available,deficitPa:deficit};
}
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
 const k=2.9e-6*(1-.65*C(c.compaction||0))*(1-.90*C(c.ice||0))*((c.soilV||0)>0?Math.max(0,1-(c.soilIceV||0)/c.soilV)**3:1)*(1+.35*roots+.24*moss+(mulch?.18:0));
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
