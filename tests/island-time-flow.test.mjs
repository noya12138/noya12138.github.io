import test from "node:test";
import assert from "node:assert/strict";
import {createCivilClock,CALENDAR_RATE,MASTER_DT,WORLD,boundedIntervals} from "../js/island-core.js";
import {createIslandWorld,islandResidents} from "../js/island-world.js";
import {makeResidents,advanceResidentsCivil,residentViews} from "../js/island-residents.js";
const near=(a,b,t=1e-7)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
const {plans}=islandResidents;
const env={seed:43,weather:{rain:0,snow:0,wind:.12,storm:0},airTemperature:18,night:0,localEnv:()=>({temp:18,wind:.12,ice:0,water:0}),duckPos:null,pondPos:null};
test("clock keeps exact mixed field intervals and does not jump on toggling",()=>{
 const c=createCivilClock();c.step();c.step();let old=c.seconds;c.setMode("normal");assert.equal(c.seconds,old);for(let i=0;i<4;i++)c.step();
 near(c.consumeField()*CALENDAR_RATE,240+4/30);const save=c.save(),copy=createCivilClock(save);for(let i=0;i<30;i++){c.step();copy.step();}assert.deepEqual(c.save(),copy.save());near((c.seconds-old)*CALENDAR_RATE,34/30);
});
test("real-time resident uses SI metres per second and resumes travel after changing calendar rate",()=>{
 const residents=makeResidents(plans,.4,"spring",2,{isWorkday:true,civilMotion:true});
 const start=(.4-.34)*30;advanceResidentsCivil(residents,plans,start,start+10/CALENDAR_RATE,2,env);
 const p=residentViews(residents,plans).find(x=>x.walking);assert(p&&p.speedMS>0&&p.speedMS<1.52);assert(p.distance*WORLD.lengthMeters<15.2);
 const old=p.distance,from=start+10/CALENDAR_RATE;advanceResidentsCivil(residents,plans,from,from+1/CALENDAR_RATE,2,env);
 const next=residents[p.id];assert(Math.abs(next.distance-old)*WORLD.lengthMeters<=1.52);assert(next.trips===0);
});
test("civil weekend and weekday time lapse simulate actual visits and completed shifts, not cross-day commutes",()=>{
 for(const offset of [0,2]){
 const residents=makeResidents(plans,0,"spring",offset,{isWorkday:offset===2});
 const start=-.34*30;
 // One whole civil day at 30-second presentation speed; inspect the actual
 // resident state, including footfalls and interaction counters.
 for(let t=0;t<900;t++)advanceResidentsCivil(residents,plans,start+t/30,start+(t+1)/30,offset,env);
 assert(residents.every(r=>r.distance<1e-6));
 if(offset===0){assert(residents.every(r=>r.trips===0));assert(residents.some(r=>r.leisureOutings>0));}
 else{assert(residents.every(r=>r.trips===1&&r.returns===1));assert(residents.some(r=>r.leisureOutings>0));}
 }
});
test("world five time modes preserve date, ecology, position and checkpoint continuity",()=>{
 const w=createIslandWorld({seed:84});for(let i=0;i<17;i++)w.advance(MASTER_DT);const before=w.snapshot();
 w.setTimeMode("normal");const toggled=w.snapshot();assert.deepEqual(toggled.calendar,before.calendar);assert.deepEqual(toggled.residents,before.residents);assert.deepEqual(toggled.ecology,before.ecology);
 for(let i=0;i<60;i++)w.advance(MASTER_DT);const real=w.snapshot();near(real.core.clock.calendarElapsedSeconds-before.core.clock.calendarElapsedSeconds,2);assert.equal(real.core.clock.calendarRate,1);assert(real.core.audit.ok);
 const cp=w.saveState(),r=createIslandWorld({seed:84,checkpoint:cp});assert.equal(r.snapshot().core.clock.timeMode,"normal");
 const legacy=structuredClone(cp),lc=legacy.state.civilClock;lc.ticks-=17*(3600-2880);delete lc.stepsByRate;const migrated=createIslandWorld({seed:84,checkpoint:legacy});assert.equal(migrated.saveState().state.civilClock.stepsByRate[2880],17);assert.equal(migrated.saveState().state.civilClock.stepsByRate[1],60);assert.equal(migrated.snapshot().core.clock.calendarRate,1);migrated.dispose();
 for(let i=0;i<17;i++){w.advance(MASTER_DT);r.advance(MASTER_DT);}assert.deepEqual(w.saveState(),r.saveState());const old=w.snapshot().core.clock.calendarElapsedSeconds;
 w.setTimeMode("eightfold");const eight=w.snapshot();assert.equal(eight.core.clock.calendarRate,8);near(eight.core.clock.calendarElapsedSeconds,old);for(let i=0;i<30;i++)w.advance(MASTER_DT);near(w.snapshot().core.clock.calendarElapsedSeconds-old,8);assert(w.snapshot().core.audit.ok);
 const medium=createIslandWorld({seed:84,checkpoint:w.saveState()});assert.equal(medium.snapshot().core.clock.timeMode,"eightfold");for(let i=0;i<17;i++){w.advance(MASTER_DT);medium.advance(MASTER_DT);}assert.deepEqual(w.saveState(),medium.saveState());medium.dispose();const legacyThree=w.saveState(),lc3=legacyThree.state.civilClock;lc3.ticks-=lc3.stepsByRate[3600]*(3600-2880);lc3.normalSteps=lc3.stepsByRate[1];delete lc3.stepsByRate;const migratedThree=createIslandWorld({seed:84,checkpoint:legacyThree});assert.equal(migratedThree.saveState().state.civilClock.stepsByRate[8],47);assert.equal(migratedThree.saveState().state.civilClock.stepsByRate[2880],17);migratedThree.dispose();const midTime=w.snapshot().core.clock.calendarElapsedSeconds;
 w.setTimeMode("sixtyfold");const sixty=w.snapshot();assert.equal(sixty.core.clock.calendarRate,60);near(sixty.core.clock.calendarElapsedSeconds,midTime);for(let i=0;i<30;i++)w.advance(MASTER_DT);near(w.snapshot().core.clock.calendarElapsedSeconds-midTime,60);assert(w.snapshot().core.audit.ok);const mixed=createIslandWorld({seed:84,checkpoint:w.saveState()});assert.equal(mixed.snapshot().core.clock.timeMode,"sixtyfold");for(let i=0;i<17;i++){w.advance(MASTER_DT);mixed.advance(MASTER_DT);}assert.deepEqual(w.saveState(),mixed.saveState());mixed.dispose();const sixtyTime=w.snapshot().core.clock.calendarElapsedSeconds;
 const old4=w.saveState(),c4=old4.state.civilClock,rs=c4.stepsByRate;c4.ticks-=rs[3600]*(3600-2880);c4.stepsByMode={normal:rs[1],eightfold:rs[8],sixtyfold:rs[60],accelerated:rs[3600]};delete c4.stepsByRate;const migratedFour=createIslandWorld({seed:84,checkpoint:old4});assert.equal(migratedFour.saveState().state.civilClock.stepsByRate[60],47);migratedFour.dispose();
 w.setTimeMode("halfHourFast");for(let i=0;i<30;i++)w.advance(MASTER_DT);near(w.snapshot().core.clock.calendarElapsedSeconds-sixtyTime,1800);const halfTime=w.snapshot().core.clock.calendarElapsedSeconds;assert(w.snapshot().core.audit.ok);
 w.setTimeMode("accelerated");for(let i=0;i<30;i++)w.advance(MASTER_DT);near(w.snapshot().core.clock.calendarElapsedSeconds-halfTime,3600);assert(w.snapshot().core.audit.ok);const history=w.saveState().state.civilClock.stepsByRate;assert.equal(history[1800],30);assert.equal(history[3600],47);const replay=createIslandWorld({seed:84,checkpoint:w.saveState()});assert.deepEqual(replay.saveState(),w.saveState());replay.dispose();
 w.dispose();r.dispose();
});

test("3600x never enlarges ecology integration substeps beyond the historical resolution",()=>{for(const max of [MASTER_DT,6*MASTER_DT]){const duration=max*3600/CALENDAR_RATE,parts=[];assert.equal(boundedIntervals(duration,max,(dt)=>parts.push(dt)),2);assert(parts.every(h=>h<=max));near(parts.reduce((a,b)=>a+b,0),duration);}});
