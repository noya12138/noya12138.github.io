// World contracts: reference quantities, scale, clocks, open boundaries.
// The island is a cutaway of a supported terrestrial region. It is not a
// dynamically levitating object. Rendered atmosphere is vertically compressed.
// Existing inventories use reference L^3 and mass units, not calibrated SI
// stocks of real individual organisms. A uniform similarity transform is
// provided; chronic biological/weather coefficients remain effective rates.
const METERS_PER_UNIT=5,FIELD_SPACING=.60;
export const WORLD=Object.freeze({
 lengthMeters:METERS_PER_UNIT,volumeM3:METERS_PER_UNIT**3,massKg:METERS_PER_UNIT**3,thermalJ:METERS_PER_UNIT**3,
 gravityMS2:9.81,liquidDensityKgM3:1000,
 calendarSecondsPerDay:86400,activeSecondsPerDay:30,
 mechanicalSecondsPerActiveSecond:Math.sqrt(METERS_PER_UNIT),
 fieldSpacing:FIELD_SPACING,fieldArea:FIELD_SPACING**2,fieldOrigin:Object.freeze([-8.1,-5.1]),
 fieldColumns:28,fieldRows:18,
 verticalDatum:"local-ground",boundaryType:"open terrestrial cutaway",
 exportDepth:-2.1,exportLimit:30
});
// Representative loam and unconfined aquifer, explicitly separate vertical layers.
// Water stocks are liquid-equivalent; frost heave/ice volume expansion is not resolved.
export const SOIL_PROFILE=Object.freeze({rootDepthM:.60,rootPorosity:.45,fieldCapacity:.28,wiltingPoint:.12,residualWater:.05,aquiferDepthM:1.60,specificYield:.24,groundConductivityMS:5e-5});
export const rootWaterVolume=(area=WORLD.fieldArea,theta=SOIL_PROFILE.rootPorosity)=>area*theta*SOIL_PROFILE.rootDepthM/WORLD.lengthMeters;
export const aquiferWaterVolume=(area=WORLD.fieldArea)=>area*SOIL_PROFILE.specificYield*SOIL_PROFILE.aquiferDepthM/WORLD.lengthMeters;
export const CADENCE=Object.freeze({masterHz:30,mechanicalHz:60,fieldHz:5,transportHz:10,auditHz:1,meshHz:1,maxFrameSeconds:.25,maxMasterSteps:8});
export const MASTER_DT=1/CADENCE.masterHz,FIELD_DT=1/CADENCE.fieldHz,MECHANICAL_DT=1/CADENCE.mechanicalHz,TRANSPORT_DT=1/CADENCE.transportHz;
export const MECHANICAL_SUBSTEPS=CADENCE.mechanicalHz/CADENCE.masterHz;
export const FIELD_STRIDE=CADENCE.masterHz/CADENCE.fieldHz;
export const CALENDAR_RATE=WORLD.calendarSecondsPerDay/WORLD.activeSecondsPerDay;
// Calendar ticks use integer units. The former 2880x rate defines the
// internal reference duration, not a selectable speed. Keep its historical
// step count for old checkpoints while supporting independent clocks.
export const TIME_RATES=Object.freeze({normal:1,eightfold:8,sixtyfold:60,halfHourFast:1800,accelerated:3600});
export const MAX_TIME_RATE=Math.max(...Object.values(TIME_RATES));
const HISTORY_RATES=[...new Set([...Object.values(TIME_RATES),CALENDAR_RATE])].sort((a,b)=>a-b);
export function boundedIntervals(duration,maximum,fn){const n=Math.max(1,Math.ceil(duration/maximum-1e-10));for(let i=0;i<n;i++)fn(duration/n,1/n);return n;}
export const calendarTickSeconds=ticks=>(ticks/CALENDAR_RATE)*MASTER_DT;
export function createCivilClock(saved=null){
 let mode=saved?.mode??"accelerated",ticks=saved?.ticks??0,fieldTicks=saved?.fieldTicks??0;
 const stepsByRate=Object.fromEntries(HISTORY_RATES.map(r=>[r,saved?.stepsByRate?.[r]??0]));
 if(!Object.hasOwn(TIME_RATES,mode)||![ticks,fieldTicks,...Object.values(stepsByRate)].every(n=>Number.isSafeInteger(n)&&n>=0)||fieldTicks>ticks||HISTORY_RATES.reduce((sum,r)=>sum+stepsByRate[r]*r,0)!==ticks)throw Error("Invalid civil clock");
 return {setMode(m){if(!Object.hasOwn(TIME_RATES,m))throw Error("Invalid time rate");mode=m;},step(){const rate=TIME_RATES[mode];ticks+=rate;fieldTicks+=rate;stepsByRate[rate]++;return calendarTickSeconds(rate);},consumeField(){const dt=calendarTickSeconds(fieldTicks);fieldTicks=0;return dt;},get seconds(){return calendarTickSeconds(ticks);},get ticks(){return ticks;},get rate(){return TIME_RATES[mode];},get mode(){return mode;},get normalSteps(){return stepsByRate[1];},get stepCount(){return Object.values(stepsByRate).reduce((a,b)=>a+b,0);},save(){return {mode,ticks,fieldTicks,stepsByRate:{...stepsByRate}};}};
}
export const MODEL_GRAVITY=WORLD.gravityMS2; // g * T^2 / L, T = sqrt(L)
export const LENGTH_TO_M=WORLD.lengthMeters,VELOCITY_TO_MS=LENGTH_TO_M/WORLD.mechanicalSecondsPerActiveSecond;
export const MECHANICAL_J=WORLD.massKg*VELOCITY_TO_MS**2;
export const toMeters=x=>x*LENGTH_TO_M,fromMeters=x=>x/LENGTH_TO_M;
export const fieldFractionX=x=>(x-WORLD.fieldOrigin[0])/WORLD.fieldSpacing,fieldFractionZ=z=>(z-WORLD.fieldOrigin[1])/WORLD.fieldSpacing;
export const toM3=x=>x*WORLD.volumeM3,toKg=x=>x*WORLD.massKg;
export const toPascal=hPa=>100*hPa,toKelvin=c=>c+273.15;
export const toMechanicalSeconds=t=>t*WORLD.mechanicalSecondsPerActiveSecond;
export const toCalendarSeconds=t=>t*CALENDAR_RATE;
export const toPhysicalVelocity=v=>v*VELOCITY_TO_MS;
export const toMechanicalJ=e=>e*MECHANICAL_J,toThermalJ=e=>e*WORLD.thermalJ;
export const outsideSolverDomain=(x,y,z)=>y<WORLD.exportDepth||Math.abs(x)>WORLD.exportLimit||Math.abs(z)>WORLD.exportLimit;
export function regionGeometry(outline,cellCount){
 let twice=0;const x=outline.map(p=>p[0]),z=outline.map(p=>p[1]);
 for(let i=0;i<outline.length;i++){const a=outline[i],b=outline[(i+1)%outline.length];twice+=a[0]*b[1]-a[1]*b[0];}
 return Object.freeze({widthM:toMeters(Math.max(...x)-Math.min(...x)),depthM:toMeters(Math.max(...z)-Math.min(...z)),polygonAreaM2:Math.abs(twice)*.5*LENGTH_TO_M**2,gridAreaM2:cellCount*WORLD.fieldArea*LENGTH_TO_M**2,cellSizeM:toMeters(WORLD.fieldSpacing),cellCount,boundary:WORLD.boundaryType});
}
export function timeDomains(tick){
 if(!Number.isSafeInteger(tick)||tick<0)throw Error("Invalid simulation tick");
 const active=tick*MASTER_DT;
 return {tick,activeSeconds:active,mechanicalSeconds:toMechanicalSeconds(active),calendarElapsedSeconds:toCalendarSeconds(active),calendarDays:active/WORLD.activeSecondsPerDay,calendarRate:CALENDAR_RATE};
}
// Ordered deterministic master scheduler, with independent integer divisors.
// APIs intentionally name the effective legacy rate clock: changing calendar
// speed alone is not a valid way to accelerate all physical/biological clocks.
export function createSimulationKernel({begin=()=>{},end=()=>{}}={}){
 let tick=0,remainder=0,offset=0;const stages=[],names=new Set();
 function register(name,stride,run,{phaseOffset=false,clock="effective",after=[]}={}){
  if(names.has(name)||!Number.isSafeInteger(stride)||stride<1||typeof run!=="function")throw Error("Invalid/duplicate simulation stage");
  if(!Array.isArray(after)||after.some(k=>!names.has(k)))throw Error("Coupling stage dependency is missing or out of order");names.add(name);stages.push({name,stride,run,phaseOffset,clock,after:after.slice()});
 }
 function advance(delta){
  if(!Number.isFinite(delta)||delta<0)return 0;
  remainder+=Math.min(delta,CADENCE.maxFrameSeconds);let n=0;
  while(remainder+1e-9>=MASTER_DT&&n<CADENCE.maxMasterSteps){
   remainder=Math.max(0,remainder-MASTER_DT);tick++;const clock=timeDomains(tick);begin(clock);
   for(const s of stages){if((tick+(s.phaseOffset?offset:0))%s.stride!==0)continue;const dt=s.stride*MASTER_DT;s.run({clock,dt,calendarDt:toCalendarSeconds(dt),mechanicalDt:toMechanicalSeconds(dt),domain:s.clock});}
   end(clock);n++;
  }
  return n;
 }
 function restore(t,r,fieldClock=0){if(!Number.isSafeInteger(t)||t<0||!Number.isFinite(r)||r<0||r>.26||!Number.isFinite(fieldClock)||fieldClock<0||fieldClock>=FIELD_DT+1e-9)throw Error("Invalid scheduler checkpoint");tick=t;remainder=r;const p=Math.round(fieldClock/MASTER_DT)%FIELD_STRIDE;offset=((p-t%FIELD_STRIDE)%FIELD_STRIDE+FIELD_STRIDE)%FIELD_STRIDE;}
 return Object.freeze({register,advance,restore,resetClock(){remainder=0;},state:()=>({tick,remainder,fieldClock:((tick+offset)%FIELD_STRIDE)*MASTER_DT}),description:()=>stages.map(({name,stride,clock,after})=>({name,intervalTicks:stride,clock,after:after.slice()}))});
}
// Cloud height is a separate display projection, not a physical altitude.
// Magnus dew-point approximation and a reduced-order lifted condensation
// level provide a geometric estimate; these are not calibrated observations.
export function cloudGeometry(temp,rh,lift,storm=0){
 const h=Math.max(.05,Math.min(1,rh)),a=17.625,b=243.04,g=Math.log(h)+a*temp/(b+temp),dew=b*g/(a-g),base=Math.max(70,Math.min(3500,125*Math.max(0,temp-dew)));
 return {baseM:base,topM:base+250+950*Math.max(0,Math.min(1,lift))*(.5+Math.max(0,Math.min(1,storm))),dewPointC:dew};
}
export function displayCloudHeight(altitudeM){return 5.45+1.45*Math.log1p(Math.max(0,altitudeM)/400)/Math.log1p(3500/400);}
export function physicalCloudHeight(display){return Math.max(0,400*Math.expm1((display-5.45)*Math.log1p(3500/400)/1.45));}
// A tagged boundary ledger is an attribution of existing conserved transfers,
// never a second external transfer. Pre-v16 historic flows stay unclassified.
export const WATER_ROUTES=Object.freeze(["legacy","regionalVapor","localMoisture","cloudOutflow","evapOverflow","surfaceRunoff","groundwater","pondOverflow","roofOutflow","carriedItem","indoorCondensate","residentSupply"]);
const blankRoutes=()=>Object.fromEntries(WATER_ROUTES.map(k=>[k,{in:0,out:0}]));
export function createWaterBoundary(){
 let routes=blankRoutes();
 const add=(route,side,q)=>{if(!Object.hasOwn(routes,route)||!["in","out"].includes(side)||!Number.isFinite(q)||q<0)throw Error("Invalid boundary flux");routes[route][side]+=q;};
 function stats(input,output){const i=WATER_ROUTES.reduce((s,k)=>s+routes[k].in,0),o=WATER_ROUTES.reduce((s,k)=>s+routes[k].out,0);return {routes:structuredClone(routes),input:i,output:o,errorIn:i-input,errorOut:o-output};}
 function restore(saved,version,input,output){routes=blankRoutes();if(version<16){routes.legacy={in:input,out:output};return;}if(!saved||WATER_ROUTES.filter(k=>k!=="residentSupply"||saved[k]!==undefined).filter(k=>version>=19||k!=="indoorCondensate").some(k=>!saved[k]||!["in","out"].every(s=>Number.isFinite(saved[k][s])&&saved[k][s]>=0)))throw Error("Invalid boundary checkpoint");routes={...blankRoutes(),...structuredClone(saved)};const r=stats(input,output);if(Math.max(Math.abs(r.errorIn),Math.abs(r.errorOut))>1e-7)throw Error("Boundary totals do not match water ledger");}
 return {add,stats,restore,save:()=>structuredClone(routes)};
}
// Independent audit of existing budgets. Internal pools (cloud, vapor, pond)
// are diagnostic subaccounts, not added a second time to world water/energy.
export function conservationAccounts(e){
 const c=e.carbon||{},l=e.landHeat||{},p=e.waterQuality||{},v=e.vaporField||{},q=e.cloudCycle||{},b=e.waterBoundary||{},a=e.airHeat||{},pe=e.pondEnergy||{},ch=e.chemistry||{},room=e.indoor||{},refuge=e.refuge||{};
 const full=(stock,initial,input,output,error,unit,tol)=>({stock,initial,input,output,residual:error,recomputed:stock-initial-input+output,unit,tolerance:tol});
 const sub=(error,unit,tol)=>({residual:error,unit,tolerance:tol});
 return {
 water:full(e.waterTotal,e.initialWater,e.waterIn,e.waterOut,e.waterError,"m3-ref",1e-8),
 carbon:full(c.total,c.initial,c.input,c.output,c.error,"kg-C-ref",1e-8),
 nitrogen:full(e.nTotal,e.nInitial,e.nInput,e.nOutput,e.nError,"kg-N-ref",1e-8),
 sediment:sub(e.sedimentError,"m3-ref",1e-8),vapor:sub(v.error,"m3-ref",1e-8),cloud:sub(q.error,"m3-ref",1e-8),
 boundaryIn:sub(b.errorIn,"m3-ref",1e-7),boundaryOut:sub(b.errorOut,"m3-ref",1e-7),
 landHeat:full(l.energy,l.initial,Math.max(0,l.net),Math.max(0,-l.net),l.error,"J-ref",.02),
 pondHeat:sub(p.heatError,"J-ref",.02),pondOxygen:sub(p.oxygenError,"g-O2-ref",1e-8),
 airHeat:full(a.energy,a.initial,Math.max(0,a.net),Math.max(0,-a.net),a.error,"J-ref",.08),airLand:sub(a.landPairError,"J-ref",.02),airPond:sub(a.pondPairError,"J-ref",.02),pondSurface:sub(pe.error,"J-ref",.02),phosphorus:full(ch.total,ch.initialP,ch.inputP,ch.exportP,ch.error,"kg-P-ref",1e-8),soilOxygen:full(ch.oxygen,ch.initialO2,ch.oxygenIn,ch.oxygenOut+ch.respirationO2+ch.nitrificationO2,ch.oxygenError,"g-O2-ref",1e-7),indoorHeat:sub(room.heatError,"J",.10),indoorVapor:sub(room.vaporError,"kg-H2O",1e-8),indoorCO2:sub(room.co2Error,"kg-CO2",1e-8),refugeHeat:sub(refuge.heatError??0,"J-ref",.02),airRefuge:sub(a.refugePairError??0,"J-ref",.02),vaporLatent:sub(e.moistEnergy?.vaporError,"J-ref",24.5),cloudPhaseHeat:sub(e.moistEnergy?.phaseError,"J-ref",24.5),pondWater:full(e.pondBudget?.stock,e.pondBudget?.initial,e.pondBudget?.input,e.pondBudget?.output,e.pondBudget?.error,"m3-ref",1e-8),groundwaterWater:full(e.groundwater?.budget?.stock,e.groundwater?.budget?.initial,e.groundwater?.budget?.input,e.groundwater?.budget?.output,e.groundwater?.budget?.error,"m3-ref",1e-8)
 };
}
export const ACCOUNT_NAMES=Object.freeze(["water","carbon","nitrogen","sediment","vapor","cloud","boundaryIn","boundaryOut","landHeat","pondHeat","pondOxygen","airHeat","airLand","airPond","pondSurface","phosphorus","soilOxygen","indoorHeat","indoorVapor","indoorCO2","refugeHeat","airRefuge","vaporLatent","cloudPhaseHeat","pondWater","groundwaterWater"]);
const zeroPeaks=()=>Object.fromEntries(ACCOUNT_NAMES.map(k=>[k,0]));
export function createConservationAudit(){
 let samples=0,lastTick=0,violations=0,peaks=zeroPeaks(),lastFailed=[];
 function inspect(accounts){const failed=[];for(const k of ACCOUNT_NAMES){const a=accounts[k];if(!a||!Number.isFinite(a.residual)||Math.abs(a.residual)>a.tolerance||("recomputed" in a&&(!Number.isFinite(a.recomputed)||Math.abs(a.recomputed-a.residual)>a.tolerance)))failed.push(k);}return failed;}
 function sample(tick,accounts){if(!Number.isSafeInteger(tick)||tick<=lastTick)return;lastTick=tick;samples++;lastFailed=inspect(accounts);if(lastFailed.length)violations++;for(const k of ACCOUNT_NAMES){const n=Math.abs(accounts[k]?.residual);if(Number.isFinite(n))peaks[k]=Math.max(peaks[k],n);}}
 function save(){return {samples,lastTick,violations,peaks:{...peaks},lastFailed:lastFailed.slice()};}
 function restore(s,version,tick){if(version<16){samples=violations=0;lastTick=tick;peaks=zeroPeaks();lastFailed=[];return;}if(!s||![s.samples,s.lastTick,s.violations].every(n=>Number.isSafeInteger(n)&&n>=0)||s.lastTick>tick||s.violations>s.samples||(version<17?ACCOUNT_NAMES.slice(0,11):version<18?ACCOUNT_NAMES.slice(0,15):version<19?ACCOUNT_NAMES.slice(0,17):ACCOUNT_NAMES.filter(k=>!["refugeHeat","airRefuge","vaporLatent","cloudPhaseHeat","pondWater","groundwaterWater"].includes(k)||s.peaks?.[k]!==undefined)).some(k=>!Number.isFinite(s.peaks?.[k])||s.peaks[k]<0)||!Array.isArray(s.lastFailed)||s.lastFailed.some(k=>!ACCOUNT_NAMES.includes(k)))throw Error("Invalid conservation audit");({samples,lastTick,violations}=s);peaks={...zeroPeaks(),...s.peaks};lastFailed=s.lastFailed.slice();}
 return {sample,save,restore,view(accounts){const currentFailed=inspect(accounts);return {...save(),currentFailed,ok:!currentFailed.length&&!violations,accounts};}};
}
