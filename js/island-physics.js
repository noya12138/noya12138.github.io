import {WORLD,MODEL_GRAVITY,MECHANICAL_DT,MECHANICAL_SUBSTEPS,outsideSolverDomain,VELOCITY_TO_MS,MECHANICAL_J} from "./island-core.js?v=layout-36";
import {treeBoleGeometry} from "./island-allometry.js?v=layout-36";
import {materialResponse,buildingTransform,transformPoint} from "./island-materials.js?v=behavior-1";
// Independent deterministic Rapier 3D rigid-body adapter.
// Uses two fixed 60 Hz substeps per 30 Hz ecology tick. No rendering or user input.
import * as RAPIER from "../vendor/rapier/rapier.mjs";
import {REFUGE,REFUGE_PARTS,DUCK_SCALE,yTransferBeams,letters,bw,bh,gap,startX,treeSpecs,treeNeedle,buildingZones,pond,pondFactor,onIsland,clamp,terrainHeight,terrainMesh} from "./island-world.js?v=layout-36";

let boot;
export async function createIslandPhysics(){
  if(!boot)boot=RAPIER.init();await boot;
  let world=new RAPIER.World({x:0,y:-MODEL_GRAVITY,z:0});
  world.timestep=MECHANICAL_DT;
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
  function updateTerrain(env){updateRefuge(env);if(Number.isSafeInteger(env?.terrainRevision)&&env.terrainRevision!==terrainVersion&&env.terrainMesh){const m=env.terrainMesh;groundCollider.setShape(new RAPIER.TriMesh(new Float32Array(m.vertices),new Uint32Array(m.indices),RAPIER.TriMeshFlags?.FIX_INTERNAL_EDGES||0));terrainVersion=env.terrainRevision;for(const r of records.values())r.body.wakeUp();}}
  let ice=null,iceKey="";
  function updateIce(env){
    const level=env.pondLevel??.04,extent=env.pondExtent??1,enabled=env.iceCover>.58&&extent>.05,quant=Math.round(extent*50)/50,key=enabled?quant.toFixed(2):"off";
    if(key!==iceKey){if(ice){world.removeCollider(ice,true);ice=null;}if(enabled){const v=[pond.x,0,pond.z],idx=[];for(let i=0;i<64;i++){const a=i*Math.PI*2/64;v.push(pond.x+pond.rx*quant*Math.cos(a),0,pond.z+pond.rz*quant*Math.sin(a));}for(let i=0;i<64;i++)idx.push(0,(i+1)%64+1,i+1);ice=meshCollider(v,idx,.055);}iceKey=key;}
    if(ice)ice.setTranslation({x:0,y:level,z:0});iceEnabled=enabled;
  }
  const buildingParts=letters.map(()=>[]),buildingHandleIndex=new Map(),buildingKeys=letters.map(()=>null);let transferColliders=[];const makeTransfer=()=>yTransferBeams.map(b=>world.createCollider(RAPIER.ColliderDesc.cuboid(b.w/2,b.h/2,b.d/2).setTranslation(b.x,b.y,b.z).setFriction(.67)));
  function buildingPart(i,desc,base){const col=world.createCollider(desc.setTranslation(...base));buildingParts[i].push({handle:col.handle,base});buildingHandleIndex.set(col.handle,i);}
  function updateBuildings(env){if(!env?.buildingState)return;for(let i=0;i<buildingParts.length;i++){const b=buildingZones[i],t=buildingTransform(env.buildingState[i],(b.x1+b.x2)/2,(b.z1+b.z2)/2);if(t.key===buildingKeys[i])continue;for(const part of buildingParts[i]){const c=world.getCollider(part.handle),[x,y,z]=transformPoint(part.base,t),[qx,qy,qz,qw]=t.q;c.setTranslation({x,y,z});c.setRotation({x:qx,y:qy,z:qz,w:qw});}if(i===2)for(let j=0;j<transferColliders.length;j++){const beam=yTransferBeams[j],col=transferColliders[j],[x,y,z]=transformPoint([beam.x,beam.y,beam.z],t),[qx,qy,qz,qw]=t.q;col.setTranslation({x,y,z});col.setRotation({x:qx,y:qy,z:qz,w:qw});}buildingKeys[i]=t.key;}}
  // Geometry matches the visible letter cells and plinths, plus tree trunks.
  for(let i=0;i<letters.length;i++){
    const grid=letters[i],b=buildingZones[i],z=(b.z1+b.z2)/2,cx=(b.x1+b.x2)/2;
    buildingPart(i,RAPIER.ColliderDesc.cuboid(1.31,.045,.615).setFriction(.62),[cx,.045,z]);
    for(let r=0;r<grid.length;r++)for(let c=0;c<5;){
      if(grid[r][c]!=="1"){c++;continue;}
      let end=c+1;while(end<5&&grid[r][end]==="1")end++;
      const x=startX+i*(5*bw+gap)+(c+end)*bw/2,y=(grid.length-r-.5)*bh+.09;
      buildingPart(i,RAPIER.ColliderDesc.cuboid((end-c)*bw/2,bh/2,.52).setFriction(.67),[x,y,z]);
      c=end;
    }
  }
  let treeColliders=[],treeBroken=[],treeGeometryKeys=[];
  function appendTree([x,z,size]){const i=treeColliders.length,g=treeBoleGeometry(null,size,treeNeedle(i)),base=Math.round(terrainHeight([x,z])*10000)/10000,half=g.height/2;treeColliders.push(world.createCollider(RAPIER.ColliderDesc.cylinder(half,g.radius).setTranslation(x,base+half,z).setFriction(.82)));treeBroken.push(false);treeGeometryKeys.push(g.key+','+base);}
  treeSpecs.forEach(appendTree);
  function updateSnags(env){if(!env?.treeLifecycle)return;let changed=false;for(let i=0;i<treeColliders.length;i++){const [x,z,size]=treeSpecs[i],g=treeBoleGeometry(env.treeBiomass?.[i],size,treeNeedle(i),env.treeLifecycle[i]),base=Math.round((env.height||terrainHeight)([x,z])*10000)/10000,key=g.key+','+base;treeBroken[i]=g.broken;if(key===treeGeometryKeys[i])continue;const col=treeColliders[i],old=treeGeometryKeys[i]?.split(',');if(col.isEnabled()!==g.visible)col.setEnabled(g.visible);if(g.visible){if(!old||old[0]+','+old[1]!==g.key)col.setShape(new RAPIER.Cylinder(g.height/2,g.radius));col.setTranslation({x,y:base+g.height/2,z});}treeGeometryKeys[i]=key;changed=true;}if(changed)for(const r of records.values())r.body.wakeUp();}
  // The duck follows its own navigation, while its kinematic body physically
  // pushes loose objects. Neither the input adapter nor the renderer can move it.
  let duck=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0,.33*DUCK_SCALE,2.12));
  world.createCollider(RAPIER.ColliderDesc.roundCuboid(.31*DUCK_SCALE,.17*DUCK_SCALE,.20*DUCK_SCALE,.025*DUCK_SCALE).setFriction(.4),duck);transferColliders=makeTransfer();for(const c of transferColliders)buildingHandleIndex.set(c.handle,2);
  let refugeVersion=-1;const makeRefuge=()=>REFUGE_PARTS.map(b=>world.createCollider(RAPIER.ColliderDesc.cuboid(b.w/2,b.h/2,b.d/2).setTranslation(REFUGE.p[0]+b.x,terrainHeight(REFUGE.p)+b.y,REFUGE.p[1]+b.z).setFriction(.62)));let refugeColliders=makeRefuge();
  function updateRefuge(env){if(!env||env.terrainRevision===refugeVersion)return;const y=(env.height||terrainHeight)(REFUGE.p);for(let i=0;i<REFUGE_PARTS.length;i++){const b=REFUGE_PARTS[i];refugeColliders[i].setTranslation({x:REFUGE.p[0]+b.x,y:y+b.y,z:REFUGE.p[1]+b.z});}refugeVersion=env.terrainRevision??0;}
  function remove(rec){world.removeRigidBody(rec.body);records.delete(rec.id);poses.delete(rec.id);}
  function make(o,env){
    const s=specs[o.kind];if(!s)return;
    const y=Number.isFinite(o.spawnY)?o.spawnY:(env?.height||terrainHeight)(o.p)+s.center+.035;
    const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(o.p[0],y,o.p[1]).setLinearDamping(.12).setAngularDamping(.18).setCcdEnabled(true));
    let desc=RAPIER.ColliderDesc.roundCuboid(...s.half,Math.min(.012,s.half[1]*.25)).setMass(s.mass).setFriction(s.friction).setRestitution(s.restitution);
    if(RAPIER.CoefficientCombineRule?.Min!==undefined)desc=desc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    const coll=world.createCollider(desc,body),rec={id:o.id,kind:o.kind,s,body,coll,submerged:0,sleepCount:0,shapeScale:[1,1,1],shapeKey:"1,1,1",dryMass:s.mass,friction:s.friction,restitution:s.restitution,impactEnergy:0,impactImpulse:0,impactBuildings:[],contactCount:0};records.set(o.id,rec);return rec;
  }
  const bed=(p,env)=>(env?.height||terrainHeight)(p);
  function state(rec,env){
    const t=rec.body.translation(),rot=rec.body.rotation(),vel=rec.body.linvel(),s=rec.s,p=[t.x,t.z],inside=onIsland(p),f=pondFactor(p),ground=env?.iceCover>.58&&f<(env?.pondExtent??1)?(env?.pondLevel??.04):bed(p,env),speed=Math.hypot(vel.x,vel.y,vel.z);
    return {p,y:t.y,center:s.center,quaternion:[rot.x,rot.y,rot.z,rot.w],velocity:[vel.x,vel.y,vel.z],speed,mass:rec.body.mass(),dryMass:rec.dryMass,shapeScale:rec.shapeScale.slice(),friction:rec.friction,restitution:rec.restitution,impactEnergy:rec.impactEnergy,impactImpulse:rec.impactImpulse,impactBuildings:rec.impactBuildings.slice(),contacts:rec.contactCount,submerged:rec.submerged,grounded:inside&&Math.abs(t.y-s.half[1]*rec.shapeScale[1]-ground)<.095&&speed<.25,fallingOut:!inside&&t.y<-.05,asleep:rec.body.isSleeping()};
  }
  function sync(items,env){
    updateTerrain(env);updateBuildings(env);updateSnags(env);const ids=new Set(items.filter(o=>o.stage==="loose").map(o=>o.id));
    for(const rec of records.values())if(!ids.has(rec.id))remove(rec);
    for(const o of items){if(o.stage!=="loose")continue;let rec=records.get(o.id);if(rec&&rec.kind!==o.kind){remove(rec);rec=null;}if(!rec)rec=make(o,env);if(rec)poses.set(o.id,state(rec,env));}
    return {poses:new Map(poses),lost:[]};
  }
  function applyForces(rec,o,env,mat){
    const b=rec.body,t=b.translation(),v=b.linvel(),s=rec.s,p=[t.x,t.z],f=pondFactor(p),c=env.local(p),wet=o.moisture||0,wear=o.wear||0,absorb={seed:.18,leaf:.65,flower:.40,fruit:.24,stone:.018}[o.kind]||0,solid=s.mass*mat.dryFraction,mass=solid+(Number.isFinite(o.boundWater)?o.boundWater*1000:s.mass*absorb*wet);
    const key=mat.scale.join(","),shapeChanged=key!==rec.shapeKey;if(shapeChanged){const half=s.half.map((v,i)=>v*mat.scale[i]),border=Math.min(.012,half[1]*.25);rec.coll.setShape(new RAPIER.RoundCuboid(...half,border));rec.shapeKey=key;rec.shapeScale=mat.scale.slice();}
    if(shapeChanged||Math.abs(b.mass()-mass)>1e-6)rec.coll.setMass(mass);rec.dryMass=solid;
    const waterDepth=f<(env.pondExtent??1)&&env.iceCover<.58&&(env.pondLiquid??1)>.002?(env.pondLevel??.04):((c?.water||0)>.15?bed(p,env)+Math.min(.12,c.surfaceDepth??c.water*.035):-10);
    const half=f<(env.pondExtent??1)&&env.iceCover<.58?Math.max(s.half[1]*rec.shapeScale[1],.07):s.half[1]*rec.shapeScale[1],fraction=clamp((waterDepth-t.y+half)/(half*2),0,1);rec.submerged=fraction;
    const friction=clamp(s.friction*mat.frictionFactor*(1-.48*wet)*(1-.88*(c?.ice||0))*(fraction>.1?.60:1),.035,.95);if(friction!==rec.friction){rec.coll.setFriction(friction);rec.friction=friction;}const restitution=clamp(s.restitution*mat.restitutionFactor,0,1);if(restitution!==rec.restitution){rec.coll.setRestitution(restitution);rec.restitution=restitution;}
    b.resetForces(false);b.resetTorques(false);
    // Aerodynamic drag: the light leaves respond far more than dense stone.
    const wind=clamp((c?.wind||0)+.25*(env.influence(p)?.wind||0),0,1),phase=env.seconds*2.3+o.id*.37,wx=Number.isFinite(c?.windX)?c.windX*(.88+.12*Math.sin(phase))+wind*.22:(.65+.35*Math.sin(phase))*wind*5.8,wz=Number.isFinite(c?.windZ)?c.windZ*(.88+.12*Math.cos(phase*.65)):(.20+.18*Math.cos(phase*.65))*wind*5.8,dx=wx-v.x,dz=wz-v.z;
    const area=s.area*rec.shapeScale[0]*rec.shapeScale[2]*(1-.30*wet),fx=.60*area*dx*Math.abs(dx)*(1-fraction),fz=.60*area*dz*Math.abs(dz)*(1-fraction);
    const fy=o.kind==="leaf"?Math.min(mass*MODEL_GRAVITY*.90,.16*area*wx*wx*(1-wet))*(1-fraction):0;
    // Archimedes force and hydrodynamic drag. The density ratio makes leaf
    // and seed float, while compact stones settle to the submerged bed.
    const displaced=o.material?s.mass/s.density*rec.shapeScale.reduce((a,v)=>a*v,1):solid/s.density,buoy=displaced*WORLD.liquidDensityKgM3*MODEL_GRAVITY*fraction,drag=mass*9*fraction,current=Number.isFinite(c?.windX)?c.windX*.023:env.weather.wind*.13,currentZ=Number.isFinite(c?.windZ)?c.windZ*.023:0,verticalDrag=drag+(waterDepth>-1&&Math.abs(t.y-waterDepth)<.18?mass*11:0);
    const force={x:fx+(current-v.x)*drag,y:fy+buoy-v.y*verticalDrag,z:fz+(currentZ-v.z)*drag};
    if(fraction>0||Math.abs(force.x)+Math.abs(force.z)>.002||!b.isSleeping())b.addForce(force,Math.abs(force.x)+Math.abs(force.z)>.007||fraction>.01);
    if(o.kind==="leaf"&&wind>.30)b.addTorque({x:0,y:fx*.005*Math.sin(phase),z:fx*.023*Math.cos(phase)},true);
  }
  function step(items,env){
    sync(items,env);updateIce(env);
    const duckCollider=duck.collider(0),present=env.duckPresent!==false;if(duckCollider.isEnabled()!==present)duckCollider.setEnabled(present);
    const y=(env.groundY??bed(env.duckPos,env))+.33*DUCK_SCALE+(env.jump||0)-(env.swim||0)*.15*DUCK_SCALE,translation={x:env.duckPos[0],y,z:env.duckPos[1]},rotation={x:0,y:Math.sin(-env.duckYaw/2),z:0,w:Math.cos(-env.duckYaw/2)};
    if(!duckReady){duck.setTranslation(translation,true);duck.setRotation(rotation,true);duckReady=true;}
    const start=duck.translation(),lookup=new Map(items.map(o=>[o.id,o])),responses=new Map(Array.from(records.values(),r=>[r.id,materialResponse(lookup.get(r.id))]));for(const r of records.values()){r.impactEnergy=0;r.impactImpulse=0;r.impactBuildings=[];}
    for(let sub=1;sub<=MECHANICAL_SUBSTEPS;sub++){
      const f=sub/MECHANICAL_SUBSTEPS;duck.setNextKinematicTranslation({x:start.x+(translation.x-start.x)*f,y:start.y+(translation.y-start.y)*f,z:start.z+(translation.z-start.z)*f});duck.setNextKinematicRotation(rotation);
      for(const rec of records.values()){applyForces(rec,lookup.get(rec.id),env,responses.get(rec.id));rec.beforeImpact=rec.body.linvel();}
      world.step();steps++;
      for(const rec of records.values()){const a=rec.beforeImpact,b=rec.body.linvel(),speed=Math.hypot(a.x,a.y,a.z),change=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);if(speed<.65||change<.55)continue;
        let contact=false;const hits=[];world.contactPairsWith(rec.coll,other=>{contact=true;const idx=buildingHandleIndex.get(other?.handle);if(idx!==undefined&&!hits.includes(idx))hits.push(idx);});
        if(!contact)continue;const mass=rec.body.mass(),energy=Math.min(.5*mass*change*change,.5*mass*(speed*speed+b.x*b.x+b.y*b.y+b.z*b.z));if(energy>.0005){rec.impactEnergy+=energy;rec.impactImpulse+=mass*change;for(const idx of hits)if(!rec.impactBuildings.includes(idx))rec.impactBuildings.push(idx);}
      }
    }
    const lostIds=[];contacts=0;
    for(const rec of records.values()){
      const pose=state(rec,env);
      if(![pose.y,...pose.p,...pose.quaternion,...pose.velocity].every(Number.isFinite)||outsideSolverDomain(pose.p[0],pose.y,pose.p[1])){lostIds.push(rec.id);remove(rec);lost++;continue;}
      rec.contactCount=0;world.contactPairsWith(rec.coll,()=>{contacts++;rec.contactCount++;});pose.contacts=rec.contactCount;poses.set(rec.id,pose);
    }
    return {poses:new Map(poses),lost:lostIds};
  }
  function stats(){return {enabled:true,engine:"Rapier",version:RAPIER.version(),stepSeconds:MECHANICAL_DT,localSeconds:steps*MECHANICAL_DT*WORLD.mechanicalSecondsPerActiveSecond,speedConversion:VELOCITY_TO_MS,energyConversion:MECHANICAL_J,bodies:records.size,steps,contacts,lost,iceEnabled,buildingKeys:buildingKeys.slice(),treeBoles:treeGeometryKeys.map(k=>k?.split(',').slice(0,2).join(',')??null)};}
  function saveState(){
    // Rapier's native snapshot retains sleeping state, momentum, constraints,
    // contacts, collider handles, and the remaining physics integration state.
    const bytes=world.takeSnapshot();let binary="";for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return {version:RAPIER.version(),data:btoa(binary),duck:duck.handle,duckScale:DUCK_SCALE,ice:ice?.handle??null,iceKey,steps,lost,contacts,iceEnabled,duckReady,ground:groundCollider.handle,terrainVersion,ySupportVersion:2,ySupports:transferColliders.map(c=>c.handle),refugeHandles:refugeColliders.map(c=>c.handle),refugeVersion,buildingHandles:buildingParts.map(parts=>parts.map(p=>p.handle)),buildingKeys:buildingKeys.slice(),treeHandles:treeColliders.map(c=>c.handle),treeBroken:treeBroken.slice(),treeGeometryKeys:treeGeometryKeys.slice(),
      records:Array.from(records.values(),r=>({id:r.id,kind:r.kind,body:r.body.handle,coll:r.coll.handle,submerged:r.submerged,sleepCount:r.sleepCount,shapeScale:r.shapeScale.slice(),shapeKey:r.shapeKey,dryMass:r.dryMass,friction:r.friction,restitution:r.restitution,impactEnergy:r.impactEnergy,impactImpulse:r.impactImpulse,impactBuildings:r.impactBuildings.slice(),contactCount:r.contactCount})),
      poses:Array.from(poses.entries())};
  }
  function restoreState(s,items,buildingState=null){
    if(s?.version!==RAPIER.version()||typeof s.data!=="string"||s.data.length>4000000||!Array.isArray(s.records)||!Array.isArray(s.poses)||!Number.isFinite(s.duck)||![s.steps,s.lost,s.contacts].every(n=>Number.isSafeInteger(n)&&n>=0))throw new Error("Invalid physics checkpoint");
    const loose=new Map(items.filter(o=>o.stage==="loose").map(o=>[o.id,o.kind]));
    if(loose.size!==s.records.length||s.records.some(r=>loose.get(r.id)!==r.kind||!Number.isFinite(r.body)||!Number.isFinite(r.coll)))throw new Error("Physics item mismatch");
    const bytes=Uint8Array.from(atob(s.data),c=>c.charCodeAt(0)),next=RAPIER.World.restoreSnapshot(bytes);
    try{const d=next.getRigidBody(s.duck),ic=s.ice===null?null:next.getCollider(s.ice),ground=next.getCollider(s.ground??0),nextRecords=new Map();
      if(!d?.isValid()||!ground?.isValid()||(s.ice!==null&&!ic?.isValid()))throw new Error("Missing terrain physics handles");
       const oldDuck=s.duckScale===undefined;if(!oldDuck&&s.duckScale!==DUCK_SCALE)throw Error("Invalid duck scale");if(oldDuck){const col=d.collider(0);if(!col?.isValid())throw Error("Missing duck collider");col.setShape(new RAPIER.RoundCuboid(.31*DUCK_SCALE,.17*DUCK_SCALE,.20*DUCK_SCALE,.025*DUCK_SCALE));}
      for(const r of s.records){const body=next.getRigidBody(r.body),coll=next.getCollider(r.coll);if(!body?.isValid()||!coll?.isValid()||!specs[r.kind])throw new Error("Missing item physics handles");const spec=specs[r.kind];nextRecords.set(r.id,{...r,s:spec,body,coll,shapeScale:r.shapeScale??[1,1,1],shapeKey:r.shapeKey??"1,1,1",dryMass:r.dryMass??spec.mass,friction:r.friction??spec.friction,restitution:r.restitution??spec.restitution,impactEnergy:r.impactEnergy??0,impactImpulse:r.impactImpulse??0,impactBuildings:r.impactBuildings??[],contactCount:r.contactCount??0});}
      for(let i=0;i<buildingParts.length;i++)for(let j=0;j<buildingParts[i].length;j++){const h=buildingParts[i][j].handle;if(!next.getCollider(h)?.isValid()||(s.buildingHandles&&s.buildingHandles[i]?.[j]!==h))throw Error("Missing building physics handles");}
      const restoredTrees=[];if(s.treeHandles!==undefined){if(!Array.isArray(s.treeHandles)||!Array.isArray(s.treeBroken)||s.treeHandles.length!==s.treeBroken.length||![2,treeSpecs.length].includes(s.treeHandles.length)||s.treeBroken.some(x=>typeof x!=="boolean"))throw Error("Invalid tree collider handles");for(const h of s.treeHandles){const t=next.getCollider(h);if(!t?.isValid())throw Error("Missing tree collider");restoredTrees.push(t);}}else{for(const [x,z,size] of treeSpecs){let hit=null;next.forEachCollider(col=>{const t=col.translation();if(Math.abs(t.x-x)<1e-4&&Math.abs(t.z-z)<1e-4&&Math.abs(t.y-(terrainHeight([x,z])+size*.78))<.02)hit=col;});if(hit)restoredTrees.push(hit);else break;}if(![2,treeSpecs.length].includes(restoredTrees.length))throw Error("Missing legacy tree colliders");}
      if(s.treeGeometryKeys!==undefined&&(!Array.isArray(s.treeGeometryKeys)||s.treeGeometryKeys.length!==restoredTrees.length||s.treeGeometryKeys.some(k=>k!==null&&(typeof k!=="string"||k.split(",").length!==3||k.split(",").some(v=>v===""||!Number.isFinite(Number(v)))||Number(k.split(",")[0])<0||Number(k.split(",")[1])<0))))throw Error("Invalid tree geometry keys");
      const existing=s.ySupportVersion===2&&Array.isArray(s.ySupports)?s.ySupports.map(h=>next.getCollider(h)):null;if(s.ySupportVersion!==undefined&&(s.ySupportVersion!==2||!existing||existing.length!==yTransferBeams.length||existing.some(c=>!c?.isValid())||new Set(s.ySupports).size!==existing.length))throw Error("Missing transfer girder");const savedRefuge=Array.isArray(s.refugeHandles)?s.refugeHandles.map(h=>next.getCollider(h)):null;if(s.refugeHandles!==undefined&&(!savedRefuge||savedRefuge.length!==REFUGE_PARTS.length||savedRefuge.some(c=>!c?.isValid())||new Set(s.refugeHandles).size!==savedRefuge.length))throw Error("Missing refuge physics handles");const oldPier=s.ySupport!==undefined?next.getCollider(s.ySupport):null;if(s.ySupport!==undefined&&!oldPier?.isValid())throw Error("Missing legacy y support");if(oldPier)next.removeCollider(oldPier,true);for(const c of transferColliders)buildingHandleIndex.delete(c.handle);buildingKeys.splice(0,buildingKeys.length,...(s.buildingKeys??letters.map(()=>null)));world.free();world=next;treeColliders=restoredTrees;treeBroken=s.treeBroken?.slice()??restoredTrees.map(()=>false);treeGeometryKeys=s.treeGeometryKeys?.slice()??restoredTrees.map(()=>null);transferColliders=existing||makeTransfer();refugeColliders=savedRefuge||makeRefuge();refugeVersion=s.refugeVersion??-1;for(const c of transferColliders)buildingHandleIndex.set(c.handle,2);if(!existing){buildingKeys[2]=null;if(buildingState)updateBuildings({buildingState});}duck=d;ice=ic;groundCollider=ground;terrainVersion=s.terrainVersion??0;iceKey=s.iceKey;({steps,lost,contacts,iceEnabled,duckReady}=s);if(oldDuck)duckReady=false;records.clear();poses.clear();for(const [k,v] of nextRecords)records.set(k,v);for(const [k,v] of s.poses)poses.set(k,v);
    }catch(err){if(world!==next)next.free();throw err;}
  }
  function expandTerrain(mesh,revision){
    groundCollider.setShape(new RAPIER.TriMesh(new Float32Array(mesh.vertices),new Uint32Array(mesh.indices),RAPIER.TriMeshFlags?.FIX_INTERNAL_EDGES||0));terrainVersion=revision;
    treeSpecs.slice(treeColliders.length).forEach(appendTree);
    // New geometry starts a new contact generation, but rigid bodies and
    // their linear/angular momentum are from the actual old native state.
    for(const r of records.values())r.body.wakeUp();
  }
  return Object.freeze({sync,step,stats,saveState,restoreState,expandTerrain,updateSnags,dispose(){world.free();}});
}
