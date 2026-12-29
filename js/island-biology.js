// Reduced-order carbon and physiology. All carbon pools in kg C, time is
// accelerated; the rates are illustrative, not calibrated plant/duck biology.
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
 const targetAir=5,fields=["input","output","photosynthesis","plantRespiration","soilRespiration","animalRespiration"];
 let air=targetAir,methaneAir=0,initial=0,budget={};
 const soilTotal=()=>cells.reduce((s,c)=>s+c.soilCarbon+(c.humusC||0)+(c.freshLeafC||0)+(c.agedLeafC||0),0),total=()=>air+methaneAir+soilTotal()+organisms()+aqueous();
 function reset(){air=targetAir;methaneAir=0;budget=Object.fromEntries(fields.map(k=>[k,0]));for(const c of cells)c.soilCarbon=.035+.045*c.moisture;initial=total();}
 reset();
 function captureInitial(){initial=total();budget=Object.fromEntries(fields.map(k=>[k,0]));}
 function takeAir(q){const n=Math.min(air,Math.max(0,q));air-=n;return n;}
 function giveAir(q){air+=Math.max(0,q);}
 function emitMethane(q){methaneAir+=Math.max(0,q);}
 function fix(q){const n=Math.min(air,Math.max(0,q));air-=n;budget.photosynthesis+=n;return n;}
 function respire(q,kind="plantRespiration"){q=Math.max(0,q);air+=q;budget[kind]+=q;}
 function deposit(c,q){c.soilCarbon+=Math.max(0,q);}
 function input(q){budget.input+=Math.max(0,q);}function output(q){budget.output+=Math.max(0,q);}
 function step(dt){for(const c of cells){if(Number.isFinite(c.microbeC))continue;const fit=C((c.soilTemp+5)/23,0,1.8)*C(.25+1.4*c.moisture)*C(c.rootOxygen+.15);const q=Math.min(c.soilCarbon,dt*.0012*c.soilCarbon*fit);c.soilCarbon-=q;respire(q,"soilRespiration");}const oxid=Math.min(methaneAir,dt*.014*methaneAir),exported=Math.min(methaneAir-oxid,dt*.008*methaneAir);methaneAir-=oxid+exported;air+=oxid;output(exported);const q=dt*.08*(targetAir-air);if(q>0){air+=q;input(q);}else{air+=q;output(-q);}}
 function stats(){const soil=soilTotal(),biomass=organisms(),water=aqueous(),t=air+methaneAir+soil+biomass+water;return {air,methaneAir,soil,organisms:biomass,water,initial,...budget,total:t,error:t-initial-budget.input+budget.output};}
 function save(){return {air,methaneAir,initial,budget:{...budget}};}
 function restore(s){if(!s||!Number.isFinite(s.air)||s.air<0||!Number.isFinite(s.initial)||s.initial<0||fields.some(k=>!Number.isFinite(s.budget?.[k])||s.budget[k]<0)||cells.some(c=>!Number.isFinite(c.soilCarbon)||c.soilCarbon<0))throw Error("Invalid carbon ledger");if(s.methaneAir!==undefined&&(!Number.isFinite(s.methaneAir)||s.methaneAir<0))throw Error("Invalid atmospheric methane");air=s.air;methaneAir=s.methaneAir??0;initial=s.initial;budget={...s.budget};}
 return {fix,respire,deposit,input,output,takeAir,giveAir,emitMethane,step,stats,save,restore,reset,captureInitial,co2Factor:()=>C(air/targetAir,.15,1.5)};
}
export function plantMetabolism(b,dt,{sun,temp,moistureFit,rootAeration,nutrientFit,competition=1,stress=0,tree=false,dormancy=0,soilCell=null},cycle){
 const light=sun<=0?0:C(1.22*sun/(sun+.22)),thermal=C(1-Math.abs(temp-22)/27),hydraulic=C(moistureFit)*C(rootAeration);
 const storageCap=.012+(tree?.75:.55)*(b.leaf+b.root+b.stem),sink=C(1-b.reserve/(storageCap*1.8),.15,1),rate=tree?.105*(1-.35*dormancy):.22,photosynthesis=cycle.fix(dt*rate*b.leaf*light*thermal*hydraulic*C(nutrientFit,.05,1)*competition*(1-.55*stress)*sink*cycle.co2Factor());b.reserve+=photosynthesis;if(soilCell){const exudate=Math.min(b.reserve,dt*.016*Math.max(0,b.reserve-storageCap));b.reserve-=exudate;cycle.deposit(soilCell,exudate);}
 const q10=C(Math.pow(1.6,(temp-18)/10),.25,3),demand=dt*q10*(.004*b.leaf+.0026*b.root+.0016*b.stem+.0018*b.reserve)*(tree?.64*(1-.72*C(dormancy)):1);
 const respiration=takeBiomass(b,demand);cycle.respire(respiration);
 return {photosynthesis,respiration,shortfall:demand>1e-12?C(1-respiration/demand):0};
}
export function allocateGrowth(b,n,ratio,{moistureFit,rootAeration,sun,growth}){
 const mass=Math.min(b.reserve,Math.max(0,n*ratio));b.reserve-=mass;
 const root=.25+.23*(1-moistureFit)+.10*(1-rootAeration),leaf=.35+.15*(1-sun)*(1-growth),stem=Math.max(.13,1-root-leaf),sum=root+leaf+stem;
 b.root+=mass*root/sum;b.leaf+=mass*leaf/sum;b.stem+=mass*stem/sum;return mass;
}
export function allocateFruit(b,n,ratio=HERB_CN){const amount=Math.min(b.reserve,Math.max(0,n*ratio));b.reserve-=amount;b.fruit+=amount;return amount/ratio;}
export const GUT_CAP=.048;
export function initDuckMetabolism(full=.76){return {gut:GUT_CAP*C(full),reserve:.035,body:.22,feces:0,ingested:0,digested:0,spent:0,assimilated:0};}
export function duckCarbon(m){return m.gut+m.reserve+m.body+m.feces;}
export function checkDuck(m){return m&&["gut","reserve","body","feces","ingested","digested","spent","assimilated"].every(k=>Number.isFinite(m[k])&&m[k]>=0);}
export function metabolizeDuck(m,dt,{walking,swim,coldStress,heatStress,health,hydration},cycle){
 const digest=Math.min(m.gut,dt*(.00017+.00010*(walking?1:0))*(.70+.30*health)*(1-.32*coldStress));m.gut-=digest;m.digested+=digest;
 const assimilated=digest*.72;m.reserve+=assimilated;m.assimilated+=assimilated;m.feces+=digest*.12;cycle.respire(digest*.16,"animalRespiration");
 const demand=dt*(.00012+.00015*(walking?1:0)+.00012*swim+.00020*coldStress+.00006*heatStress)*(1+.25*(1-hydration));
 const fromReserve=Math.min(m.reserve,demand);m.reserve-=fromReserve;const fromBody=Math.min(Math.max(0,m.body-.15),Math.max(0,demand-fromReserve));m.body-=fromBody;
 const spent=fromReserve+fromBody;m.spent+=spent;cycle.respire(spent,"animalRespiration");
 return {full:C(m.gut/GUT_CAP),fuel:C(m.reserve/.035),adequacy:demand>0?C(spent/demand):1};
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
export function chooseDuckAction({hydration,energy,full,alarm,feels,wet,waterAvailable,food,curiosity,localRisk=0,sleepPressure=0,waterRisk=0}){
 const hunger=C((.73-full)/.73),thirst=C((.73-hydration)/.73),fatigue=C((.68-energy)/.68),discomfort=C(Math.max(0,6-feels)/16+Math.max(0,feels-30)/14+wet*.22+localRisk*.35);
 const scores={drink:waterAvailable?1.65*thirst*(1-.34*waterRisk*(1-thirst)):0,rest:1.40*fatigue+.58*sleepPressure,forage:food?Math.max(0,1.53*hunger+.10*food.quality-.035*food.distance-.12*(food.remembered?1:0)):0,shelter:.88*discomfort+.65*alarm,curiosity:curiosity?.39*(1-.65*Math.max(hunger,thirst,fatigue))*(1-alarm):0,roam:.34+.13*(food?0:hunger)};
 const priority=["drink","rest","forage","shelter","curiosity","roam"];const action=priority.reduce((a,b)=>scores[b]>scores[a]+1e-12?b:a,"roam");
 return {action,score:scores[action],scores,reason:({drink:"Hydration",rest:"Fatigue",forage:"Hunger / food memory",shelter:"Thermal comfort / safety",curiosity:"Visible object",roam:"Exploration"})[action]};
}

// Seasonal foliage transfers: reserve-powered budburst can start even with no
// leaves. Autumn retranslocates part of C, the remainder becomes litter.
export function treePhenology(b,dt,{needle=false,winter=0,autumn=0,temp=14,stress=0,vital=1}){
 const target=Math.min(needle?.70:.82,Math.max(.12,b.stem*(needle?1.70:1.85))),cold=C((6-temp)/10),dormant=needle?C(winter*.25):C(winter+.65*autumn);
 const desired=target*(needle?1-.18*dormant:1-.97*dormant);
 const shed=Math.min(b.leaf,dt*Math.max(0,b.leaf-desired)*(.025+.12*dormant+.03*stress));
 b.leaf-=shed;b.reserve+=shed*(needle?.25:.58);
 const litter=shed*(needle?.75:.42);
 const warm=C((temp-2)/11),flush=Math.min(Math.max(0,b.reserve-.045),dt*.22*Math.max(0,desired-b.leaf)*warm*(1-stress)*vital*(1-dormant));
 b.reserve-=flush;b.leaf+=flush;
 // A severely depleted tree uses a limited standing nonstructural wood reserve,
 // never creates carbon, and retains the structural minimum.
 if(dormant<.15&&warm>.25&&b.leaf<desired*.42&&b.reserve<.065){const available=Math.max(0,b.stem-.15)+Math.max(0,b.root-.17),transfer=Math.min(available,dt*.006*warm);const fromStem=Math.min(Math.max(0,b.stem-.15),transfer*.55),fromRoot=Math.min(Math.max(0,b.root-.17),transfer-fromStem);b.stem-=fromStem;b.root-=fromRoot;b.reserve+=fromStem+fromRoot;}
 return {litter,flush};
}
