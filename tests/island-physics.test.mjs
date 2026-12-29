// Run all tests: node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {createIslandPhysics} from "../js/island-physics.js";
import {createIslandWorld,free} from "../js/island-world.js";
const still=()=>({seconds:0,weather:{wind:0},iceCover:0,duckPos:[-5,0],duckYaw:0,local:()=>({wind:0,water:0,ice:0}),influence:()=>({wind:0})});
const obj=(id,kind,p,spawnY)=>({id,kind,stage:"loose",p,spawnY,moisture:0});
test("Rapier gravity, contact and density-dependent pond buoyancy",async()=>{
  const phy=await createIslandPhysics(),env=still(),items=[obj(1,"leaf",[1.25,3.25],1.5),obj(2,"stone",[2.05,3.25],1.5),obj(3,"stone",[-2,1],1.8),obj(4,"stone",[-2,1],.12)];
  try{
    assert.equal(phy.sync(items,env).poses.get(1).y,1.5);
    let q;for(let i=0;i<240;i++){env.seconds=i/30;q=phy.step(items,env);}
    const leaf=q.poses.get(1),sunk=q.poses.get(2),upper=q.poses.get(3),lower=q.poses.get(4);
    assert.ok(leaf.y>.03&&leaf.y<.10&&leaf.speed<.20&&leaf.submerged>.1&&leaf.submerged<.8,"leaf floats stably");
    assert.ok(sunk.y<-.15&&sunk.submerged>.95&&sunk.speed<.1,"stone settles in bowl");
    assert.ok(upper.y-lower.y>.10&&lower.y>.03&&phy.stats().contacts>=2,"stones collide and stack without overlap");
    assert.ok(sunk.mass>leaf.mass*30);
    assert.equal(phy.stats().steps,480);
  }finally{phy.dispose();}
});
test("wind affects low-mass objects and items can fall from the island",async()=>{
  const phy=await createIslandPhysics(),env=still(),items=[obj(1,"leaf",[-4,.7],.10),obj(2,"stone",[-4,.1],.12),obj(3,"leaf",[7.3,0],.15)];
  env.weather.wind=.85;env.local=()=>({wind:.85,water:0,ice:0});
  try{
    let q;const removed=new Set();for(let i=0;i<300;i++){env.seconds=i/30;q=phy.step(items.filter(o=>!removed.has(o.id)),env);for(const id of q.lost)removed.add(id);}
    const leaf=q.poses.get(1),stone=q.poses.get(2);
    assert.ok(removed.has(1)||(leaf&&Math.abs(leaf.p[0]+4)>.20),"wind moves leaf");
    assert.ok(stone&&Math.abs(stone.p[0]+4)<.4,"stone resists wind");
    assert.ok(removed.has(3),"edge fall removes object");
  }finally{phy.dispose();}
});
test("coupled ecology + Rapier remains deterministic at 30/60/144 FPS",async()=>{
  async function run(hz){
    const physics=await createIslandPhysics(),w=createIslandWorld({seed:20261228,physics});
    try{
      for(let sec=0;sec<80;sec++){
        if(sec===8){const before=w.snapshot();assert.ok(w.intervene("stone",[1.65,3.25],1).ok);const after=w.snapshot();assert.deepEqual(after.duckPos,before.duckPos);assert.deepEqual(after.destination,before.destination);}
        if(sec===12)w.intervene("leaf",[1.65,3.25],.75);
        if(sec===20){w.configure({season:"summer",weather:"storm",intensity:"strong"});w.intervene("wind",[0,2.1],1);}
        if(sec===50)w.configure({season:"winter",weather:"snow"});
        for(let j=0;j<hz;j++)w.advance(1/hz);
        const v=w.snapshot(),ids=v.worldItems.map(o=>o.id);
        if(v.held)ids.push(v.held.id);
        assert.ok(free(v.duckPos));
        assert.equal(ids.length,new Set(ids).size);
        assert.ok(v.worldItems.every(o=>!o.physics||[o.physics.y,...o.physics.quaternion,...o.physics.velocity].every(Number.isFinite)));
      }
      const s=w.snapshot();assert.equal(s.physics.steps,4800);assert.equal(s.stepCount,2400);assert.equal(s.physics.iceEnabled,s.ecology.iceCover>.58&&s.ecology.pondExtent>.05);assert.ok(s.core.audit.ok);
      return s;
    }finally{w.dispose();}
  }
  const base=await run(30);assert.deepEqual(await run(60),base);assert.deepEqual(await run(144),base);
});

// Ice contact is tested directly, independent of the seasonal cooling rate.
test("a load-bearing ice sheet enables contact and thaw removes it",async()=>{const phy=await createIslandPhysics(),env=still(),items=[obj(1,"stone",[2.05,3.25],1.0)];try{env.iceCover=.85;env.pondLevel=.04;env.pondExtent=1;let q;for(let i=0;i<180;i++)q=phy.step(items,env);assert.equal(phy.stats().iceEnabled,true);assert.ok(q.poses.get(1).y>.04);env.iceCover=0;for(let i=0;i<240;i++)q=phy.step(items,env);assert.equal(phy.stats().iceEnabled,false);assert.ok(q.poses.get(1).y<-.15);}finally{phy.dispose();}});
