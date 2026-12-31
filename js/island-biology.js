import {treeCrownState,treeFineRootFraction} from "./island-allometry.js?v=layout-33";
import {ACTIVE_LAYOUT} from "./island-layout.js?v=layout-33";
// Reduced-order carbon and physiology. All carbon pools in kg C, time is
// accelerated; the rates are illustrative, not calibrated plant/duck biology.
import {WORLD} from "./island-core.js?v=layout-33";
import {waterLimitedCarbon} from "./island-ecology-rates.js?v=layout-33";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const organKeys=["leaf","root","stem","reserve","fruit"];
export const HERB_CN=15,TREE_CN=25,FOOD_CN=12;
export const itemCarbon=o=>o?.biomass?biomassTotal(o.biomass):Math.max(0,o?.carbon||0);
export const biomassTotal=b=>organKeys.reduce((s,k)=>s+(b[k]||0),0);
export function makeBiomass(total,fruit=0){const f=C(fruit,0,total),rest=total-f;return {leaf:rest*.36,root:rest*.27,stem:rest*.21,reserve:rest*.16,fruit:f};}
export function checkBiomass(b){return !!b&&organKeys.every(k=>Number.isFinite(b[k])&&b[k]>=0);}
export function takeBiomass(b,q,keys=["reserve","leaf","root","stem"]){let amount=0;for(const k of keys){const x=Math.min(Math.max(0,q-amount),b[k]);b[k]-=x;amount+=x;}return amount;}
export function defaultCarbon(kind,n){return kind==="stone"?0:Math.max(0,n)*(kind==="leaf"||kind==="flower"?18:FOOD_CN);}
export function createCarbonCycle(cells,organisms,aqueous=()=>0){
 const targetAir=5*(ACTIVE_LAYOUT.expanded?cells.length/395:1),fields=["input","output","photosynthesis","plantRespiration","soilRespiration","animalRespiration"];
 let air=targetAir,methaneAir=0,initial=0,budget={},plantFluxes={};
 const emptyFlux=()=>({potential:0,waterLimited:0,fixed:0,maintenanceDemand:0,maintenancePaid:0,growthRespiration:0,litter:0});
 function recordPlant(group,potential=0,waterLimited=0,fixed=0,maintenanceDemand=0,maintenancePaid=0,growthRespiration=0,litter=0){const p=plantFluxes[group]??=emptyFlux();p.potential+=potential;p.waterLimited+=waterLimited;p.fixed+=fixed;p.maintenanceDemand+=maintenanceDemand;p.maintenancePaid+=maintenancePaid;p.growthRespiration+=growthRespiration;p.litter+=litter;}
 const fluxView=()=>Object.fromEntries(Object.entries(plantFluxes).map(([k,v])=>[k,{...v}]));
 const soilTotal=()=>cells.reduce((s,c)=>s+c.soilCarbon+(c.humusC||0)+(c.freshLeafC||0)+(c.agedLeafC||0),0),total=()=>air+methaneAir+soilTotal()+organisms()+aqueous();
 function reset(){air=targetAir;methaneAir=0;budget=Object.fromEntries(fields.map(k=>[k,0]));plantFluxes={};for(const c of cells)c.soilCarbon=.035+.045*c.moisture;initial=total();}
 reset();
 function captureInitial(){initial=total();budget=Object.fromEntries(fields.map(k=>[k,0]));plantFluxes={};}
 function takeAir(q){const n=Math.min(air,Math.max(0,q));air-=n;return n;}
 function giveAir(q){air+=Math.max(0,q);}
 function emitMethane(q){methaneAir+=Math.max(0,q);}
 function fix(q){const n=Math.min(air,Math.max(0,q));air-=n;budget.photosynthesis+=n;return n;}
 function respire(q,kind="plantRespiration"){q=Math.max(0,q);air+=q;budget[kind]+=q;}
 function deposit(c,q){c.soilCarbon+=Math.max(0,q);}
 function input(q){budget.input+=Math.max(0,q);}function output(q){budget.output+=Math.max(0,q);}
 function step(dt){for(const c of cells){if(Number.isFinite(c.microbeC))continue;const fit=C((c.soilTemp+5)/23,0,1.8)*C(.25+1.4*c.moisture)*C(c.rootOxygen+.15);const q=Math.min(c.soilCarbon,dt*.0012*c.soilCarbon*fit);c.soilCarbon-=q;respire(q,"soilRespiration");}const oxid=Math.min(methaneAir,dt*.014*methaneAir),exported=Math.min(methaneAir-oxid,dt*.008*methaneAir);methaneAir-=oxid+exported;air+=oxid;output(exported);const q=dt*.08*(targetAir-air);if(q>0){air+=q;input(q);}else{air+=q;output(-q);}}
 function stats(){const soil=soilTotal(),biomass=organisms(),water=aqueous(),t=air+methaneAir+soil+biomass+water;return {air,methaneAir,soil,organisms:biomass,water,initial,...budget,plantFluxes:fluxView(),targetAir,total:t,error:t-initial-budget.input+budget.output};}
 function save(){return {air,methaneAir,initial,budget:{...budget},plantFluxes:fluxView()};}
 function restore(s){if(!s||!Number.isFinite(s.air)||s.air<0||!Number.isFinite(s.initial)||s.initial<0||fields.some(k=>!Number.isFinite(s.budget?.[k])||s.budget[k]<0)||cells.some(c=>!Number.isFinite(c.soilCarbon)||c.soilCarbon<0))throw Error("Invalid carbon ledger");if(s.methaneAir!==undefined&&(!Number.isFinite(s.methaneAir)||s.methaneAir<0))throw Error("Invalid atmospheric methane");air=s.air;methaneAir=s.methaneAir??0;initial=s.initial;budget={...s.budget};plantFluxes={};for(const [k,v] of Object.entries(s.plantFluxes??{})){if(!["tree","herb","turf"].includes(k)||Object.keys(emptyFlux()).some(f=>!Number.isFinite(v[f])||v[f]<0))throw Error("Invalid plant carbon diagnostic");plantFluxes[k]={...v};}}
 return {fix,respire,recordPlant,deposit,input,output,takeAir,giveAir,emitMethane,step,stats,save,restore,reset,captureInitial,co2Factor:()=>C(air/targetAir,.15,1.5)};
}
// MOD17 2019 Table 2.2: daily maintenance per unit active tissue carbon at 20 C.
// Woody roots contain fine and structural roots; only the fine fraction uses the fine-root rate.
// Reference functional-type estimates, not island field calibration.
export function plantMaintenanceComponents(b,{temp=20,tree=false,traits=null,dormancy=0,mature=false}={}){
 const q10=2**((temp-20)/10),leafQ10=Math.max(1.2,3.22-.046*temp)**((temp-20)/10),leafRate=tree?(traits?.needle ? .00604 : .00778):.0098,rootRate=tree?.00519:.00819,rootActive=tree?(mature?treeFineRootFraction(traits?.needle):.45):1,woodActive=tree?Math.min(b.stem,.20*b.leaf+.08*b.stem):b.stem;
 const quiescent=1-.75*C(dormancy),root=rootRate*b.root*rootActive*q10*quiescent/WORLD.activeSecondsPerDay,shoot=(leafRate*b.leaf*leafQ10+(.00371*woodActive+.001*b.reserve)*q10*quiescent)/WORLD.activeSecondsPerDay;return {root,shoot};
}
export function plantMaintenanceRate(b,env){const x=plantMaintenanceComponents(b,env);return x.root+x.shoot;}
export const GROWTH_RESPIRATION_FRACTION=.25;
export function growthCarbonCapacity(b,{tree=false,traits=null,mature=false}={}){const buffer=3*WORLD.activeSecondsPerDay*plantMaintenanceRate(b,{tree,traits,temp:20,mature})+.02*(b.leaf+b.root+b.stem);return Math.max(0,b.reserve-buffer)/(1+GROWTH_RESPIRATION_FRACTION);}
export function plantMetabolism(b,dt,{sun,temp,moistureFit,rootAeration,nutrientFit,competition=1,stress=0,tree=false,dormancy=0,soilCell=null,waterSupply=null,waterEfficiency=4,traits=null,lightCapacity=Infinity,mature=false,rootOxygenSupply=null},cycle){
 const light=sun<=0?0:C(1.22*sun/(sun+(traits?traits.light*.36:.22))),thermal=C(1-Math.abs(temp-(traits?.temp??22))/(traits?traits.heat-traits.temp:27)),hydraulic=C(moistureFit)*C(rootAeration);
 const storageCap=(tree?.012:traits?.00002:.012)+(tree?.75:.55)*(b.leaf+b.root+b.stem),sink=C(1-b.reserve/(storageCap*1.8),0,1),rate=tree?.015*(1-.35*dormancy):.075,potential=Math.min(dt*rate*b.leaf*light,dt*Math.max(0,lightCapacity))*thermal*hydraulic*C(nutrientFit,.05,1)*competition*(1-.55*stress)*sink*cycle.co2Factor(),waterLimited=waterSupply?waterLimitedCarbon(potential,waterSupply,waterEfficiency):potential,photosynthesis=cycle.fix(waterLimited);b.reserve+=photosynthesis;if(soilCell){const exudate=Math.min(b.reserve,dt*.016*Math.max(0,b.reserve-storageCap));b.reserve-=exudate;cycle.deposit(soilCell,exudate);}
 const parts=plantMaintenanceComponents(b,{temp,tree,traits,dormancy,mature}),demand=dt*(parts.root+parts.shoot),affordable=Math.min(demand,b.reserve+b.leaf+b.root+b.stem),rootOffer=demand>0?affordable*(dt*parts.root/demand):0,rootPaid=rootOxygenSupply?C(rootOxygenSupply(rootOffer),0,rootOffer):rootOffer,allowed=affordable-rootOffer+rootPaid;
 let respiration;if(traits){respiration=Math.min(b.reserve,allowed);b.reserve-=respiration;const remaining=Math.max(0,allowed-respiration),sum=b.leaf+b.root*(tree?(mature?treeFineRootFraction(traits?.needle):.45):.55)+b.stem*(tree?.15:1.3);if(remaining>0&&sum>0){for(const [k,weight] of [["leaf",1],["root",tree?(mature?treeFineRootFraction(traits?.needle):.45):.55],["stem",tree?.15:1.3]]){const q=Math.min(b[k],remaining*b[k]*weight/sum);b[k]-=q;respiration+=q;}respiration+=takeBiomass(b,Math.max(0,allowed-respiration),["stem","leaf","root"]);}}else respiration=takeBiomass(b,allowed);cycle.respire(respiration);cycle.recordPlant?.(tree?"tree":"herb",potential,waterLimited,photosynthesis,demand,respiration);
 return {photosynthesis,respiration,potential,waterLimited,maintenanceDemand:demand,rootMaintenanceDemand:rootOffer,rootMaintenancePaid:rootPaid,shortfall:demand>1e-12?C(1-respiration/demand):0};
}
export function allocateGrowth(b,n,ratio,{moistureFit,rootAeration,sun,growth,cycle=null,tree=false,traits=null,mature=false,crownSize=null,initialC=null,leafLimit=Infinity}){
 const mass=Math.min(cycle?growthCarbonCapacity(b,{tree,traits,mature}):b.reserve,Math.max(0,n*ratio)),cost=cycle?mass*GROWTH_RESPIRATION_FRACTION:0;b.reserve-=mass+cost;if(cost){cycle.respire(cost);cycle.recordPlant?.(tree?"tree":"herb",0,0,0,0,0,cost);}
 if(mature&&crownSize!==null){const target=treeCrownState(b,crownSize,traits?.needle,initialC??1.625).target,leaf=Math.min(mass*.35,Math.max(0,target-b.leaf)),root=(mass-leaf)*C(.20+.20*(1-moistureFit)+.10*(1-rootAeration),.15,.5);b.leaf+=leaf;b.root+=root;b.stem+=mass-leaf-root;return mass;}
 const root=.25+.23*(1-moistureFit)+.10*(1-rootAeration),leaf=.35+.15*(1-sun)*(1-growth),stem=Math.max(.13,1-root-leaf),sum=root+leaf+stem;
 const leafGrowth=Math.min(mass*leaf/sum,Math.max(0,leafLimit-b.leaf));b.root+=mass*root/sum;b.leaf+=leafGrowth;b.stem+=mass-mass*root/sum-leafGrowth;return mass;
}
export function allocateFruit(b,n,ratio=HERB_CN,cycle=null){const amount=Math.min(cycle?growthCarbonCapacity(b):b.reserve,Math.max(0,n*ratio)),cost=cycle?amount*GROWTH_RESPIRATION_FRACTION:0;b.reserve-=amount+cost;b.fruit+=amount;if(cost){cycle.respire(cost);cycle.recordPlant?.("herb",0,0,0,0,0,cost);}return amount/ratio;}
export const GUT_CAP=.048;
export const DUCK_RESERVE_TARGET=.035;
const DUCK_COUNTERS=["required","unmet","grazed","grazedN","walkingSeconds","swimSeconds","restSeconds","snowWater","snowMeltCarbon","seedGrazed"];
export function normalizeDuckCounters(m){for(const k of DUCK_COUNTERS)m[k]??=0;return m;}
export function initDuckMetabolism(full=.76){return normalizeDuckCounters({gut:GUT_CAP*C(full),reserve:.035,body:.22,feces:0,ingested:0,digested:0,spent:0,assimilated:0});}
export function duckCarbon(m){return m.gut+m.reserve+m.body+m.feces;}
export function checkDuck(m){return m&&["gut","reserve","body","feces","ingested","digested","spent","assimilated"].every(k=>Number.isFinite(m[k])&&m[k]>=0)&&DUCK_COUNTERS.every(k=>m[k]===undefined||Number.isFinite(m[k])&&m[k]>=0);}
export function metabolizeDuck(m,dt,{walking,swim,coldStress,heatStress,health,hydration},cycle){
 normalizeDuckCounters(m);
 const active=C(walking?1:0),aquatic=C(swim),cold=C(coldStress),heat=C(heatStress);
 // Reference-equivalent energy rate per active second; 30 active seconds/day.
 // Absorption is sufficient for moderate movement given adequate food, but
 // cold, prolonged activity and depleted stocks can still cause real shortfall.
 const demand=dt*(.000025+.000016*active+.000010*aquatic+.000025*cold+.000008*heat)*(1+.25*(1-hydration));
 const digest=Math.min(m.gut,dt*.000095*(.70+.30*C(health))*(1-.25*cold)*(.55+.45*C(1-m.reserve/(DUCK_RESERVE_TARGET*2))));m.gut-=digest;m.digested+=digest;
 const assimilated=digest*.72;m.reserve+=assimilated;m.assimilated+=assimilated;m.feces+=digest*.12;cycle.respire(digest*.16,"animalRespiration");
 const repair=Math.min(Math.max(0,m.reserve-DUCK_RESERVE_TARGET*.8),Math.max(0,.22-m.body),dt*.000012);m.reserve-=repair;m.body+=repair;
 const fromReserve=Math.min(m.reserve,demand);m.reserve-=fromReserve;const fromBody=Math.min(Math.max(0,m.body-.15),Math.max(0,demand-fromReserve));m.body-=fromBody;
 const spent=fromReserve+fromBody;m.spent+=spent;m.required+=demand;m.unmet+=Math.max(0,demand-spent);cycle.respire(spent,"animalRespiration");
 // Once reserve capacity is reached extra assimilated carbon is respired, not stockpiled indefinitely.
 const surplus=Math.max(0,m.reserve-DUCK_RESERVE_TARGET*1.5);m.reserve-=surplus;cycle.respire(surplus,"animalRespiration");
 m.walkingSeconds+=dt*active;m.swimSeconds+=dt*aquatic;m.restSeconds+=dt*(1-Math.max(active,aquatic));
 return {full:C(m.gut/GUT_CAP),fuel:C(m.reserve/DUCK_RESERVE_TARGET),adequacy:demand>1e-12?C(spent/demand):1};
}
export function initBrain(){return {food:{},visible:[],range:0,at:-100,lastDecision:-100,decision:"roam",reason:"Exploring",score:0,switches:0,scores:{}};}
export function senseItems({items,pos,yaw,daylight,fog,rain,occluded,canSee,seconds,brain}){
 const range=1.8+4.8*C(daylight)*(1-.62*C(fog))*(1-.30*C(rain));brain.range=range;brain.at=seconds;
 const forward=[Math.cos(yaw),Math.sin(yaw)];brain.visible=[];
 for(const o of items){if(!canSee(o))continue;const dx=o.p[0]-pos[0],dz=o.p[1]-pos[1],d=Math.hypot(dx,dz);if(d>range||(d>1.0&&(dx*forward[0]+dz*forward[1])/Math.max(d,1e-8)<-.40)||occluded(pos,o.p))continue;
   const m={id:o.id,p:o.p.slice(),kind:o.kind,quality:o.quality,seenAt:seconds};brain.visible.push(m);if(o.kind==="seed"||o.kind==="fruit")brain.food[o.id]=m;
 }
 for(const [id,m] of Object.entries(brain.food))if(seconds-m.seenAt>28)delete brain.food[id];
 const remembered=Object.values(brain.food).sort((a,b)=>b.seenAt-a.seenAt);for(const m of remembered.slice(24))delete brain.food[m.id];
 return brain.visible;
}
export function chooseDuckAction({hydration,energy,full,alarm,feels,wet,waterAvailable,food,curiosity,localRisk=0,sleepPressure=0,waterRisk=0,fuel=1,refugeAvailable=false,outsideCold=0}){
 const hunger=C((.73-full)/.73),thirst=C((.73-hydration)/.73),fatigue=C((.68-energy)/.68),discomfort=C(Math.max(0,6-feels)/16+Math.max(0,feels-30)/14+wet*.22+localRisk*.35);
 const scores={drink:waterAvailable?1.65*thirst*(1-.34*waterRisk*(1-thirst))+.95*C((.30-hydration)/.30):0,rest:1.40*fatigue+.58*sleepPressure,forage:food?Math.max(0,1.53*hunger+.85*C((.55-fuel)/.55)*Math.max(hunger,.40)+.10*food.quality-.035*food.distance-.12*(food.remembered?1:0)):0,shelter:.88*discomfort+.65*alarm+(refugeAvailable?.50*C(outsideCold):0),curiosity:curiosity?.39*(1-.65*Math.max(hunger,thirst,fatigue))*(1-alarm):0,roam:.34+.13*(food?0:hunger)};
 const priority=["drink","rest","forage","shelter","curiosity","roam"];const action=priority.reduce((a,b)=>scores[b]>scores[a]+1e-12?b:a,"roam");
 return {action,score:scores[action],scores,reason:({drink:"Hydration",rest:"Fatigue",forage:"Hunger / food memory",shelter:"Thermal comfort / safety",curiosity:"Visible object",roam:"Exploration"})[action]};
}

