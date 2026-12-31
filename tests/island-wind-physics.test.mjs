import test from "node:test";
import assert from "node:assert/strict";
import {windVector,windAbrasion,windStoneWear,windWallExposure,airDensity} from "../js/island-wind-physics.js";
import {advanceStructure,initBuildingMaterial} from "../js/island-materials.js";
import {createIslandPhysics} from "../js/island-physics.js";

test("local wind vectors preserve direction, shelter and coherent gusts",()=>{
 const w={windX:-3,windZ:4,wind:.86};
 const v=windVector(w,2,[0,1]),q=windVector({...w,wind:.2,shelter:.9},2,[0,1]);
 assert(v[0]<0&&v[1]>0);assert(Math.abs(v[0]/v[1]+.75)<1e-12);
 assert(Math.hypot(...q)<Math.hypot(...v)*.3);
 assert(Math.hypot(...windVector(w,2.001,[0,1]).map((x,i)=>x-v[i]))<.01);
 assert.deepEqual(windVector({windX:0,windZ:0,wind:0}),[0,0]);assert(airDensity(-10)>airDensity(30));
});
test("aeolian abrasion requires sufficiently strong wind, dry exposed soil and windward walls",()=>{
 const dry={moisture:.08,compaction:0,windX:5.8,windZ:0,wind:1,airTemp:16,pressure:1013};
 assert.equal(windAbrasion(dry,2),0);
 assert(windStoneWear(dry)>0);
 assert(windStoneWear({...dry,moisture:.95,snow:.8,grassShoot:.02})<windStoneWear(dry)*.1);
 const sheltered={...dry,wind:.2,windX:1.16,grassShoot:.02};
 const windExposed=windWallExposure(dry,[dry,sheltered,dry,sheltered],2,1);
 const leeward=windWallExposure({...dry,windX:-5.8},[dry,sheltered,dry,sheltered],2,1);
 assert(windExposed.pressure>0&&windExposed.abrasion>leeward.abrasion);assert(windExposed.pressure>leeward.pressure);
 const env={corners:Array(4).fill(dry),width:2,depth:1,wind:.8,roofSnow:0};
 const a={...initBuildingMaterial(),wallTemp:20,interiorTemp:20,wet:0},b=structuredClone(a),loss=advanceStructure(a,1,{...env,windExposure:windExposed}),quiet=advanceStructure(b,1,{...env,windExposure:{pressure:0,abrasion:0}});
 assert(loss>quiet&&loss===a.structure.mortarLoss&&quiet===b.structure.mortarLoss);
});
test("actual rigid-body wind drives dry leaf in vector direction rather than fixed positive x",async()=>{
 const phy=await createIslandPhysics(),env={seconds:0,weather:{wind:.8},iceCover:0,pondLiquid:0,pondExtent:0,duckPos:[-5,0],duckYaw:0,local:()=>({wind:1,windX:0,windZ:-5.8,water:0,ice:0}),influence:()=>({wind:0})};
 const leaf={id:1,kind:"leaf",stage:"loose",p:[-3,2],spawnY:.55,moisture:0};
 try{let v;for(let i=0;i<20;i++){env.seconds=i/30;v=phy.step([leaf],env).poses.get(1);}assert(v.p[1]<1.7&&Math.abs(v.p[0]+3)<.2);}
 finally{phy.dispose();}
});

test("native refuge snapshot removes only the four historical hut colliders without perturbing a current checkpoint",async()=>{
 const R=await import("../vendor/rapier/rapier.mjs"),{REFUGE_PARTS}=await import("../js/island-world.js?v=0.1.4.0");
 const phy=await createIslandPhysics(),p2=await createIslandPhysics();
 try{
  const original=phy.saveState();assert.equal(REFUGE_PARTS.length,0);assert.deepEqual(original.refugeHandles,[]);
  p2.restoreState(original,[]);assert.deepEqual(p2.saveState(),original);
  const native=R.World.restoreSnapshot(Uint8Array.from(atob(original.data),c=>c.charCodeAt(0)));
  let previous,oldHandles;
  try{
   // The real historical hut dimensions, created at its 0.1.4.0 location
   // in the same native Rapier snapshot format and identified by save handles.
   const parts=[[0,.27,.40,1.10,.54,.065],[-.52,.27,0,.065,.54,.80],[.52,.27,0,.065,.54,.80],[0,.59,0,1.19,.075,.94]];
   oldHandles=parts.map(([x,y,z,w,h,d])=>native.createCollider(R.ColliderDesc.cuboid(w/2,h/2,d/2).setTranslation(4.2+x,.086+y,3.3+z)).handle);
   const bytes=native.takeSnapshot();let binary="";for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));previous={...original,data:btoa(binary),refugeHandles:oldHandles};
  }finally{native.free();}
  p2.restoreState(previous,[],null,{height:()=>.123,terrainRevision:42});
  const migrated=p2.saveState();assert.equal(migrated.refugeVersion,42);assert.deepEqual(migrated.refugeHandles,[]);
  assert.equal(migrated.duck,original.duck);assert.equal(migrated.ground,original.ground);assert.deepEqual(migrated.buildingHandles,original.buildingHandles);assert.deepEqual(migrated.records,original.records);
  const migratedNative=R.World.restoreSnapshot(Uint8Array.from(atob(migrated.data),c=>c.charCodeAt(0)));
  try{for(const h of oldHandles)assert(!migratedNative.getCollider(h)?.isValid());for(const h of original.buildingHandles.flat())assert(migratedNative.getCollider(h)?.isValid());assert(migratedNative.getRigidBody(original.duck)?.isValid());}
  finally{migratedNative.free();}
  assert.throws(()=>p2.restoreState({...previous,refugeHandles:[original.ground,...oldHandles.slice(1)]},[]),/Invalid historical refuge collider/);
 }finally{phy.dispose();p2.dispose();}
});
