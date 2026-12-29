// Independent deterministic Rapier 3D rigid-body adapter.
// Uses two fixed 60 Hz substeps per 30 Hz ecology tick. No rendering or user input.
import * as RAPIER from "../vendor/rapier/rapier.mjs";
import {letters,bw,bh,gap,startX,treeSpecs,buildingZones,pond,pondFactor,onIsland,clamp,terrainHeight,terrainMesh} from "./island-world.js?v=ecosystem-v2";

let boot;
export async function createIslandPhysics(){
  if(!boot)boot=RAPIER.init();await boot;
  let world=new RAPIER.World({x:0,y:-9.81,z:0});
  world.timestep=1/60;
  const records=new Map(),poses=new Map();
  const specs={
    seed:{mass:.026,density:670,half:[.119,.049,.085],center:.058,area:.014,friction:.58,restitution:.12},
    leaf:{mass:.006,density:400,half:[.150,.016,.066],center:.035,area:.026,friction:.48,restitution:.05},
    flower:{mass:.018,density:770,half:[.095,.050,.080],center:.069,area:.022,friction:.55,restitution:.10},
    stone:{mass:.24,density:2550,half:[.127,.071,.097],center:.075,area:.012,friction:.78,restitution:.18},
    fruit:{mass:.043,density:900,half:[.100,.073,.086],center:.073,area:.030,friction:.55,restitution:.10}
  };
  let steps=0,lost=0,contacts=0,iceEnabled=false,duckReady=false;
  // Use exactly the same indexed relief and pond basin as the WebGL surface.
  function meshCollider(vertices,indices,friction=.68){return world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),RAPIER.TriMeshFlags?.FIX_INTERNAL_EDGES||0).setFriction(friction));}
  const relief=terrainMesh();let groundCollider=meshCollider(relief.vertices,relief.indices),terrainVersion=0;
  function updateTerrain(env){if(Number.isSafeInteger(env?.terrainRevision)&&env.terrainRevision!==terrainVersion&&env.terrainMesh){const m=env.terrainMesh;groundCollider.setShape(new RAPIER.TriMesh(new Float32Array(m.vertices),new Uint32Array(m.indices),RAPIER.TriMeshFlags?.FIX_INTERNAL_EDGES||0));terrainVersion=env.terrainRevision;for(const r of records.values())r.body.wakeUp();}}
  let ice=null,iceKey="";
  function updateIce(env){
    const level=env.pondLevel??.04,extent=env.pondExtent??1,enabled=env.iceCover>.58&&extent>.05,quant=Math.round(extent*50)/50,key=enabled?quant.toFixed(2):"off";
    if(key!==iceKey){if(ice){world.removeCollider(ice,true);ice=null;}if(enabled){const v=[pond.x,0,pond.z],idx=[];for(let i=0;i<64;i++){const a=i*Math.PI*2/64;v.push(pond.x+pond.rx*quant*Math.cos(a),0,pond.z+pond.rz*quant*Math.sin(a));}for(let i=0;i<64;i++)idx.push(0,(i+1)%64+1,i+1);ice=meshCollider(v,idx,.055);}iceKey=key;}
    if(ice)ice.setTranslation({x:0,y:level,z:0});iceEnabled=enabled;
  }
  // Geometry matches the visible letter cells and plinths, plus tree trunks.
  for(let i=0;i<letters.length;i++){
    const grid=letters[i],b=buildingZones[i],z=(b.z1+b.z2)/2,cx=(b.x1+b.x2)/2;
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.31,.045,.615).setTranslation(cx,.045,z).setFriction(.62));
    for(let r=0;r<grid.length;r++)for(let c=0;c<5;){
      if(grid[r][c]!=="1"){c++;continue;}
      let end=c+1;while(end<5&&grid[r][end]==="1")end++;
      const x=startX+i*(5*bw+gap)+(c+end)*bw/2,y=(grid.length-r-.5)*bh+.09;
      world.createCollider(RAPIER.ColliderDesc.cuboid((end-c)*bw/2,bh/2,.52).setTranslation(x,y,z).setFriction(.67));
      c=end;
    }
  }
  for(const [x,z,size] of treeSpecs)world.createCollider(RAPIER.ColliderDesc.cylinder(size*.78,size*.115).setTranslation(x,terrainHeight([x,z])+size*.78,z).setFriction(.82));
  // The duck follows its own navigation, while its kinematic body physically
  // pushes loose objects. Neither the input adapter nor the renderer can move it.
  let duck=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0,.33,2.12));
  world.createCollider(RAPIER.ColliderDesc.roundCuboid(.31,.17,.20,.025).setFriction(.4),duck);
  function remove(rec){world.removeRigidBody(rec.body);records.delete(rec.id);poses.delete(rec.id);}
  function make(o,env){
    const s=specs[o.kind];if(!s)return;
    const y=Number.isFinite(o.spawnY)?o.spawnY:(env?.height||terrainHeight)(o.p)+s.center+.035;
    const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(o.p[0],y,o.p[1]).setLinearDamping(.12).setAngularDamping(.18).setCcdEnabled(true));
    let desc=RAPIER.ColliderDesc.roundCuboid(...s.half,Math.min(.012,s.half[1]*.25)).setMass(s.mass).setFriction(s.friction).setRestitution(s.restitution);
    if(RAPIER.CoefficientCombineRule?.Min!==undefined)desc=desc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    const coll=world.createCollider(desc,body),rec={id:o.id,kind:o.kind,s,body,coll,submerged:0,sleepCount:0};records.set(o.id,rec);return rec;
  }
  const bed=(p,env)=>(env?.height||terrainHeight)(p);
  function state(rec,env){
    const t=rec.body.translation(),rot=rec.body.rotation(),vel=rec.body.linvel(),s=rec.s,p=[t.x,t.z],inside=onIsland(p),f=pondFactor(p),ground=env?.iceCover>.58&&f<(env?.pondExtent??1)?(env?.pondLevel??.04):bed(p,env),speed=Math.hypot(vel.x,vel.y,vel.z);
    return {p,y:t.y,center:s.center,quaternion:[rot.x,rot.y,rot.z,rot.w],velocity:[vel.x,vel.y,vel.z],speed,mass:rec.body.mass(),submerged:rec.submerged,grounded:inside&&Math.abs(t.y-s.half[1]-ground)<.095&&speed<.25,fallingOut:!inside&&t.y<-.05,asleep:rec.body.isSleeping()};
  }
  function sync(items,env){
    updateTerrain(env);const ids=new Set(items.filter(o=>o.stage==="loose").map(o=>o.id));
    for(const rec of records.values())if(!ids.has(rec.id))remove(rec);
    for(const o of items){if(o.stage!=="loose")continue;let rec=records.get(o.id);if(rec&&rec.kind!==o.kind){remove(rec);rec=null;}if(!rec)rec=make(o,env);if(rec)poses.set(o.id,state(rec,env));}
    return {poses:new Map(poses),lost:[]};
  }
  function applyForces(rec,o,env){
    const b=rec.body,t=b.translation(),v=b.linvel(),s=rec.s,p=[t.x,t.z],f=pondFactor(p),c=env.local(p),wet=o.moisture||0,wear=o.wear||0,absorb={seed:.18,leaf:.65,flower:.40,fruit:.24,stone:.018}[o.kind]||0,solid=s.mass*(o.kind==="stone"?1-.55*wear:1),mass=solid+(Number.isFinite(o.boundWater)?o.boundWater*1000:s.mass*absorb*wet); if(Math.abs(b.mass()-mass)>1e-6)rec.coll.setMass(mass);
    const waterDepth=f<(env.pondExtent??1)&&env.iceCover<.58&&(env.pondLiquid??1)>.002?(env.pondLevel??.04):((c?.water||0)>.15?bed(p,env)+Math.min(.12,c.surfaceDepth??c.water*.035):-10);
    const half=f<(env.pondExtent??1)&&env.iceCover<.58?Math.max(s.half[1],.07):s.half[1],fraction=clamp((waterDepth-t.y+half)/(half*2),0,1);rec.submerged=fraction;
    const friction=clamp(s.friction*(1-.48*wet)*(1-.88*(c?.ice||0))*(fraction>.1?.60:1),.035,.95);rec.coll.setFriction(friction);
    b.resetForces(false);b.resetTorques(false);
    // Aerodynamic drag: the light leaves respond far more than dense stone.
    const wind=clamp((c?.wind||0)+.25*(env.influence(p)?.wind||0),0,1),phase=env.seconds*2.3+o.id*.37,wx=Number.isFinite(c?.windX)?c.windX*(.88+.12*Math.sin(phase))+wind*.22:(.65+.35*Math.sin(phase))*wind*5.8,wz=Number.isFinite(c?.windZ)?c.windZ*(.88+.12*Math.cos(phase*.65)):(.20+.18*Math.cos(phase*.65))*wind*5.8,dx=wx-v.x,dz=wz-v.z;
    const area=s.area*(1-.30*wet),fx=.60*area*dx*Math.abs(dx)*(1-fraction),fz=.60*area*dz*Math.abs(dz)*(1-fraction);
    const fy=o.kind==="leaf"?Math.min(mass*9.81*.90,.16*area*wx*wx*(1-wet))*(1-fraction):0;
    // Archimedes force and hydrodynamic drag. The density ratio makes leaf
    // and seed float, while compact stones settle to the submerged bed.
    const buoy=solid*9.81*(1000/s.density)*fraction,drag=mass*9*fraction,current=Number.isFinite(c?.windX)?c.windX*.023:env.weather.wind*.13,currentZ=Number.isFinite(c?.windZ)?c.windZ*.023:0,verticalDrag=drag+(waterDepth>-1&&Math.abs(t.y-waterDepth)<.18?mass*11:0);
    const force={x:fx+(current-v.x)*drag,y:fy+buoy-v.y*verticalDrag,z:fz+(currentZ-v.z)*drag};
    if(fraction>0||Math.abs(force.x)+Math.abs(force.z)>.002||!b.isSleeping())b.addForce(force,Math.abs(force.x)+Math.abs(force.z)>.007||fraction>.01);
    if(o.kind==="leaf"&&wind>.30)b.addTorque({x:0,y:fx*.005*Math.sin(phase),z:fx*.023*Math.cos(phase)},true);
  }
  function step(items,env){
    sync(items,env);updateIce(env);
    const y=(env.groundY??bed(env.duckPos,env))+.33+(env.jump||0)-(env.swim||0)*.15,translation={x:env.duckPos[0],y,z:env.duckPos[1]},rotation={x:0,y:Math.sin(-env.duckYaw/2),z:0,w:Math.cos(-env.duckYaw/2)};
    if(!duckReady){duck.setTranslation(translation,true);duck.setRotation(rotation,true);duckReady=true;}
    const start=duck.translation(),lookup=new Map(items.map(o=>[o.id,o]));
    for(let sub=1;sub<=2;sub++){
      const f=sub/2;duck.setNextKinematicTranslation({x:start.x+(translation.x-start.x)*f,y:start.y+(translation.y-start.y)*f,z:start.z+(translation.z-start.z)*f});duck.setNextKinematicRotation(rotation);
      for(const rec of records.values())applyForces(rec,lookup.get(rec.id),env);
      world.step();steps++;
    }
    const lostIds=[];contacts=0;
    for(const rec of records.values()){
      const pose=state(rec,env);
      if(![pose.y,...pose.p,...pose.quaternion,...pose.velocity].every(Number.isFinite)||pose.y<-2.1||Math.abs(pose.p[0])>30||Math.abs(pose.p[1])>30){lostIds.push(rec.id);remove(rec);lost++;continue;}
      poses.set(rec.id,pose);
      world.contactPairsWith(rec.coll,()=>{contacts++;});
    }
    return {poses:new Map(poses),lost:lostIds};
  }
  function stats(){return {enabled:true,engine:"Rapier",version:RAPIER.version(),bodies:records.size,steps,contacts,lost,iceEnabled};}
  function saveState(){
    // Rapier's native snapshot retains sleeping state, momentum, constraints,
    // contacts, collider handles, and the remaining physics integration state.
    const bytes=world.takeSnapshot();let binary="";for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return {version:RAPIER.version(),data:btoa(binary),duck:duck.handle,ice:ice?.handle??null,iceKey,steps,lost,contacts,iceEnabled,duckReady,ground:groundCollider.handle,terrainVersion,
      records:Array.from(records.values(),r=>({id:r.id,kind:r.kind,body:r.body.handle,coll:r.coll.handle,submerged:r.submerged,sleepCount:r.sleepCount})),
      poses:Array.from(poses.entries())};
  }
  function restoreState(s,items){
    if(s?.version!==RAPIER.version()||typeof s.data!=="string"||s.data.length>4000000||!Array.isArray(s.records)||!Array.isArray(s.poses)||!Number.isFinite(s.duck)||![s.steps,s.lost,s.contacts].every(n=>Number.isSafeInteger(n)&&n>=0))throw new Error("Invalid physics checkpoint");
    const loose=new Map(items.filter(o=>o.stage==="loose").map(o=>[o.id,o.kind]));
    if(loose.size!==s.records.length||s.records.some(r=>loose.get(r.id)!==r.kind||!Number.isFinite(r.body)||!Number.isFinite(r.coll)))throw new Error("Physics item mismatch");
    const bytes=Uint8Array.from(atob(s.data),c=>c.charCodeAt(0)),next=RAPIER.World.restoreSnapshot(bytes);
    try{const d=next.getRigidBody(s.duck),ic=s.ice===null?null:next.getCollider(s.ice),ground=next.getCollider(s.ground??0),nextRecords=new Map();
      if(!d?.isValid()||!ground?.isValid()||(s.ice!==null&&!ic?.isValid()))throw new Error("Missing terrain physics handles");
      for(const r of s.records){const body=next.getRigidBody(r.body),coll=next.getCollider(r.coll);if(!body?.isValid()||!coll?.isValid()||!specs[r.kind])throw new Error("Missing item physics handles");nextRecords.set(r.id,{...r,s:specs[r.kind],body,coll});}
      world.free();world=next;duck=d;ice=ic;groundCollider=ground;terrainVersion=s.terrainVersion??0;iceKey=s.iceKey;({steps,lost,contacts,iceEnabled,duckReady}=s);records.clear();poses.clear();for(const [k,v] of nextRecords)records.set(k,v);for(const [k,v] of s.poses)poses.set(k,v);
    }catch(err){if(world!==next)next.free();throw err;}
  }
  return Object.freeze({sync,step,stats,saveState,restoreState,dispose(){world.free();}});
}