// Seasonal foliage transfers: reserve-powered budburst can start even with no
// leaves. Autumn retranslocates part of C, the remainder becomes litter.
export function treePhenology(b,dt,{needle=false,winter=0,autumn=0,temp=14,stress=0,vital=1,initialC=null,rootFit=1,rootO=1,juvenile=false,cycle=null,crownSize=null,lowTarget=null}){
 const mature=!juvenile&&crownSize!==null,target=lowTarget!==null?Math.max(0,lowTarget):mature?treeCrownState(b,crownSize,needle,initialC??1.625).target:juvenile?Math.min(.32,Math.max(.00008,b.stem*1.5+b.root*.55)):Math.min(needle?.70:.82,Math.max(.12,b.stem*(needle?1.70:1.85))),cold=C((6-temp)/10),dormant=needle?C(winter*.25):C(winter+.65*autumn);
 const desired=target*(needle?1-.18*dormant:1-.97*dormant);
 const shed=Math.min(b.leaf,dt*Math.max(0,b.leaf-desired)*(.025+.12*dormant+.03*stress));
 const resorption=(mature||lowTarget!==null)?(needle?.08:.10):(needle?.25:.58);b.leaf-=shed;b.reserve+=shed*resorption;
 const litter=shed*(1-resorption);
 const warm=C((temp-2)/11),flush=Math.min(Math.max(0,b.reserve-(mature?Math.max(.000001,.02*(b.root+b.stem)):juvenile?Math.max(.000001,.02*(b.root+b.stem)):.045))/(cycle?1+GROWTH_RESPIRATION_FRACTION:1),dt*.22*Math.max(0,desired-b.leaf)*warm*(1-stress)*vital*(1-dormant)*C(rootFit)*C(rootO));
 const flushCost=cycle?Math.min(b.reserve-flush,flush*GROWTH_RESPIRATION_FRACTION):0;b.reserve-=flush+flushCost;b.leaf+=flush;if(flushCost){cycle.respire(flushCost);cycle.recordPlant?.("tree",0,0,0,0,0,flushCost);}
 // A severely depleted tree uses a limited standing nonstructural wood reserve,
 // never creates carbon, and retains the structural minimum.
 if(!mature&&lowTarget===null&&dormant<.15&&warm>.25&&b.leaf<desired*.42&&b.reserve<(juvenile?Math.max(.000002,.05*(b.root+b.stem)):.065)&&rootFit>.15&&rootO>.15){const stemFloor=initialC===null?.15:initialC*.06,rootFloor=initialC===null?.17:initialC*.045,available=Math.max(0,b.stem-stemFloor)+Math.max(0,b.root-rootFloor),transfer=Math.min(available,dt*(juvenile?.018*available:.006)*warm*C(rootFit)*C(rootO));const fromStem=Math.min(Math.max(0,b.stem-stemFloor),transfer*.55),fromRoot=Math.min(Math.max(0,b.root-rootFloor),transfer-fromStem);b.stem-=fromStem;b.root-=fromRoot;b.reserve+=fromStem+fromRoot;}
 cycle?.recordPlant?.("tree",0,0,0,0,0,0,litter);return {litter,flush};
}
// Standing perennial roots and reserves survive seasonal shoot senescence.
export function herbPhenology(b,dt,{dormancy,temp,stress=0,cycle=null,lowTarget=null}){
 const target=lowTarget===null?Math.max(.00008,Math.min(.11,b.root*.80+b.stem*.50)):Math.max(0,lowTarget),desired=target*(1-.91*C(dormancy));
 const shed=Math.min(b.leaf,dt*.008*Math.max(0,b.leaf-desired)*(.30+.70*C(dormancy)));
 const resorption=lowTarget===null?.50:.10;b.leaf-=shed;b.reserve+=shed*resorption;
 const flush=Math.min(Math.max(0,b.reserve-Math.max(.000001,.015*(b.root+b.stem+b.leaf)))/(cycle?1+GROWTH_RESPIRATION_FRACTION:1),dt*.06*Math.max(0,desired-b.leaf)*C((temp-2)/12)*(1-C(stress))*(1-C(dormancy)));
 const flushCost=cycle?Math.min(b.reserve-flush,flush*GROWTH_RESPIRATION_FRACTION):0;b.reserve-=flush+flushCost;b.leaf+=flush;if(flushCost){cycle.respire(flushCost);cycle.recordPlant?.("herb",0,0,0,0,0,flushCost);}
 const litter=shed*(1-resorption);cycle?.recordPlant?.("herb",0,0,0,0,0,0,litter);return {litter,flush};
}
// Take a real bite, retaining basal shoots and transferring N in proportion to
// the living grass pool. Nothing is created if no accessible food is present.
// Seeds in the exposed surface bank are a real winter food pool; access falls with snow depth.
export function accessibleTurfFood(c){if(c.pondCell||c.water>.72||c.ice>.5)return 0;const exposure=C(1-c.snow/.35);return exposure*(Math.max(0,(c.grassShoot||0)-.0012*(c.grassHabitat||1))+.65*(c.grassSeedC||0));}
// Melt only as much snow as the animal can actually pay for; 40 MJ/kg C is
// an effective oxidative energy equivalent, with fusion and warming ice to 0 C.
export function snowMeltCarbonPerVolume(temp){return (334e6+2.1e6*Math.max(0,-temp))/40e6;}
export function affordableSnowWater(m,temp){return (m.reserve+Math.max(0,m.body-.15))/snowMeltCarbonPerVolume(temp);}
export function paySnowMelt(m,q,temp,cycle){normalizeDuckCounters(m);const cost=q*snowMeltCarbonPerVolume(temp);if(cost>m.reserve+Math.max(0,m.body-.15)+1e-12)throw Error("Unaffordable snow melt");const reserve=Math.min(m.reserve,cost);m.reserve-=reserve;m.body-=Math.min(Math.max(0,m.body-.15),cost-reserve);m.snowWater+=q;m.snowMeltCarbon+=cost;m.required+=cost;m.spent+=cost;cycle.respire(cost,"animalRespiration");return cost;}
export function grazeTurf(c,m,dt){
 normalizeDuckCounters(m);
 const total=(c.grassShoot||0)+(c.grassRoot||0);
 if(!(total>0||c.grassSeedC>0)||c.snow>.35||c.water>.72||c.ice>.5||c.pondCell)return {carbon:0,nitrogen:0};
 const exposure=C(1-c.snow/.35),capacity=Math.max(0,GUT_CAP-m.gut),bite=Math.min(Math.max(0,c.grassShoot-.0012*(c.grassHabitat||1)),capacity,dt*.00020*exposure);
 const n=Math.min(c.grassN||0,(c.grassN||0)*bite/Math.max(total,1e-12));c.grassShoot-=bite;c.grassN-=n;
 const seed=Math.min(c.grassSeedC||0,Math.max(0,capacity-bite),dt*.00012*exposure),seedN=(c.grassSeedC||0)>0?Math.min(c.grassSeedN||0,(c.grassSeedN||0)*(seed/c.grassSeedC)):0;if(seed>0){c.grassSeedC-=seed;c.grassSeedN-=seedN;}
 m.gut+=bite+seed;m.ingested+=bite+seed;m.grazed+=bite+seed;m.grazedN+=n+seedN;m.seedGrazed+=seed;return {carbon:bite+seed,nitrogen:n+seedN};
}

// Normal thirst is not illness. Sustained severe dehydration, thermal stress
// and unmet metabolic demand cause injury; adequate resources permit gradual
// recovery, never a reset or an artificial health floor.
export function advanceDuckHealth(health,dt,{hydration,coldStress,heatStress,fuel,adequacy}){
 const severeDry=C((.40-hydration)/.40),severeCold=C((coldStress-.65)/.35);
 return C(health+dt*(.0035*C(adequacy)*C(fuel)*C(hydration)*(1-C(coldStress))*(1-health)-.0018*C(heatStress)-.0012*severeCold-.0025*severeDry-.006*(1-C(adequacy))));
}
