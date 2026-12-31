// Sparse ecological cohorts at real 1 m cells; wild stocks are single ledger
// fields, not a dense 110k x species x nutrient allocation. Each cohort
// records actual C, water-equivalent, N/P, chemical/sensible/gravity energy.
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.2.1";
// Saturation calculation supplied by the physical column to avoid a module cycle.
const saturationKg=(T,v)=>{const C=clamp(T,-70,75),p=C<0?611.15*Math.exp(22.452*C/(272.55+C)):610.94*Math.exp(17.625*C/(243.04+C));return v*p/(461.5*(C+273.15));};
const DAY=86400,J=39e6,CP=4186,LV=2450000,CV=1850,OX=32/12,G=9.81;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),rate=(x,dt)=>-Math.expm1(-Math.max(0,x)*dt/DAY);
export const WILD_SUFFIX=Object.freeze(["C","WE","N","P","Chemical","H","G"]);
export const WILD_FIELDS=Object.freeze(["wild","wildSeed"].flatMap(prefix=>WILD_SUFFIX.map((s,i)=>({name:prefix+s,group:["carbon","water","nitrogen","phosphorus","energy","energy","energy"][i],...(i>=5?{nonnegative:false}:{})}))));
const H={meadow:0,wood:1,dry:2,bank:3,marsh:4,lake:5,rock:6,house:7,path:8};
// Common-name analogues, not a claim of a particular geographic assemblage.
// seed is initial carbon per occupied square metre; mass is kg C / organism
// for display equivalents. g, r, m are turnover/feeding rates per physical day.
const plant=(id,name,hab,seed,g,wet,light,color,extra={})=>({id,name,role:"plant",hab,seed,g,r:.008,m:.007,wet,light,color,mass:seed,height:.13,food:[],...extra});
const animal=(id,name,role,hab,seed,mass,g,r,m,food,color,extra={})=>({id,name,role,hab,seed,mass,g,r,m,food,color,wet:.45,light:0,height:.035,...extra});
export const TAXA=Object.freeze([
 plant("meadowGrass","Meadow fescue",[0,3],.045,.22,.48,1.15,0x6e9b38),
 plant("dryGrass","Bunchgrass",[2,6,0],.025,.13,.24,.8,0xb1a052),
 plant("forb","Flowering forb",[0,3,7],.022,.14,.50,1,0xe8c54b,{flower:true}),
 plant("fern","Woodland fern",[1,3],.022,.10,.65,.58,0x397d47,{shade:true}),
 plant("moss","Moss / bryophyte",[1,6,3],.008,.085,.70,.42,0x807e2c,{shade:true,height:.025}),
 plant("sedge","Marsh sedge",[3,4],.05,.16,.92,1.25,0x749c4d,{flood:true}),
 plant("reed","Emergent reed",[4,3],.07,.17,.98,1.8,0xaa9760,{flood:true,height:.40}),
 plant("macrophyte","Submerged pondweed",[5,4],.015,.25,1,1.4,0x288955,{aquatic:true,height:.02}),
 plant("shrub","Berry shrub",[1,0,3],.06,.065,.55,1.5,0x56853c,{flower:true,height:.4}),
 animal("fungus","Saprotrophic fungus","decomposer",[1,0,3,6],.006,.001,.25,.032,.015,["litter","treeLeafLitter"],0x9e835b,{soil:true}),
 animal("mycorrhiza","Mycorrhizal fungus","mutualist",[1,0,3],.004,.001,.17,.024,.012,["plant","treeReserve","wild:fern","wild:shrub","wild:meadowGrass","wild:forb"],0x8a705a,{soil:true,myco:true}),
 animal("worm","Earthworm","detritivore",[0,1,3],.0018,.0006,.32,.025,.009,["litter","wild:fungus"],0xb57560,{soil:true,wet:.64}),
 animal("springtail","Springtail","detritivore",[1,0,3,6],.00045,.0000006,.48,.065,.02,["wild:fungus","soilMicrobe","litter"],0xc2aa8c,{soil:true,wet:.66}),
 animal("isopod","Woodlouse","detritivore",[1,3,7],.001,.00006,.30,.045,.014,["litter","wild:fungus"],0x7c8175,{wet:.67}),
 animal("caterpillar","Leaf caterpillar","herbivore",[0,1,3],.0006,.00008,.48,.07,.025,["wild:forb","wild:shrub","wild:fern","plant"],0x82b22e,{wet:.50}),
 animal("aphid","Aphid","herbivore",[0,3,7],.0003,.0000005,.75,.10,.045,["wild:forb","wild:shrub","wild:meadowGrass","plant"],0x9dca71,{wet:.46}),
 animal("bee","Wild bee","pollinator",[0,3,7],.0004,.000035,.32,.055,.015,["wild:forb","wild:shrub"],0xe2aa2c,{pollinator:true,wet:.42,mobile:1,aerial:true}),
 animal("hoverfly","Hoverfly","pollinator",[0,3,4,7],.0003,.000015,.30,.07,.025,["wild:forb","wild:shrub"],0xf0bf35,{pollinator:true,mobile:1,aerial:true}),
 animal("spider","Web spider","predator",[0,1,3,7],.00015,.00002,.40,.045,.012,["wild:aphid","wild:hoverfly","wild:springtail","wild:caterpillar"],0x493a31,{mobile:1}),
 animal("beetle","Ground beetle","predator",[0,1,3,6],.0002,.000035,.30,.04,.012,["wild:caterpillar","wild:springtail","wild:isopod"],0x554739,{mobile:1}),
 animal("ladybird","Ladybird","predator",[0,3,7],.00016,.000008,.45,.07,.02,["wild:aphid"],0xcb4933,{mobile:1}),
 animal("daphnia","Water flea","grazer",[5,4],.00035,.00000006,.65,.085,.045,["algae"],0x7bc4b7,{aquatic:true,oxygen:.002}),
 animal("snail","Freshwater snail","grazer",[5,4],.0012,.0002,.25,.026,.012,["algae","wild:macrophyte","waterDetritus"],0x8f7763,{aquatic:true,oxygen:.001}),
 animal("mayfly","Mayfly nymph","detritivore",[5,3,4],.00045,.000013,.35,.055,.02,["waterDetritus","algae"],0xcaad6a,{aquatic:true,oxygen:.005}),
 animal("mosquito","Mosquito larva","detritivore",[4,5],.0002,.000001,.6,.09,.04,["waterDetritus","aquaticMicrobe","algae"],0x9f957d,{aquatic:true,oxygen:.001}),
 animal("dragonfly","Dragonfly nymph","predator",[5,4],.00017,.000025,.50,.06,.02,["wild:mosquito","wild:mayfly","wild:daphnia","prey"],0x386b7f,{aquatic:true,oxygen:.003,mobile:1}),
 animal("minnow","Small native minnow","predator",[5],.0015,.0012,.23,.035,.009,["wild:daphnia","wild:mayfly","wild:mosquito","prey"],0x91b6b9,{aquatic:true,oxygen:.005,mobile:1,height:.06,rare:.28}),
 animal("frog","Marsh frog","predator",[4,3,5],.0028,.003,.20,.025,.008,["wild:mosquito","wild:mayfly","wild:beetle","wild:hoverfly","prey"],0x638742,{amphibian:true,mobile:1,height:.06,rare:.15}),
 animal("vole","Field vole","herbivore",[0,2,1,7],.005,.006,.25,.045,.008,["wild:meadowGrass","wild:dryGrass","wild:forb","wild:shrub","pantry","plant"],0x82715c,{mobile:1,height:.05,rare:.025}),
 animal("shrew","Shrew","predator",[1,0,3],.0026,.0026,.35,.075,.018,["wild:worm","wild:isopod","wild:beetle","wild:caterpillar"],0x64534b,{mobile:1,height:.035,rare:.018}),
 animal("mouse","House mouse","omnivore",[7,8],.005,.005,.32,.055,.012,["pantry","litter","wild:forb","wild:aphid"],0x8e7c70,{mobile:1,height:.035,rare:.04}),
 animal("songbird","Insectivorous songbird","predator",[1,0,3,7],.003,.003,.26,.055,.012,["wild:caterpillar","wild:beetle","wild:aphid","wild:spider","wild:hoverfly","wild:mosquitoAdult","wild:dragonflyAdult"],0x764e39,{mobile:1,height:.09,rare:.017,aerial:true}),
 animal("tadpole","Marsh frog · tadpole","grazer",[4,5,3],.0004,.00006,.36,.045,.02,["algae","waterDetritus","wild:macrophyte"],0x617c49,{aquatic:true,oxygen:.002,lifeOf:"frog",rare:.4}),
 animal("mosquitoAdult","Mosquito · adult","nectar feeder",[3,4,5,7],.00008,.0000005,.24,.085,.08,["wild:forb","wild:shrub"],0x887b68,{lifeOf:"mosquito",mobile:1,rare:.15,wet:.65,aerial:true}),
 animal("dragonflyAdult","Dragonfly · adult","predator",[3,4,5],.00012,.000014,.36,.055,.025,["wild:mosquitoAdult","wild:hoverfly","wild:bee"],0x429b99,{lifeOf:"dragonfly",mobile:1,rare:.15,height:.025,aerial:true})
].map((v,i)=>Object.freeze({...v,index:i,hab:Object.freeze(v.hab),food:Object.freeze(v.food)})));
const LIFE_LINKS=Object.freeze({tadpole:["frog",.06],frog:["tadpole",.02],mosquito:["mosquitoAdult",.18],mosquitoAdult:["mosquito",.08],dragonfly:["dragonflyAdult",.045],dragonflyAdult:["dragonfly",.025]});
const byId=new Map(TAXA.map(v=>[v.id,v])),W=WILD_SUFFIX.map(s=>"wild"+s),S=WILD_SUFFIX.map(s=>"wildSeed"+s),hash=(a,b)=>{let v=Math.imul(a+113,0x45d9f3b)^Math.imul(b+17,0x119de1f3);v=Math.imul(v^(v>>>16),0x45d9f3b);return ((v^(v>>>16))>>>0)/4294967296;};
const add=(o,k,v)=>{o[k]=(o[k]??0)+v;};
const sumMass=s=>s[0]+s[1]+s[2]+s[3];
export function createRegionalDiversity({columns,schema,terrain,enabled=true,maxCohorts=14000}){
 const f=columns.ledger.fields,k=Object.fromEntries(schema.map((v,i)=>[v.name,i])),n=terrain.count,batch=createFluxBatch(schema.length,4096,32768);
 const records=[],seedBank=[],byCell=new Map(),keys=[],vals=[],used=new Map(),changed=new Set(),landPlants=new Float64Array(n),waterPlants=new Float64Array(n),landWeight=new Float64Array(n),grassShoot=new Float64Array(n),waterWeight=new Float64Array(n),soilEngineers=new Float64Array(n),human=new Float32Array(n);
 const flux=Object.create(null),backgroundTaken=new Map();let nextId=1,elapsed=0,seasonNow=null,pollination=0,mutualism=0,pantryLoss=0,seeded=false,imports=0,seedGerminated=0,seedDecayed=0;
 function stock(C,T,t,i){const s=[C,1.5*C,C/(t.role==="plant"?25:12),C/(t.role==="plant"?200:110),J*C,1.5*C*CP*T,0];s[6]=potential(s,t,i);return s;}
 function potential(s,t,i){return G*sumMass(s)*(terrain.elevation[i]+t.height);}
 function seedPotential(s,i){return G*sumMass(s)*terrain.elevation[i];}
 // C allocation describes the real existing tissue inventory, not a second
 // carbon stock. A cohort owns leaf/shoot, roots and nonstructural reserves.
 // All water, N/P and energy still live in its extensive audited tissue pool.
 function organs(t,C){if(t.role!=="plant")return undefined;const root=t.id==="moss"?.06:t.aquatic?.30:t.id==="shrub"?.45:t.id==="dryGrass"?.52:.42,reserve=.18*C;return {root:root*C,reserve,shoot:Math.max(0,C-root*C-reserve)};}
 function fixOrgans(r){if(!r.organs)return;const o=r.organs,total=o.root+o.reserve+o.shoot,diff=r.s[0]-total;if(diff>=0)o.reserve+=diff;else{let rem=-diff;for(const key of ["reserve","shoot","root"]){const m=Math.min(rem,o[key]);o[key]-=m;rem-=m;}}}
 function growOrgans(r,C,q,season){if(!r.organs)return;const root=clamp(.31+.23*(1-q),.20,.6),reserve=season==="autumn"?.35:.22,shoot=1-root-reserve;r.organs.root+=C*root;r.organs.reserve+=C*reserve;r.organs.shoot+=C*Math.max(0,shoot);fixOrgans(r);}
 function reduceOrgans(r,C,prefer=null){if(!r.organs)return;const o=r.organs;if(prefer){let left=C;for(const key of prefer){const m=Math.min(o[key],left);o[key]-=m;left-=m;}}else{const tot=o.root+o.reserve+o.shoot,ratio=tot?clamp(1-C/tot):0;for(const key of ["root","reserve","shoot"])o[key]*=ratio;}fixOrgans(r);}
 const surfaceDepth=i=>f.surfaceWater[i]/1000,totalDepth=i=>(f.surfaceWater[i]+f.poolWater[i])/1000;
 function aqueous(t,i){const bottom=!!f.deepO2&&f.poolWater[i]>1&&(surfaceDepth(i)<.001||["snail","mayfly","macrophyte"].includes(t.id));return bottom?{deep:true,depth:f.poolWater[i]/1000,ox:"deepO2",co:"deepC",coO:"deepCO2O",N:"deepN",P:"deepP",water:"poolWater",heat:"poolH",medium:"pool"}:{deep:false,depth:surfaceDepth(i),ox:"waterO2",co:"waterC",coO:"waterCO2O",N:"waterN",P:"waterP",water:"surfaceWater",heat:"surfaceH",medium:"surface"};}
 function link(r){let a=byCell.get(r.cell);if(!a)byCell.set(r.cell,a=[]);a.push(r);}
 function reindex(){byCell.clear();landPlants.fill(0);waterPlants.fill(0);landWeight.fill(0);grassShoot.fill(0);waterWeight.fill(0);soilEngineers.fill(0);for(const r of records){if(r.s[0]<=0)continue;link(r);const t=TAXA[r.tax];if(t.id==="worm")soilEngineers[r.cell]+=r.s[0];if(t.role==="plant"){const shoot=r.organs?.shoot??r.s[0];if(["meadowGrass","dryGrass","sedge"].includes(t.id))grassShoot[r.cell]+=shoot;(t.aquatic?waterPlants:landPlants)[r.cell]+=shoot;(t.aquatic?waterWeight:landWeight)[r.cell]+=shoot*t.light;}}}
 function remember(from,to,m){if(m>0){const key=from+">"+to;flux[key]=(flux[key]??0)+m;}}
 function available(name,i){return Math.max(0,f[name][i]-(used.get(name+":"+i)??0));}
 function submit(i,o){
  keys.length=vals.length=0;let a=1;for(const name in o){const q=o[name];if(q<0&&schema[k[name]].nonnegative!==false)a=Math.min(a,available(name,i)/-q);}
  if(!(a>0))return 0;for(const name in o){const q=o[name]*a;if(!q)continue;keys.push(k[name]);vals.push(q);if(q<0&&schema[k[name]].nonnegative!==false){const key=name+":"+i;used.set(key,(used.get(key)??0)-q);}}
  if(keys.length){batch.add(i,i,keys,vals);changed.add(i);}return a;
 }
 function commit({gravity=true,air=true}={}){
  const cells=[...changed];if(batch.view().size){const factors=columns.ledger.stepBatch(batch);for(const i of cells)if(factors[i]<1-1e-9)throw Error("Wild cohort proposal overdraw "+i);}
  batch.reset();used.clear();changed.clear();
  if(gravity&&cells.length){columns.gravity?.reconcile({heat:"surfaceH",only:["plant","litter","root","surface","pool","mineral","aquatic","microbe"],cells});if(air)columns.gravity?.reconcile({heat:"airH",only:["air"],cells});columns.equilibrate(cells);}return cells;
 }
 function introduce(id,i,C,trait=0){
  const t=byId.get(id);if(!t||!Number.isSafeInteger(i)||i<0||i>=n||!Number.isFinite(C)||C<=0||![-1,0,1].includes(trait))throw Error("Invalid wild introduction");
  const r={id:nextId++,tax:t.index,cell:i,trait:trait||1,s:stock(C,t.aquatic?columns.local("surface",i).T:columns.airTemp(i),t,i),...(t.role==="plant"?{organs:organs(t,C)}:{})};
  records.push(r);batch.add(BOUNDARY,i,W.map(name=>k[name]),r.s,"wild-finite-introduction:"+id);imports+=C;
  if(!seeded){columns.ledger.stepBatch(batch);batch.reset();reindex();}return r;
 }
 function seed(){
  if(seeded||!enabled)return;seeded=true;const seed=terrain.seed??12138;
  // Shared sampling sites connect producers and consumers. Coarse spacing is
  // population representation only: every actual flux is assigned to a 1 m cell.
  for(let i=0;i<n;i++){
   const grid=terrain.cellGrid[i],x=grid%terrain.width,z=Math.floor(grid/terrain.width),hab=terrain.habitat[i],wet=hab===4||hab===5||hab===3,stride=wet?5:11;
   if(x%stride!==Math.floor(stride/2)||z%stride!==Math.floor(stride/2))continue;
   for(const t of TAXA){if(!t.hab.includes(hab)||hash(i+seed,t.index)> (t.rare??(t.role==="plant"?.72:t.aquatic?.65:.45)))continue;
    if(t.aquatic&&totalDepth(i)<.015)continue;
    const C=t.seed*(.7+.6*hash(i,t.index+seed));introduce(t.id,i,C,hash(i,t.index+99)>.5?1:-1);
   }
  }
  for(let j=0;j<(terrain.buildings??[]).length;j+=3)introduce("mouse",terrain.buildings[j].cell,.005,1);
  // Sparse samples can miss a rare niche on small test terrains; do not create
  // a taxon in unsuitable habitat merely to make the inventory look complete.
  if(batch.view().size)columns.ledger.stepBatch(batch);batch.reset();reindex();
 }
 function suitable(t,i,trait=0){
  const hab=terrain.habitat[i],layer=aqueous(t,i),T=t.aquatic?columns.local(layer.medium,i).T:columns.airTemp(i),water=totalDepth(i),moist=clamp(f.rootWater[i]/Math.max(1,.6*terrain.porosity[i]*1000)),temp=clamp((T+5)/15)*clamp((42-T)/13);
  if(!t.hab.includes(hab))return 0;
  if(t.aquatic)return temp*clamp(water/.045)*clamp(f[layer.ox][i]/Math.max(.001,layer.depth)/(t.oxygen??.001))*clamp(1-(f.surfaceIce[i]+f.poolIce[i])/Math.max(1,f.surfaceIce[i]+f.poolIce[i]+f.surfaceWater[i]+f.poolWater[i]));
  const optimum=clamp(t.wet+.09*trait,.08,1),wet=clamp(1-Math.abs(moist-optimum)/(t.flood?.95:.65)),flood=t.flood||t.amphibian||t.aerial?1:clamp(1-water/.12);
  const disturbance=t.soil||t.role==="plant"?1-.12*human[i]:1-.65*human[i];
  const rootAeration=clamp((1-moist)*1.8+clamp(f.soilO2[i]/.008)*.35);return temp*wet*flood*Math.max(.05,disturbance)*(t.soil?(.12+.88*rootAeration):1);
 }
 function photo(dt){
  if(!enabled||!records.length)return;
  for(const r of records){const t=TAXA[r.tax],i=r.cell,C=r.s[0];if(t.role!=="plant"||C<=0)continue;
    const shoot=r.organs?.shoot??C,root=r.organs?.root??C,aquatic=t.aquatic,rad=aquatic?"aquaticRadiation":"leafRadiation",actual=available(rad,i),total=aquatic?waterWeight[i]:landWeight[i],background=aquatic?f.algaeC[i]:columns.bio.aboveground(i),share=shoot*t.light/(Math.max(1e-12,total+background)),light=Math.min(actual,f[rad][i]*clamp(share)),quality=suitable(t,i,r.trait)*clamp(root/Math.max(1e-12,C*.14))*(aquatic?1:t.shade?clamp(1-background*.035,.60,1):clamp(1-background*.17,.08,1));
    if(light<=0||quality<=0)continue;
    const layer=aqueous(t,i),co=aquatic?layer.co:"co2C",coO=aquatic?layer.coO:"co2O",oxygen=aquatic?layer.ox:"o2",N=aquatic?layer.N:"mineralN",P=aquatic?layer.P:"mineralP",water=aquatic?layer.water:"rootWater",heat=aquatic?layer.heat:"rootH",T=columns.local(aquatic?layer.medium:"root",i).T,trans=aquatic?0:150*(1+.25*Math.max(0,r.trait)),vpd=aquatic?Infinity:Math.max(0,saturationKg(columns.airTemp(i),columns.airVolume)-f.vapor[i]),vaporEnergy=trans*(LV+(CV-CP)*T);
    const cap=t.seed*(t.aquatic?8:18),room=clamp(1-C/cap),deep=aquatic?0:clamp((t.id==="shrub"?.42:t.id==="dryGrass"?.25:t.id==="fern"?.18:t.id==="moss"?0:.08)*root/Math.max(.0001,C*.45))*clamp(f.vadoseWater[i]/10),rootShare=1-deep;
    const m=Math.min(C*rate(t.g*quality*room,dt),light*.045/J,light/(J+vaporEnergy),available(co,i),available(coO,i)/OX,available(N,i)*25,available(P,i)*200,available(water,i)/((1.5+trans)*rootShare),deep>0?available("vadoseWater",i)/((1.5+trans)*deep):Infinity,trans?vpd/trans:Infinity);
    if(!(m>0))continue;
    const d=[m,1.5*m,m/25,m/200,J*m,1.5*m*CP*T,0];d[6]=potential(d,t,i);
    const o={[rad]:-light,[co]:-m,[coO]:-m*OX,[oxygen]:m*OX,[N]:-d[2],[P]:-d[3],[water]:-m*(1.5+trans)*rootShare,[heat]:-m*(1.5+trans)*rootShare*CP*T};if(deep){o.vadoseWater=-m*(1.5+trans)*deep;o.vadoseH=-m*(1.5+trans)*deep*CP*columns.local("vadose",i).T;}
    if(trans){o.vapor=m*trans;o.airH=m*trans*(LV+CV*T);}
    for(let j=0;j<W.length;j++)add(o,W[j],d[j]);let energy=0;for(const name in o)if(schema[k[name]].group==="energy")energy+=o[name];add(o,heat,-energy);
    const a=submit(i,o);for(let j=0;j<W.length;j++)r.s[j]+=d[j]*a;growOrgans(r,m*a,quality,seasonNow);
  }
  // Called within the column's air snapshot/restore, so let that engine
  // account gas momentum. The wild component accounts exact gravitation.
  commit({air:false});reindex();
 }
 function consume(r,source,amount,eff,frozen=null){
  const t=TAXA[r.tax],i=r.cell,wild=typeof source!=="string",other=wild?TAXA[source.tax]:null,src=wild?(frozen??source.s):WILD_SUFFIX.slice(0,6).map(s=>f[source+s][i]);
  if(!wild&&source==="pantry")src[5]*=src[1]/Math.max(1e-12,src[1]+f.pantryWater[i]);
  if(!wild)src.push(source==="pantry"?f.pantryG[i]*(src[0]+src[1]+src[2]+src[3])/Math.max(1e-12,src[0]+src[1]+src[2]+src[3]+f.pantryWater[i]):source.startsWith("tree")?(f[source+"G"]?.[i]??0):0);
  const C=src[0],m=Math.min(amount,C,wild?C:available(source+"C",i));if(!(m>0))return 0;
  const d=src.map(v=>v*m/C),gain=d.map(v=>v*eff);gain[6]=potential(gain,t,i);
  const litter=t.aquatic?"waterDetritus":"litter",o={};
  for(let j=0;j<6;j++){add(o,wild?W[j]:source+WILD_SUFFIX[j],-d[j]);add(o,W[j],gain[j]);add(o,litter+WILD_SUFFIX[j],d[j]-gain[j]);}
  if(wild)add(o,"wildG",-d[6]);else if(source==="pantry"||source.startsWith("tree"))add(o,source+"G",-d[6]);
  add(o,"wildG",gain[6]);add(o,"surfaceH",d[6]-gain[6]);
  const a=submit(i,o);for(let j=0;j<7;j++){if(wild)source.s[j]-=d[j]*a;r.s[j]+=gain[j]*a;}if(wild&&source.organs)reduceOrgans(source,d[0]*a,t.myco?["reserve","shoot","root"]:["shoot","reserve","root"]);
  const eaten=m*a;if(eaten>0){remember(wild?other.id:source,t.id,eaten);if(source==="pantry")pantryLoss+=eaten;if(source==="plant"){const z=backgroundTaken.get(i)??{total:0,reserve:0};z.total+=eaten;if(t.myco)z.reserve+=eaten;backgroundTaken.set(i,z);}if(t.pollinator&&wild&&other.flower)pollination+=eaten;}
  return eaten;
 }
 function die(r,fraction,prefer=null){
  const i=r.cell,t=TAXA[r.tax],p=t.aquatic?"waterDetritus":"litter",d=r.s.map(v=>v*clamp(fraction)),o={};
  for(let j=0;j<6;j++){o[W[j]]=-d[j];o[p+WILD_SUFFIX[j]]=d[j];}o.wildG=-d[6];o.surfaceH=d[6];const a=submit(i,o);for(let j=0;j<7;j++)r.s[j]-=d[j]*a;reduceOrgans(r,d[0]*a,prefer);remember(t.id,p,d[0]*a);
 }
 function respire(r,dt,quality,extra=0){
  const t=TAXA[r.tax],i=r.cell,C=r.s[0];if(C<=0)return 0;
  const aquatic=t.aquatic,soil=t.soil,layer=aqueous(t,i),T=aquatic?columns.local(layer.medium,i).T:columns.airTemp(i),ox=aquatic?layer.ox:soil?"soilO2":"o2",co=aquatic?layer.co:soil?"soilDIC":"co2C",coO=aquatic?layer.coO:soil?"soilCO2O":"co2O",N=aquatic?layer.N:"mineralN",P=aquatic?layer.P:"mineralP",water=aquatic?layer.water:"rootWater",heat=aquatic?layer.heat:soil?"rootH":"airH";
  const dormancy=r.organs&&seasonNow==="winter"?.32:1,requested=Math.min(C,C*rate(t.r*dormancy*Math.pow(2,clamp((T-18)/10,-3,3))*(.3+.7*quality),dt)+extra),rootDemand=r.organs&&!aquatic?requested*clamp(r.organs.root/Math.max(1e-12,C)):0,rootActual=Math.min(rootDemand,available("soilO2",i)/OX),airActual=Math.min(requested-rootDemand,available(ox,i)/OX),m=airActual+rootActual;if(!(m>0))return 0;
  const d=r.s.map(q=>q*m/C),o={[co]:airActual,[coO]:airActual*OX,[ox]:-airActual*OX,[water]:d[1],[N]:d[2],[P]:d[3],[heat]:(d[4]+d[5]+d[6])*airActual/m};if(rootActual){add(o,"soilDIC",rootActual);add(o,"soilCO2O",rootActual*OX);add(o,"soilO2",-rootActual*OX);add(o,"rootH",(d[4]+d[5]+d[6])*rootActual/m);}for(let j=0;j<7;j++)o[W[j]]=-d[j];
  const a=submit(i,o);for(let j=0;j<7;j++)r.s[j]-=d[j]*a;reduceOrgans(r,m*a,["reserve","shoot","root"]);return m*a;
 }
 function foodPhase(dt){
  // Freeze every cohort at the start of feeding. Requests are accumulated
  // over all consumers and a shared donor limit is applied proportionally.
  // Freshly assimilated tissue is never eligible as prey in this same phase.
  const snapshot=new Map(records.map(r=>[r.id,[...r.s]])),requests=[],demand=new Map(),fed=new Set();
  for(const r of records){
   const t=TAXA[r.tax],i=r.cell,C=snapshot.get(r.id)[0];if(!t.food.length||C<=0)continue;
   const qual=suitable(t,i,r.trait),cap=t.seed*(t.rare?7:18),hunger=clamp(1-C/cap),goal=C*rate(t.g*(t.aquatic?qual:.2+.8*qual)*(.25+.75*hunger),dt),eff=t.role==="predator"?.58:t.pollinator?.64:t.soil?.38:.43;
   const options=[];
   for(const name of t.food){if(name.startsWith("wild:")){const prey=byId.get(name.slice(5));for(const p of byCell.get(i)??[])if(p!==r&&p.tax===prey?.index&&snapshot.get(p.id)[0]>0){const access=p.organs?(t.myco?p.organs.reserve:p.organs.shoot):snapshot.get(p.id)[0];if(access>0)options.push({source:p,C:access,cap:snapshot.get(p.id)[0],key:"wild:"+p.id});}}
    else {const cap=f[name+"C"]?.[i]??0;if(cap>0){const access=name==="pantry"?(human[i]>.05?.15:.65):name==="plant"?.10:name==="treeReserve"?.025:1,tissue=name==="plant"?(t.myco?columns.bio.allocation(i).reserve:columns.bio.aboveground(i)):cap;options.push({source:name,C:tissue*access,cap,key:name+":"+i});}}}
   const total=options.reduce((a,b)=>a+b.C,0);if(total<=0)continue;const requested=goal*total/(total+Math.max(1e-8,C*.04));
   for(const q of options){const eat=Math.min(q.C*.18,requested*q.C/total);if(eat<=0)continue;requests.push({r,eff,q,eat});demand.set(q.key,(demand.get(q.key)??0)+eat);}
  }
  for(const {r,eff,q,eat} of requests){const allocated=eat*Math.min(1,q.cap/demand.get(q.key)),m=consume(r,q.source,allocated,eff,typeof q.source==="string"?null:snapshot.get(q.source.id));if(m>0)fed.add(r.id);}
  commit();columns.bio.removeCanopyBatch([...backgroundTaken].map(([i,z])=>[i,z.total,z.reserve]));backgroundTaken.clear();reindex();
  // Mycorrhizal trade: carbon feeding above funds mineral nutrient return
  // only while a live plant shares the patch. No synthetic N or P input.
  for(const r of records){const t=TAXA[r.tax],i=r.cell;if(!t.myco||!fed.has(r.id))continue;
   const plant=(byCell.get(i)??[]).find(p=>TAXA[p.tax].role==="plant"&&p.s[0]>0);
   if(plant||f.treeRootC[i]>0&&f.treeReserveC[i]>0){const dn=r.s[2]*rate(.12,dt),dp=r.s[3]*rate(.09,dt);if(dn+dp>0){const dg=G*(dn+dp)*(terrain.elevation[i]+t.height),o={wildN:-dn,mineralN:dn,wildP:-dp,mineralP:dp,wildG:-dg,rootH:dg};const a=submit(i,o);r.s[2]-=dn*a;r.s[3]-=dp*a;r.s[6]-=dg*a;mutualism+=(dn+dp)*a;}}
  }
  commit();
 }
 function neighbors(i){const g=terrain.cellGrid[i],w=terrain.width,x=g%w,y=Math.floor(g/w),out=[];for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const a=x+dx,b=y+dy;if(a<0||a>=w||b<0||b>=terrain.height)continue;const j=terrain.graph.ids[b*w+a];if(j>=0)out.push(j);}return out;}
 function lifePhase(dt){
  // Metamorphosis / reproduction occurs at real wet cells, transferring
  // biomass rather than creating a second organism from the same reserves.
  const snapshot=records.map(r=>({r,C:r.s[0]})),cells=[...byCell.keys()];columns.airMechanics?.snapshot(cells);
  for(const entry of snapshot){const parent=entry.r;
   const t=TAXA[parent.tax],edge=LIFE_LINKS[t.id];if(!edge||parent.s[0]<=0)continue;
   const [destId,p]=edge,target=byId.get(destId),i=parent.cell,depth=totalDepth(i);
   if(depth<.025||!target.hab.includes(terrain.habitat[i])||columns.airTemp(i)<10)continue;
   const q=suitable(t,i,parent.trait),fraction=rate(p*q,dt)*Math.min(1,entry.C/parent.s[0]);if(fraction<=0)continue;
   let child=(byCell.get(i)??[]).find(r=>r.tax===target.index&&r.trait===parent.trait);
   if(!child&&records.length>=maxCohorts)continue;
   const initial=parent.s.map(x=>x*fraction),dg0=potential(initial,target,i)-initial[6],ox=t.aquatic?aqueous(t,i).ox:"o2";
   if(dg0>0){const cost=dg0/J;if(available(ox,i)<cost*OX||parent.s[0]<cost+initial[0])continue;respire(parent,0,1,cost);}
   const s=parent.s.map(x=>x*fraction),dg=potential(s,target,i)-s[6];if(!child){child={id:nextId++,tax:target.index,cell:i,trait:parent.trait,s:new Array(7).fill(0)};records.push(child);link(child);}
   // Identical cell means C/W/N/P/chemical/sensible stock cancels in the
   // aggregate. A change in represented body height still exchanges energy.
   const a=submit(i,{wildG:dg,surfaceH:-dg});for(let j=0;j<7;j++){parent.s[j]-=s[j]*a;child.s[j]+=s[j]*a;}child.s[6]+=dg*a;remember(t.id,target.id+":life-stage",s[0]*a);
  }
  commit({air:false});columns.airMechanics?.massExchange({cells});columns.gravity?.reconcile({heat:"airH",only:["air"],cells});reindex();
 }
 function dispersal(dt){
  if(records.length+seedBank.length>=maxCohorts)return;const moves=[];const cells=[...byCell.keys()];columns.airMechanics?.snapshot(cells);
  // Population spread conserves parent tissue. Ecotype variation appears
  // only in descendants (rare deterministic mutation, antagonistic wet/dry
  // optimum versus transpiration). No insta-adaptation or extinct revival.
  for(const r of records){const t=TAXA[r.tax],i=r.cell,C=r.s[0];if(C<t.seed*.9||records.length+seedBank.length+moves.length>=maxCohorts)continue;
   const qual=suitable(t,i,r.trait),dests=neighbors(i).filter(j=>t.hab.includes(terrain.habitat[j])&&terrain.elevation[j]<=terrain.elevation[i]+.25&&!(byCell.get(j)??[]).some(x=>x.tax===r.tax)&&!seedBank.some(x=>x.cell===j&&x.tax===r.tax));
   if(!dests.length)continue;dests.sort((a,b)=>suitable(t,b,r.trait)-suitable(t,a,r.trait)||a-b);const j=dests[0];if(suitable(t,j,r.trait)<.15)continue;
   let spread=t.role==="plant"?.025:t.mobile?.12:.018;const poll=t.flower?(byCell.get(i)??[]).filter(q=>TAXA[q.tax].pollinator).reduce((a,q)=>a+q.s[0],0):0;if(t.flower)spread*=.12+.88*clamp(poll/.0002);
   const fraction=Math.min(rate(spread*qual,dt),r.organs?r.organs.reserve/Math.max(1e-12,C):1),m=C*fraction;if(m<t.seed*.025)continue;
   // A propagule cohort is funded entirely by parent biomass. Uphill motion
   // is permitted only if a separately paid metabolic work debit covers it.
   const initial=r.s.map(x=>x*fraction),dg=(t.role==="plant"?seedPotential(initial,j):potential(initial,t,j))-initial[6],oxygen=t.aquatic?aqueous(t,i).ox:t.soil?"soilO2":"o2";
   if(dg>0){const cost=dg/J;if(available(oxygen,i)<cost*OX||r.s[0]<cost+m)continue;respire(r,0,1,cost);}
   moves.push({r,j,fraction});
  }
  commit({air:false});columns.airMechanics?.massExchange({cells});columns.gravity?.reconcile({heat:"airH",only:["air"],cells});
  const seedMoves=[];for(const {r,j,fraction} of moves){const t=TAXA[r.tax],s=r.s.map(v=>v*fraction);if(s[0]<=0)continue;const i=r.cell,dg=potential(s,t,j)-s[6];if(records.length+seedBank.length>=maxCohorts)break;
   const trait=hash(r.id,Math.floor(elapsed/DAY)+j)>.975?-r.trait:r.trait;
   if(t.role==="plant"){const packet=s.slice(),g=seedPotential(packet,i),o={};for(let a=0;a<7;a++){o[W[a]]=-s[a];o[S[a]]=a===6?g:s[a];}o.surfaceH=s[6]-g;const a=submit(i,o);if(a<=0)continue;for(let k=0;k<7;k++){r.s[k]-=s[k]*a;packet[k]=(k===6?g:s[k])*a;}reduceOrgans(r,s[0]*a,["reserve","shoot","root"]);seedMoves.push({i,j,t,packet,trait});remember(t.id,t.id+":dispersal",packet[0]);continue;}
   batch.add(i,j,W.map(name=>k[name]),s);changed.add(i);changed.add(j);
   for(let a=0;a<7;a++)r.s[a]-=s[a];s[6]+=dg;
   const q={wildG:dg,surfaceH:-dg};const idx=[k.wildG,k.surfaceH],v=[dg,-dg];if(dg)batch.add(j,j,idx,v);
   const child={id:nextId++,tax:r.tax,cell:j,trait,s};records.push(child);remember(t.id,t.id+":dispersal",s[0]);
  }
  commit();for(const q of seedMoves){const {i,j,t,packet,trait}=q;batch.add(i,j,S.map(name=>k[name]),packet);changed.add(i);changed.add(j);const g=seedPotential(packet,j)-packet[6];if(g)batch.add(j,j,[k.wildSeedG,k.surfaceH],[g,-g]);packet[6]+=g;seedBank.push({tax:t.index,cell:j,trait,age:0,s:packet});}commit();reindex();
 }
 function advanceSeedBank(dt,forcing){const season=forcing?.calendar?.season;
  for(let j=seedBank.length-1;j>=0;j--){const r=seedBank[j],t=TAXA[r.tax],i=r.cell;r.age+=dt;const T=t.aquatic?columns.local("surface",i).T:columns.local("root",i).T,q=suitable(t,i,r.trait),decay=rate(.001+.01*(1-q),dt),d=r.s.map(x=>x*decay),litter=t.aquatic?"waterDetritus":"litter",o={};
   for(let k=0;k<6;k++){o[S[k]]=-d[k];o[litter+WILD_SUFFIX[k]]=d[k];}o.wildSeedG=-d[6];o.surfaceH=d[6];const a=submit(i,o);for(let k=0;k<7;k++)r.s[k]-=d[k]*a;seedDecayed+=d[0]*a;
   if(r.s[0]<1e-11){const d=r.s.slice(),z={};for(let k=0;k<6;k++){z[S[k]]=-d[k];z[litter+WILD_SUFFIX[k]]=d[k];}z.wildSeedG=-d[6];z.surfaceH=d[6];const b=submit(i,z);for(let k=0;k<7;k++)r.s[k]-=d[k]*b;seedDecayed+=d[0]*b;if(r.s.every(x=>x===0))seedBank.splice(j,1);}
   if(r.age<DAY||T<6||T>34||season==="winter"||q<.18||r.s[0]<t.seed*.002||(byCell.get(i)??[]).some(x=>x.tax===r.tax))continue;
   const m=r.s.slice(),g=potential(m,t,i),z={};for(let k=0;k<7;k++){z[S[k]]=-m[k];z[W[k]]=k===6?g:m[k];}z.surfaceH=m[6]-g;const b=submit(i,z);if(!(b>0))continue;for(let k=0;k<7;k++)r.s[k]-=m[k]*b;m[6]=g;const child={id:nextId++,tax:r.tax,cell:i,trait:r.trait,s:m.map(x=>x*b),organs:organs(t,m[0]*b)};records.push(child);link(child);if(r.s.every(x=>x===0))seedBank.splice(j,1);seedGerminated+=m[0]*b;remember(t.id+":seed-bank",t.id,m[0]*b);
  }commit();reindex();
 }
 const edible=new Set(["tadpole","meadowGrass","dryGrass","forb","sedge","macrophyte","worm","snail","mayfly","mosquito","daphnia","caterpillar"]);
 function duckFood(i){let best=null,score=0;for(const r of byCell.get(i)??[]){const t=TAXA[r.tax],v=r.s[0]*(t.role==="plant"?1:8);if(edible.has(t.id)&&r.s[0]>1e-7&&v>score){best=r;score=v;}}return best;}
 function duckTake(r,fraction){if(!r||fraction<0||fraction>1)throw Error("Invalid duck bite");const amount=r.s[0]*fraction;for(let j=0;j<7;j++)r.s[j]*=1-fraction;reduceOrgans(r,amount,["shoot","reserve","root"]);remember(TAXA[r.tax].id,"duck",amount);reindex();}
 function step(dt,people=[],forcing={}){
  if(!enabled)return;
  elapsed+=dt;seasonNow=forcing?.calendar?.season??seasonNow;human.fill(0);for(const a of people)if(a.kind==="resident"&&a.alive){human[a.cell]=1;for(const j of neighbors(a.cell))human[j]=Math.max(human[j],.4);}
  const cells=[...byCell.keys()];columns.airMechanics?.snapshot(cells);
  foodPhase(dt);
  for(const r of records){const t=TAXA[r.tax],q=suitable(t,r.cell,r.trait);respire(r,dt,q);if(r.organs){const o=r.organs,C=r.s[0],cold=columns.airTemp(r.cell);if(!t.aquatic&&t.id!=="moss"&&(seasonNow==="winter"||cold<0)){const loss=Math.min(o.shoot,o.shoot*rate(t.id==="shrub"?.022:.065,dt));die(r,loss/Math.max(1e-12,C),["shoot","reserve","root"]);}else if(q>.2&&o.shoot<C*.42&&o.reserve>0){const flush=Math.min(C*.42-o.shoot,o.reserve*rate(.11*q,dt));o.reserve-=flush;o.shoot+=flush;fixOrgans(r);}}const crowd=clamp(r.s[0]/(t.seed*18)-1,0,8),water=totalDepth(r.cell),layer=aqueous(t,r.cell),oxygen=f[layer.ox][r.cell]/Math.max(.001,layer.depth),desiccation=t.aquatic?clamp(1-water/(t.id==="minnow"?.035:.013))*(t.id==="minnow"?5:t.id==="snail"?.25:t.role==="plant"?.55:1.4):0,hypoxia=t.aquatic?clamp(1-oxygen/(t.oxygen??.001))*.3:0,stress=(1-q)*t.m*3+crowd*t.m+desiccation+hypoxia;die(r,rate(t.m+stress,dt));if(r.s[0]>0&&r.s[0]<(t.role==="plant"?t.seed*.0001:Math.max(1e-10,t.mass*.05)))die(r,1);}
  commit({air:false});columns.airMechanics?.massExchange({cells});columns.gravity?.reconcile({heat:"airH",only:["air"],cells});
  // Dispersal is a daily-scale event with an explicit carried interval,
  // preventing an artificial threshold that would stop propagation at 60 s.
  const prev=elapsed-dt;if(Math.floor(prev/DAY)!==Math.floor(elapsed/DAY)){const d=Math.floor(elapsed/DAY)*DAY-Math.floor(prev/DAY)*DAY;lifePhase(d);advanceSeedBank(d,forcing);dispersal(d);}
  for(let i=records.length-1;i>=0;i--)if(records[i].s[0]===0&&records[i].s.every(x=>x===0))records.splice(i,1);reindex();
 }
 function audit(){
  const expected=new Map(),expectedSeed=new Map();let maxRecordError=0,gravityError=0,organError=0;for(const r of records){if(r.organs)organError=Math.max(organError,Math.abs(r.s[0]-r.organs.root-r.organs.reserve-r.organs.shoot));const a=expected.get(r.cell)??new Float64Array(7);for(let j=0;j<7;j++)a[j]+=r.s[j];expected.set(r.cell,a);gravityError=Math.max(gravityError,Math.abs(r.s[6]-potential(r.s,TAXA[r.tax],r.cell)));}
  for(const r of seedBank){const a=expectedSeed.get(r.cell)??new Float64Array(7);for(let j=0;j<7;j++)a[j]+=r.s[j];expectedSeed.set(r.cell,a);gravityError=Math.max(gravityError,Math.abs(r.s[6]-seedPotential(r.s,r.cell)));}for(let i=0;i<n;i++){const a=expected.get(i),b=expectedSeed.get(i);for(let j=0;j<7;j++)maxRecordError=Math.max(maxRecordError,Math.abs(f[W[j]][i]-(a?.[j]??0)),Math.abs(f[S[j]][i]-(b?.[j]??0)));}return {maxRecordError,gravityError,organError,cohorts:records.length,seedPackets:seedBank.length};
 }
 function summary(){
  const counts=TAXA.map(t=>({id:t.id,name:t.name,role:t.role,C:0,equivalent:0,cohorts:0,lifeOf:t.lifeOf??null,rootC:0,reserveC:0,shootC:0,habitats:[...t.hab]}));for(const r of records){const q=counts[r.tax],t=TAXA[r.tax];q.C+=r.s[0];q.equivalent+=r.s[0]/t.mass;q.cohorts++;if(r.organs){q.rootC+=r.organs.root;q.reserveC+=r.organs.reserve;q.shootC+=r.organs.shoot;}}
  return {seedPackets:seedBank.length,seedC:seedBank.reduce((a,r)=>a+r.s[0],0),seedGerminated,seedDecayed,taxa:counts,richness:new Set(counts.filter(q=>q.C>1e-8).map(q=>q.lifeOf??q.id)).size,lifeStages:counts.filter(q=>q.C>1e-8).length,pollination,mutualism,pantryLoss,imports,interactions:Object.entries(flux).map(([edge,C])=>({edge,C})).sort((a,b)=>b.C-a.C)};
 }
 function views(){const out=[];for(const r of records){const t=TAXA[r.tax];if(r.s[0]<t.mass*.05||t.soil||["springtail","aphid","mosquito","daphnia"].includes(t.id))continue;out.push({id:r.id,taxon:t.id,role:t.role,cell:r.cell,C:r.s[0],count:r.s[0]/t.mass,color:t.color,height:t.height,...(r.organs?{shootC:r.organs.shoot,rootC:r.organs.root,reserveC:r.organs.reserve}:{}),aquatic:!!t.aquatic,trait:r.trait});}return out;}
 function occupancy(){const out=new Float32Array(records.length*3);for(let i=0;i<records.length;i++){const r=records[i];out[i*3]=r.cell;out[i*3+1]=r.tax;out[i*3+2]=r.s[0];}return out;}
 function save(){return {version:3,seeded,nextId,elapsed,seasonNow,pollination,mutualism,pantryLoss,imports,seedGerminated,seedDecayed,seedBank:seedBank.map(r=>({...r,s:[...r.s]})),flux:{...flux},records:records.map(r=>({...r,s:[...r.s],...(r.organs?{organs:{...r.organs}}:{})}))};}
 function restore(s){if(!s||s.version!==3||!Array.isArray(s.records)||!Array.isArray(s.seedBank)||!Number.isSafeInteger(s.nextId)||s.nextId<1||!Number.isFinite(s.elapsed)||s.elapsed<0)throw Error("Invalid biodiversity checkpoint");records.length=0;seedBank.length=0;for(const r of s.seedBank){if(!TAXA[r.tax]||TAXA[r.tax].role!=="plant"||!Number.isSafeInteger(r.cell)||r.cell<0||r.cell>=n||![-1,1].includes(r.trait)||!Number.isFinite(r.age)||r.age<0||!Array.isArray(r.s)||r.s.length!==7||r.s.some((x,j)=>!Number.isFinite(x)||(j<5&&x<0)))throw Error("Invalid viable seed bank");seedBank.push({...r,s:[...r.s]});}const ids=new Set();for(const r of s.records){if(!Number.isSafeInteger(r.id)||ids.has(r.id)||!TAXA[r.tax]||!Number.isSafeInteger(r.cell)||r.cell<0||r.cell>=n||![-1,1].includes(r.trait)||!Array.isArray(r.s)||r.s.length!==7||r.s.some((x,j)=>!Number.isFinite(x)||(j<5&&x<0)))throw Error("Invalid species cohort");if(TAXA[r.tax].role==="plant"&&(!r.organs||["root","reserve","shoot"].some(k=>!Number.isFinite(r.organs[k])||r.organs[k]<0)||Math.abs(r.organs.root+r.organs.reserve+r.organs.shoot-r.s[0])>1e-9))throw Error("Invalid plant organs");ids.add(r.id);records.push({...r,s:[...r.s],...(r.organs?{organs:{...r.organs}}:{})});}nextId=s.nextId;elapsed=s.elapsed;seasonNow=s.seasonNow??null;if(seasonNow!==null&&!["spring","summer","autumn","winter"].includes(seasonNow))throw Error("Invalid ecological season");seeded=!!s.seeded;for(const x of ["pollination","mutualism","pantryLoss","imports","seedGerminated","seedDecayed"])if(!Number.isFinite(s[x])||s[x]<0)throw Error("Invalid biodiversity counters");pollination=s.pollination;mutualism=s.mutualism;pantryLoss=s.pantryLoss;imports=s.imports;seedGerminated=s.seedGerminated;seedDecayed=s.seedDecayed;for(const k of Object.keys(flux))delete flux[k];for(const [k,v] of Object.entries(s.flux??{})){if(!Number.isFinite(v)||v<0)throw Error("Invalid trophic flux");flux[k]=v;}reindex();const a=audit();if(a.maxRecordError>1e-7||a.gravityError>1e-7||a.organError>1e-9)throw Error("Species inventory differs from ledger");}
 function reconcileGeometry(){for(const [rs,fields,pot] of [[records,W,r=>potential(r.s,TAXA[r.tax],r.cell)],[seedBank,S,r=>seedPotential(r.s,r.cell)]])for(const r of rs){const dg=pot(r)-r.s[6];if(dg){const a=submit(r.cell,{[fields[6]]:dg,surfaceH:-dg});r.s[6]+=dg*a;}}commit();}
 function flushIntroductions(){if(batch.view().size)columns.ledger.stepBatch(batch);batch.reset();reindex();}
 return {seed,introduce,flushIntroductions,photo,step,audit,summary,views,occupancy,save,restore,landPlants,waterPlants,grassShoot,soilEngineers,duckFood,duckTake,records,seedBank,reconcileGeometry};
}
