import test from "node:test";
import assert from "node:assert/strict";
import {REFUGE,initRefuge,serviceRefuge,stepRefuge,drinkRefuge,eatRefuge,refugeView,validRefuge,interceptRefugeRoof} from "../js/island-refuge.js";
import {createIslandWorld,free} from "../js/island-world.js";
import {createIslandPhysics} from "../js/island-physics.js";
import {subjectRecords} from "../js/island-station.js";
import {WORLD} from "../js/island-core.js";
const near=(a,b,t=1e-10)=>assert(Math.abs(a-b)<t,a+" != "+b);
test("a returning resident supplies bounded water and grain once per active day",()=>{
 const r=initRefuge();let water=0,C=0,N=0;const options={day:0,cold:true,waterInput:q=>water+=q,foodInput:(c,n)=>{C+=c;N+=n;}};
 assert(!serviceRefuge(r,{...options,returns:0}));assert(serviceRefuge(r,{...options,returns:1}));assert(!serviceRefuge(r,{...options,returns:2}));assert.equal(r.services,1);
 for(let day=1;day<10;day++)serviceRefuge(r,{...options,day,returns:day+2});assert(r.water<=REFUGE.waterCapacity&&r.foodC<=REFUGE.foodCapacity);near(r.water,water);near(r.foodC,C);near(r.foodN,N);
 assert(!serviceRefuge(r,{...options,day:10,returns:11}));assert(validRefuge(r));
});
test("open supplies freeze without a heater, thaw only from real ambient heat, and retain mass/energy ledgers",()=>{
 const r=initRefuge(),resources={waterInput(){},foodInput(){}},s={ambient:-10,day:0,wind:.6,humidity:.7};
 serviceRefuge(r,{...resources,day:0,returns:1,cold:true});
 let vap=0,spoiled=0;const opts={...s,evaporate:q=>vap+=q,spoil:c=>spoiled+=c};
 const drank=drinkRefuge(r,.0002,q=>q);assert(drank>0);const bite=eatRefuge(r,.002);assert(bite.c>0&&bite.n>0);
 for(let i=0;i<150*8;i++)stepRefuge(r,.2,{...opts,day:6,heatEnabled:true});const frozen=refugeView(r);assert(frozen.ice>0&&frozen.temperature<0);assert.equal(frozen.heatElectric,0);assert.equal(drinkRefuge(r,.001,q=>q),0,"cannot drink solid ice");
 serviceRefuge(r,{...resources,day:9,returns:2,cold:true,ambient:12});for(let i=0;i<150*3;i++)stepRefuge(r,.2,{...opts,day:9,ambient:14});const thaw=refugeView(r);assert(thaw.temperature>5&&thaw.liquid>0);assert.equal(thaw.heatElectric,0);near(thaw.water+thaw.waterDrunk+vap,thaw.waterImported);near(thaw.foodC+bite.c+spoiled,thaw.foodImportedC);assert(validRefuge(r));near(thaw.heatError,0,.02);
});
test("legacy roof water and snow drain once without creating a new interception or loss",()=>{
 const r=initRefuge();interceptRefugeRoof(r,.003,.007);let water=0,snow=0;
 const opts={ambient:12,roofDrain:(q,n)=>{water+=q;snow+=n;}};
 stepRefuge(r,.2,opts);stepRefuge(r,.2,opts);
 near(water,.003);near(snow,.007);near(r.roofSnow+r.roofWater,0);near(refugeView(r).roofError,0);assert(validRefuge(r));assert.equal(r.heatElectric,0);
});
test("an open grain supply spoils faster in rain while dry wind increases evaporation",()=>{
 const r=initRefuge(),resources={waterInput(){},foodInput(){}};
 serviceRefuge(r,{...resources,day:0,returns:1,cold:true,ambient:20});
 const wet=structuredClone(r),dry=structuredClone(r);
 for(let i=0;i<150;i++){stepRefuge(wet,.2,{ambient:22,wind:.2,humidity:.95,rain:1});stepRefuge(dry,.2,{ambient:22,wind:1,humidity:.2,rain:0});}
 assert(wet.foodC<dry.foodC&&dry.water<wet.water);assert(validRefuge(wet)&&validRefuge(dry));assert.equal(wet.heatElectric+dry.heatElectric,0);
});
test("the refuge audits and old v19 migration preserve actual world mass and physics",async()=>{
 const a=createIslandWorld({seed:19,physics:await createIslandPhysics()}),cp=a.saveState(),before=a.snapshot().ecology;
 delete cp.state.refuge;delete cp.hydrology.waterBoundary.residentSupply;delete cp.core.audit.peaks.refugeHeat;delete cp.core.audit.peaks.airRefuge;delete cp.airThermal.exchange.refugeSensible;delete cp.airThermal.compensation.refugeSensible;delete cp.airThermal.refugeBaseline;
 const w=createIslandWorld({seed:19,physics:await createIslandPhysics(),checkpoint:cp}),e=w.snapshot().ecology;near(e.waterTotal,before.waterTotal);near(e.nTotal,before.nTotal);near(e.carbon.total,before.carbon.total);assert.equal(e.refuge.water,0);assert.equal(e.refuge.foodC,0);assert(w.snapshot().core.audit.ok);assert.equal(Object.keys(w.snapshot().core.audit.accounts).length,26);assert(free(REFUGE.p));
 w.configure({season:"winter",weather:"snow",intensity:"strong"},{immediate:true});for(let i=0;i<900*2;i++)w.advance(1/30);const v=w.snapshot();assert(v.ecology.refuge.services>0,"residents actually return with supplies");near(v.ecology.waterBoundary.routes.residentSupply.in,v.ecology.refuge.waterImported);assert.equal(v.ecology.refuge.heatElectric,0);assert(v.core.audit.ok);assert.equal(v.ecology.refuge.roofInput,0);near(v.ecology.refuge.roofError,0);near(v.ecology.airHeat.refugePairError,0,.02);assert(subjectRecords(v,{kind:"refuge"},null).rows.length>=5);assert(v.ecology.refuge.foodImportedC>0);
 const saved=w.saveState(),b=createIslandWorld({seed:19,physics:await createIslandPhysics(),checkpoint:saved});assert.deepEqual(b.saveState(),saved);for(let i=0;i<30;i++){w.advance(1/30);b.advance(1/30);}assert.deepEqual(w.saveState(),b.saveState());a.dispose();w.dispose();b.dispose();
});
