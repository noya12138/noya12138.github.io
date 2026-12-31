import {advanceNutrient,HUMUS_TURNOVER_PER_YEAR} from "../js/island-litter.js";
import {WORLD} from "../js/island-core.js";
import test from "node:test";
import assert from "node:assert/strict";
import {soilNutrientProfile} from "../js/island-soil-nutrients.js";
import {soilProfileAt} from "../js/island-soil-profile.js";
import {createSoilChemistry,PN} from "../js/island-chemistry.js";
import {spreadGroundLife} from "../js/island-soil-life.js";
const near=(a,b,t=1e-10)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
const profile=p=>soilProfileAt(p,{treeSpecs:[[0,0,2]],trailZ:x=>3,pondFactor:p=>2.0+Math.abs(p[1])});
const fixture=(p=[0,0],wet=.50)=>({p,grassHabitat:1,soilTemp:20,moisture:wet,water:0,ice:0,snow:0,surfaceV:.03,soilV:.01,rootOxygen:.85,compaction:0,nMass:.005,grassShoot:.009,grassRoot:.004,grassN:.013/18,grassSeedC:0,grassSeedN:0,soilCarbon:.05,microbeC:.002,microbeN:.002/9,mossC:0,mossN:0,sun:.9,neighbors:[]});
const stub=()=>({phosphorus:()=>({total:0}),addPhosphate:()=>{}});
test("horizon thickness and actual dry soil mass determine initial finite C/N and P inventory",()=>{
 const forest=fixture(),path=fixture([0,3]);path.grassHabitat=.08;
 const a=soilNutrientProfile(forest,profile(forest.p)),b=soilNutrientProfile(path,profile(path.p));
 assert(a.humusC>b.humusC&&a.activeC>b.activeC&&a.mineralN>b.mineralN);
 for(const q of [a,b]){
  for(const v of Object.values(q))assert(Number.isFinite(v)&&v>=0);
  const mg=x=>x/q.dryMass*1e6;
  assert(q.dryMass>30&&q.dryMass<80);
  assert(mg(q.mineralN)>7&&mg(q.mineralN)<100);
  assert(mg(q.labileP)>3&&mg(q.labileP)<45);
  assert(mg(q.labileP+q.sorbedP+q.organicP+q.mineralP)>250&&mg(q.labileP+q.sorbedP+q.organicP+q.mineralP)<850);
  assert(q.humusN>0&&q.humusC>q.activeC&&q.pH>5.5&&q.pH<7.5);
 }
 console.log({forest:a,path:b});
});
test("available P declines with uptake, finite replenishment follows sorption disequilibrium and mineralization",()=>{
 const moist=fixture(),dry=fixture([1,0],.02),chem=createSoilChemistry([moist,dry],stub(),profile);chem.initialize();
 const initial=chem.stats().total;
 for(const c of [moist,dry]){const q=c.soilP;c.soilP=0;c.pSorbed+=q;assert.equal(chem.availableN(c),0);}
 for(let i=0;i<150;i++){chem.step(moist,.2);chem.step(dry,.2);}
 assert(moist.soilP>dry.soilP*2&&moist.soilP>0);
 const stock=chem.stats();near(stock.total,initial);near(stock.error,0);assert(stock.desorbed>0&&stock.mineralized>0&&stock.weathered>0);
 const n=chem.availableN(moist)*.6,p=PN*n,before=moist.pBiota;moist.nMass-=n;chem.uptake(moist,n);
 near(moist.pBiota,before+p);chem.turnover(moist,n);near(moist.pBiota,before);near(chem.stats().error,0);
 console.log({moistP:moist.soilP,dryP:dry.soilP,desorbed:stock.desorbed,mineralized:stock.mineralized});
});
test("seed dispersal physically transfers biotic P between cells, P conservation remains exact",()=>{
 const a=fixture(),b=fixture([.6,0]);b.grassShoot=b.grassRoot=b.grassN=0;
 a.i=a.j=0;b.i=1;b.j=0;a.neighbors=[b];a.windX=5;
 const chem=createSoilChemistry([a,b],stub(),profile);chem.initialize();
 const initial=chem.stats().total,dst=b.pBiota,source=a.pBiota;
 const hydro={depositN:(p,n)=>{const c=p===a.p?a:b;c.nMass+=n;chem.turnover(c,n);},transferBioticP:(from,to,n)=>chem.transferBioticP(from===a.p?a:b,to===a.p?a:b,n)};
 const carbon={deposit:(c,m)=>c.soilCarbon+=m};
 for(let i=0;i<400;i++)spreadGroundLife([a,b],.2,i,hydro,carbon,"summer");
 assert(b.grassSeedN>0);assert(b.pBiota>dst);assert(a.pBiota<source);near(chem.stats().total,initial);near(chem.stats().error,0);
 // A germinating seed changes form in place, and its P remains in that cell's biota.
 const seededP=b.pBiota;spreadGroundLife([a,b],.2,401,hydro,carbon,"spring");assert(b.grassShoot>0);assert(b.pBiota<=seededP);
});

test("actual seed/grass bite transfers bounded biotic P to animal and droppings",()=>{
 const a=fixture(),b=fixture([1,0]),chem=createSoilChemistry([a,b],stub(),profile);chem.initialize();
 const initial=chem.stats().total,old=a.pBiota,oldB=b.pOrganic,n=a.grassN*.15;
 const consumed=chem.consumeBioticP(a,n);assert(consumed>0);near(consumed,PN*n);near(a.pBiota,old-consumed);near(chem.stats().animalP,consumed);
 const excreted=chem.returnAnimalP(b,.20);near(excreted,consumed*.20);near(b.pOrganic,oldB+excreted);near(chem.stats().animalP,consumed-excreted);near(chem.stats().total,initial);near(chem.stats().error,0);
 chem.consumeBioticP(a,100);assert.equal(a.pBiota,0);near(chem.stats().error,0);
});

test("stable humus mineralization is annual and yields conservative C/N without consuming live P",()=>{
 const c={...fixture(),humusC:.8,humusN:.06,freshLeafC:0,freshLeafN:0,agedLeafC:0,agedLeafN:0,soilTemp:20,moisture:.48,rootOxygen:.9};
 const initialC=c.humusC+c.soilCarbon,initialN=c.humusN+c.nMass;
 const activity=1,hydro={depositN:(_p,q,skipLiveP)=>{assert.equal(skipLiveP,true);c.nMass+=q;}},carbon={deposit:(p,q)=>p.soilCarbon+=q};
 const dt=WORLD.activeSecondsPerDay;
 for(let i=0;i<365;i++)advanceNutrient(c,dt,activity,hydro,carbon,{decayed:0});
 const frac=1-c.humusC/.8;assert(frac>.005&&frac<HUMUS_TURNOVER_PER_YEAR);
 near(c.humusC+c.soilCarbon,initialC);near(c.humusN+c.nMass,initialN);
 console.log({annualHumusLoss:frac});
});
