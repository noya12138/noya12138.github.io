import test from "node:test";import assert from "node:assert/strict";
import * as RAPIER from "../vendor/rapier/rapier.mjs";
import {makeMaterial,materialResponse,materialCapacity,advanceMaterial,impactMaterial,initBuildingMaterial,advanceStructure,buildingTransform,transformPoint,buildingImpact,WALL_CAP} from "../js/island-materials.js";
import {createIslandPhysics} from "../js/island-physics.js";
import {createIslandWorld,letters,bw,bh,startX,buildingZones} from "../js/island-world.js";
test("material phase change retains absorbed water, impact changes shape and dissipation",()=>{
 const m=makeMaterial("leaf",12,.018),bound=materialCapacity("leaf",m)*.8,o={kind:"leaf",carbon:.018,boundWater:bound,moisture:.8,material:m},before=materialResponse(o),env={air:-16,ground:-16,waterTemp:0,submerged:0,boundWater:bound,grounded:true,speed:0,moisture:.8,wind:.3};
 for(let i=0;i<400;i++)advanceMaterial(m,.05,env);assert(m.frozenWater>bound*.6&&m.frozenWater<=bound);const ice=materialResponse(o);assert(ice.frictionFactor<before.frictionFactor);
 for(let i=0;i<500;i++)advanceMaterial(m,.05,{...env,air:22,ground:22});assert(m.freezeCycles>=1&&m.frozenWater===0);const damage=m.damage;impactMaterial(m,.06,.1);assert(m.damage>damage&&m.plastic>0&&m.impactCount===1);
 o.carbon=.008;const after=materialResponse(o);assert(after.dryFraction<before.dryFraction&&after.restitutionFactor<before.restitutionFactor&&after.scale.some((v,i)=>v!==before.scale[i]));
});
test("wet foundation differential settlement, thaw damage, corrosion and shared transform are cumulative",()=>{
 const b={...initBuildingMaterial(),wallTemp:18,interiorTemp:20,wet:.7};b.wallWater=WALL_CAP*.8;b.wallIce=WALL_CAP*.5;
 const env={corners:[{moisture:.95,compaction:.1},{moisture:.45,compaction:.1},{moisture:.9,compaction:.1},{moisture:.4,compaction:.1}],width:2.6,depth:1.2,wind:.65,roofSnow:.025};
 for(let i=0;i<120;i++)advanceStructure(b,.25,env);const prior=b.structure.crack;b.wallIce=0;advanceStructure(b,.25,env);
 assert(b.structure.cycles===1&&b.structure.crack>prior&&b.structure.corrosion>0&&b.structure.settlement>0&&Math.abs(b.structure.tiltZ)>.001&&b.structure.mortarLoss>0);
 const t=buildingTransform(b,4,-1),p=transformPoint([4,0,-1],t);assert(Math.abs(p[0]-4)<1e-12&&Math.abs(p[2]+1)<1e-12&&p[1]<0);assert(t.key!=="0.0000,0.0000,0.0000");const d=b.structure.crack;buildingImpact(b,10);assert(b.structure.crack>d);
});
const envFor=buildings=>({seconds:0,weather:{wind:0},iceCover:0,pondLiquid:0,pondExtent:0,pondLevel:-.31,duckPos:[0,2.12],duckYaw:0,buildingState:buildings,local:()=>({wind:0,water:0,ice:0}),influence:()=>({wind:0})});
test("Rapier collider shape, mass, friction, building transform and roof impacts match the model",async()=>{
 const phy=await createIslandPhysics(),b=buildingZones[0],states=buildingZones.map(()=>initBuildingMaterial()),m=makeMaterial("leaf",5,.018);m.damage=.4;m.plastic=.18;m.frozenWater=.0000008;
 const leaf={id:1,kind:"leaf",stage:"loose",p:[-2,2],spawnY:.4,moisture:.8,boundWater:.000002,carbon:.009,material:m};
 states[0].structure.settlement=.024;states[0].structure.tiltZ=.012;states[0].structure.tiltX=-.006;
 const env=envFor(states);
 try{const q=phy.step([leaf],env).poses.get(1),response=materialResponse(leaf);assert.deepEqual(q.shapeScale,response.scale);console.log("mass check",q.mass,.006*response.dryFraction+leaf.boundWater*1000);assert(Math.abs(q.mass-(.006*response.dryFraction+leaf.boundWater*1000))<1e-7);assert(q.friction<.48&&q.restitution<.05);
  const snap=phy.saveState(),transform=buildingTransform(states[0],(b.x1+b.x2)/2,(b.z1+b.z2)/2);assert.equal(snap.buildingKeys[0],transform.key);
  const native=RAPIER.World.restoreSnapshot(Uint8Array.from(atob(snap.data),c=>c.charCodeAt(0)));try{const c=native.getCollider(snap.buildingHandles[0][0]),expected=transformPoint([(b.x1+b.x2)/2,.045,(b.z1+b.z2)/2],transform),actual=c.translation();assert(Math.hypot(actual.x-expected[0],actual.y-expected[1],actual.z-expected[2])<1e-5);const item=native.getCollider(snap.records[0].coll);if(typeof item.halfExtents==="function"){const v=item.halfExtents();assert(Math.abs(v.x-.150*response.scale[0])<1e-5);}}
  finally{native.free();}
  const c=letters[0][0].indexOf("1"),x=startX+(c+.5)*bw,z=(b.z1+b.z2)/2,stone={id:2,kind:"stone",stage:"loose",p:[x,z],spawnY:letters[0].length*bh+1.2,moisture:0,boundWater:0,carbon:0,material:makeMaterial("stone")};let energy=0,roof=false;
  for(let i=0;i<120;i++){env.seconds=i/30;const v=phy.step([stone],env).poses.get(2);if(v){energy=Math.max(energy,v.impactEnergy);roof||=v.impactBuildings.includes(0);}}assert(energy>0&&roof);console.log("actual roof contact",{energy,roof,shape:q.shapeScale,mass:q.mass});
 }finally{phy.dispose();}
});
test("world wetting, freezing, weathering, contact damage and storage preserve coupled ledgers",async()=>{
 const phy=await createIslandPhysics(),w=createIslandWorld({seed:954,physics:phy});let maxWater=0,maxN=0,maxC=0,maxSed=0,peakWall=0,peakIce=0,peakImpact=0,maxCrack=0;
 const b=buildingZones[0],x=startX+(letters[0][0].indexOf("1")+.5)*bw,z=(b.z1+b.z2)/2;
 try{for(let t=0;t<110;t++){if(t===0){w.configure({season:"spring",weather:"rain",intensity:"strong",time:"day"},{immediate:true});w.intervene("stone",[x,z],1);w.intervene("leaf",[-2,2],1);}if(t===35)w.configure({season:"winter",weather:"snow",intensity:"strong",time:"night"},{immediate:true});if(t===72)w.configure({season:"spring",weather:"clear",intensity:"strong",time:"day"},{immediate:true});
 for(let i=0;i<30;i++)w.advance(1/30);const s=w.snapshot(),e=s.ecology;maxWater=Math.max(maxWater,Math.abs(e.waterError));maxN=Math.max(maxN,Math.abs(e.nError));maxC=Math.max(maxC,Math.abs(e.carbon.error));maxSed=Math.max(maxSed,Math.abs(e.sedimentError));peakWall=Math.max(peakWall,e.materials.wallWater);peakIce=Math.max(peakIce,e.materials.wallIce);peakImpact=Math.max(peakImpact,e.materials.impacts);maxCrack=Math.max(maxCrack,e.materials.buildingDamage);
 assert(s.worldItems.every(o=>o.material.frozenWater<=o.boundWater+1e-10));const expected=s.buildingState.map((v,i)=>buildingTransform(v,(buildingZones[i].x1+buildingZones[i].x2)/2,(buildingZones[i].z1+buildingZones[i].z2)/2).key);assert.deepEqual(s.physics.buildingKeys,expected);}
 const s=w.snapshot(),e=s.ecology;assert(peakWall>.005&&peakIce>0&&peakImpact>0&&maxCrack>0&&e.materials.settlement>.001&&e.materials.corrosion>0&&s.buildingState.some(b=>b.structure.mortarLoss>0));assert(maxWater<1e-8&&maxN<1e-8&&maxC<1e-8&&maxSed<1e-8);
 console.log("material/structure world",{peakWall,peakIce,peakImpact,maxCrack,settlement:e.materials.settlement,corrosion:e.materials.corrosion,buildingImpacts:s.buildingState.reduce((n,b)=>n+b.structure.impactCount,0),maxWater,maxN,maxC,maxSed});
 const cp=w.saveState();assert.equal(cp.version,11);const p2=await createIslandPhysics(),w2=createIslandWorld({seed:cp.seed,physics:p2,checkpoint:cp});try{for(let i=0;i<30;i++){w.advance(1/30);w2.advance(1/30);}assert.deepEqual(w.saveState().state.buildingState,w2.saveState().state.buildingState);assert.deepEqual(w.saveState().physics,w2.saveState().physics);}finally{w2.dispose();}
 }finally{w.dispose();}
});
