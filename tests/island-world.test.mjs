// Run with: node --test tests/island-world.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {createIslandWorld,free} from "../js/island-world.js";

test("fixed time step and deterministic simulation across refresh rates",()=>{
  function run(hz){
    const world=createIslandWorld({seed:20261228});
    for(let sec=0;sec<120;sec++){
      if(sec===12)world.configure({season:"summer",weather:"storm",intensity:"strong"});
      if(sec===30)world.intervene("seed",[0,2.1],1);
      if(sec===45){world.intervene("rain",[1.2,2.1],1);world.intervene("wind",[1.2,2.1],1);}
      if(sec===70)world.configure({season:"winter",weather:"snow",intensity:"strong"});
      if(sec===95)world.configure({season:"spring",weather:"clear"});
      for(let i=0;i<hz;i++)world.advance(1/hz);
      const v=world.snapshot(),ids=v.worldItems.map(o=>o.id);
      if(v.held)ids.push(v.held.id);
      assert.equal(new Set(ids).size,ids.length);
      assert.ok(ids.length<=34 && free(v.duckPos));
      for(const c of v.fieldCells)for(const k of ["water","moisture","snow","ice","nutrient","compaction"])assert.ok(Number.isFinite(c[k])&&c[k]>=0&&c[k]<=1);
      if(v.seasonName!=="winter")assert.equal(v.weatherNow.snow,0);
    }
    const v=world.snapshot();assert.equal(v.stepCount,3600);assert.equal(v.seconds,120);assert.equal(v.fieldCells.length,395);
    return v;
  }
  const baseline=run(30);
  assert.deepEqual(run(60),baseline);
  assert.deepEqual(run(144),baseline);
});

test("snapshots are immutable, cached, and do not advance the world",()=>{
  const world=createIslandWorld({seed:7});
  const first=world.snapshot();
  assert.throws(()=>{first.duckPos[0]=999},TypeError);
  assert.throws(()=>{first.fieldCells[0].moisture=999},TypeError);
  for(let i=0;i<120;i++)assert.equal(world.snapshot(),first);
  assert.equal(world.snapshot().seconds,0);
  world.advance(1/30);assert.notEqual(world.snapshot(),first);
});

test("environmental command does not directly control the duck",()=>{
  const world=createIslandWorld({seed:11});
  world.advance(.2);
  const before=world.snapshot();
  for(const kind of ["rain","wind","heat","cold","shade","nutrient","seed"])assert.ok(world.intervene(kind,before.duckPos,1).ok);
  const after=world.snapshot();
  for(const key of ["duckPos","route","destination","duckFull","duckEnergy","seconds"])assert.deepEqual(after[key],before[key]);
  assert.equal(after.influenceEvents,7);
  assert.equal(world.intervene("rain",[1e9,0],1).ok,false);
});
