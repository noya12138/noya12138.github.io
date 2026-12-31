import test from 'node:test';
import assert from 'node:assert/strict';
import {faceGraph,createVolumeLedger,createFluxBatch,BOUNDARY} from '../js/island-control-volume.js';
import {BIO_FIELDS,initialBio} from '../js/island-biochemical.js';
import {EROSION_FIELDS,initialRegionalErosion,createRegionalErosion,settlingVelocity,SEDIMENT_PHYSICS} from '../js/island-regional-erosion.js';
const schema=[{name:'surfaceWater',group:'water'},{name:'surfaceIce',group:'water'},{name:'surfaceH',group:'energy',nonnegative:false},{name:'buildingMass',group:'solidMass'},{name:'buildingDebrisMass',group:'solidMass'},{name:'buildingDebrisH',group:'energy',nonnegative:false},{name:'buildingDebrisG',group:'energy',nonnegative:false},{name:'detritusInert',group:'solidMass'},...BIO_FIELDS,...EROSION_FIELDS],k=Object.fromEntries(schema.map((x,i)=>[x.name,i]));
function fixture({z=[4,1],water=[250,100],plant=0,ice=[0,0],build=[0,0],temp=15,rootWet=0}={}){
 const n=z.length,terrain={width:n,height:1,count:n,cellSizeM:1,graph:faceGraph(n,1),cellGrid:Int32Array.from(z,(_,i)=>i),elevation:Float64Array.from(z),slope:new Float64Array(n),stats:{},habitat:new Uint8Array(n),poolCover:new Uint8Array(n),porosity:new Float64Array(n).fill(.43),hydraulicK:new Float64Array(n).fill(1e-5),waterDepths:{root:new Float64Array(n).fill(rootWet)}},geometry=initialRegionalErosion(terrain,temp);
 const initial={...initialBio(n,{airVolume:50,initialTemp:temp,plantC:plant,litterC:.8,mineralN:.02,mineralP:.005}),...geometry.initial,surfaceWater:water,surfaceIce:ice,surfaceH:Float64Array.from(water,(w,i)=>(144000+4186*w+2100*ice[i])*temp),buildingMass:build};
 const ledger=createVolumeLedger(n,schema,initial),f=ledger.fields,columns={ledger,mat:{surface:144000},area:1,precipitationLiquid:new Float64Array(n),local:(_,i)=>({liquid:f.surfaceWater[i],ice:f.surfaceIce[i],T:f.surfaceH[i]/(144000+4186*f.surfaceWater[i]+2100*f.surfaceIce[i])})},erosion=createRegionalErosion({columns,schema,terrain,geometry});
 function hydraulic(dt,packets){
  const from=[],to=[],waterKg=[],headFrom=[],headTo=[],depth=[],donorWaterKg=[],batch=createFluxBatch(schema.length);
  for(const [a,b,m,headB] of packets){from.push(a);to.push(b);waterKg.push(m);const d=f.surfaceWater[a]/1000;donorWaterKg.push(f.surfaceWater[a]);depth.push(d);headFrom.push(terrain.elevation[a]+d);headTo.push(headB??(b<0?0:terrain.elevation[b]+f.surfaceWater[b]/1000));batch.add(a,b,[k.surfaceWater,k.surfaceH],[m,m*4186*columns.local('surface',a).T],b===BOUNDARY?'test-water-out':null);}
  if(packets.length)ledger.stepBatch(batch);
  erosion.captureWaterFlux({dt,from,to,waterKg,headFrom,headTo,depth,donorWaterKg});
 }
 const step=(dt,packets)=>{erosion.beginInterval(dt);hydraulic(dt,packets);return erosion.finishInterval(dt);};
 function check(){const a=erosion.audit();assert(a.maxElevationError<1e-12,JSON.stringify(a));assert(a.maxGravityError<1e-8,JSON.stringify(a));for(const q of Object.values(ledger.audit().conserved))assert(Math.abs(q.residual)<Math.max(1e-8,Math.abs(q.initial)*1e-12),JSON.stringify(q));return a;}
 return {terrain,columns,f,ledger,erosion,geometry,step,check};
}
test('grain settling is dimensional; fine particles persist longer than coarse grains',()=>{
 const f=settlingVelocity(SEDIMENT_PHYSICS.fineDiameterM),c=settlingVelocity(SEDIMENT_PHYSICS.coarseDiameterM);
 assert(f>0&&c>0&&c/f>20);assert(f<.002&&c<.1);console.log('Grain settling m/s',f,c);
});
test('closed hillside erosion changes real ground elevations, moves organic nutrients, and conserves all stocks',()=>{
 const w=fixture(),prior=w.terrain.elevation.slice(),r=w.step(60,[[0,1,50]]);
 assert(r.detachedKg>0&&r.transportedKg>0&&r.depositedKg>0);assert(w.terrain.elevation[0]<prior[0]);assert(w.terrain.elevation[1]>prior[1]);assert(w.f.litterC[0]<.8);assert(w.f.litterC[1]>.8);assert(r.changedCells.length===2);
 const a=w.check();assert(a.maxIncisionM>0&&a.maxDepositionM>0);console.log('Closed storm',r,a);
});
test('zero accepted runoff cannot mobilize sediment; ice, roots and foundations suppress detachment',()=>{
 const moderate={z:[1.08,1],water:[40,20]},bare=fixture(moderate),gentle=fixture({z:[1,1],water:[100,100]}),rooted=fixture({...moderate,plant:2}),frozen=fixture({...moderate,ice:[2000,0]}),built=fixture({...moderate,build:[600,0]});
 const a=bare.step(60,[[0,1,10]]),g=gentle.step(60,[]),r=rooted.step(60,[[0,1,10]]),f=frozen.step(60,[[0,1,10]]),b=built.step(60,[[0,1,10]]); console.log("Protection test kg",a.detachedKg,r.detachedKg,f.detachedKg,b.detachedKg);
 assert.equal(g.detachedKg,0);assert.equal(g.changedCells.length,0);assert(r.detachedKg<a.detachedKg*.4);assert(f.detachedKg<a.detachedKg*.1);assert(b.detachedKg<a.detachedKg*.1);
 for(const w of [bare,gentle,rooted,frozen,built])w.check();
});
test('an actual open outlet exports dry sediment, attached nutrients and energy in one boundary ledger',()=>{
 const w=fixture({z:[3],water:[250],ice:[0],build:[0]}),r=w.step(60,[[0,BOUNDARY,80,0]]),a=w.ledger.audit(),p=a.ports['sediment-out'];
 assert(r.exportedKg>0&&p.suspendedFine+p.suspendedCoarse<0);assert(p.sedimentC<0&&p.sedimentMineralP<0&&p.suspendedSedimentG<0);w.check();
});
test('settling continues when runoff ceases; final geometry reconstructs exactly from same-version stored bed mass',()=>{
 const w=fixture({z:[4,1],water:[250,500]});w.step(2,[[0,1,35]]);const before=w.erosion.audit().suspendedKg;assert(before>0);w.step(600,[]);assert(w.erosion.audit().suspendedKg<before);w.check();
 const saved=w.ledger.save(),v=fixture({z:[4,1],water:[250,500]});v.erosion.restoreGeometry(saved.fields,w.erosion.geometryRevision);v.ledger.restore(saved);assert.deepEqual(v.terrain.elevation,w.terrain.elevation);v.check();assert.equal(v.erosion.geometryRevision,w.erosion.geometryRevision);
});
test('rain splash uses actual measured rain and erosion produces finite terrain rather than a fixed puddle map',()=>{
 const w=fixture({z:[4,1],water:[2,2]});w.columns.precipitationLiquid[0]=10;const r=w.step(60,[]);assert(r.raindropWorkJ>0&&r.detachedKg>0);assert(w.f.bedFine[0]>=0&&w.f.bedCoarse[0]>=0);w.check();
});


test('deposited porous mineral bed takes actual overlying water while erosion releases its bound pore water',()=>{
 const w=fixture({rootWet:.14}),before=w.f.bedPoreWater.slice(),baseK=w.terrain.surfaceHydraulicK.slice();
 const r=w.step(60,[[0,1,50]]);assert(r.detachedKg>0&&r.depositedKg>0);assert(w.f.bedPoreWater[0]<before[0]);assert(w.f.bedPoreWater[1]>before[1]);assert(w.check().maxPoreExcessKg<1e-9);
 assert(w.terrain.surfaceHydraulicK.some((v,i)=>v!==baseK[i]));
 const batch=createFluxBatch(schema.length);batch.add(1,BOUNDARY,[k.surfaceWater,k.surfaceH],[20,20*4186*w.columns.local('surface',1).T],'support-test-water');w.ledger.stepBatch(batch);
 assert(w.erosion.audit().maxGravityError>0);w.erosion.settleSupport();w.check();
});
test('bed pores freeze and thaw through the real latent heat account without adding water',()=>{
 const w=fixture({rootWet:.18}),before=w.f.bedPoreWater[0],batch=createFluxBatch(schema.length),remove=w.f.bedSedimentH[0]+before*333700*.5;
 batch.add(0,BOUNDARY,[k.bedSedimentH],[remove],'bed-cooling');w.ledger.stepBatch(batch);w.step(2,[]);
 assert(w.f.bedPoreIce[0]>before*.49&&w.f.bedPoreIce[0]<before*.51);assert(Math.abs(w.f.bedPoreIce[0]+w.f.bedPoreWater[0]-before)<1e-10);w.check();
});
test('accepted real hydrology face packets evolve the ground for five intervals with closed global SI and derived ledgers',async()=>{
 const {makeColumns,COLUMN_SCHEMA}=await import('../js/island-column.js'),{createRegionalHydrology}=await import('../js/island-regional-hydrology.js'),n=9;
 const terrain={width:3,height:3,count:n,cellSizeM:1,graph:faceGraph(3,3),cellGrid:Int32Array.from({length:n},(_,i)=>i),elevation:Float64Array.from([5,4.6,4,4.4,3.8,3,3.7,3,2]),slope:new Float64Array(n),stats:{},habitat:new Uint8Array(n),poolCover:new Uint8Array(n),porosity:new Float64Array(n).fill(.43),hydraulicK:new Float64Array(n).fill(1e-5),waterDepths:{root:new Float64Array(n).fill(.14)}},g=initialRegionalErosion(terrain,16);
 const columns=makeColumns({count:n,terrainGeometry:{elevation:terrain.elevation},initialTemp:16,builtInitial:g.initial,waterDepths:{surface:[.09,.03,.01,.04,.02,.01,.015,.01,.006],root:.14,vadose:.12,aquifer:.15},biology:{litterC:.8,mineralN:.02,mineralP:.004}}),er=createRegionalErosion({columns,schema:COLUMN_SCHEMA,terrain,geometry:g}),h=createRegionalHydrology({columns,schema:COLUMN_SCHEMA,terrain,erosion:er});
 let detached=0,deposited=0;
 for(let j=0;j<5;j++){
  er.beginInterval(60);h.step(60,{surfaceSubsteps:30,open:false});const s=er.finishInterval(60);er.settleSupport();const a=er.audit(),grav=columns.gravity.maxError();detached+=s.detachedKg;deposited+=s.depositedKg;
  assert(a.maxGravityError<1e-7&&a.maxPoreExcessKg<1e-7&&a.maxElevationError<1e-12&&grav<1e-6);
  for(const x of Object.values(columns.ledger.audit().conserved))assert(Math.abs(x.residual)<Math.max(1e-6,Math.abs(x.initial)*1e-12),JSON.stringify(x));
 }
 assert(detached>0&&deposited>0);console.log('Actual closed 9-cell 300 s hydrology/erosion kg',detached,deposited);
});

test('known stone wear and mortar gradually mix into finite mineral beds, but mixed animal detritus is not misclassified',()=>{
 const w=fixture({z:[1.08,1],water:[100,80],plant:2}),dry=fixture({z:[1.08,1],water:[0,0],plant:2});
 const addDebris=v=>{
  const b=createFluxBatch(schema.length),z=v.terrain.elevation[0];b.add(BOUNDARY,0,[k.stoneWearMass,k.stoneWearH,k.stoneWearG,k.buildingDebrisMass,k.buildingDebrisH,k.buildingDebrisG,k.detritusInert],[2,2*800*15,2*9.81*z,5,5*880*15,5*9.81*z,3],'known-material-fixture');v.ledger.stepBatch(b);
 };
 addDebris(w);addDebris(dry);
 const wet=w.step(300,[[0,1,10]]),r=dry.step(300,[]);
 assert(wet.incorporatedStoneKg>r.incorporatedStoneKg&&wet.incorporatedMortarKg>r.incorporatedMortarKg);assert(wet.incorporatedStoneKg<2&&wet.incorporatedMortarKg<5);
 assert(Math.abs(w.f.stoneWearMass[0]-(2-wet.incorporatedStoneKg))<1e-12);assert(Math.abs(w.f.buildingDebrisMass[0]-(5-wet.incorporatedMortarKg))<1e-12);
 assert.equal(w.f.detritusInert[0],3);assert.equal(dry.f.detritusInert[0],3);
 assert(wet.looseEntrainedKg>0);w.check();dry.check();console.log('Known mineral fragments mixed kg wet versus dry',wet.incorporatedStoneKg,wet.incorporatedMortarKg,r.incorporatedStoneKg,r.incorporatedMortarKg);
});
test('erosion exposes time-averaged accepted-flow shear, which resets for quiet intervals and restores exactly',()=>{
 const w=fixture();w.step(60,[[0,1,50]]);const shear=Float64Array.from(w.terrain.surfaceShearPa);assert(shear[0]>0&&shear[1]===0);
 w.step(60,[]);assert(w.terrain.surfaceShearPa.every(x=>x===0));w.erosion.restoreHydraulicShear(shear);assert.deepEqual(w.terrain.surfaceShearPa,shear);
 assert.throws(()=>w.erosion.restoreHydraulicShear([NaN,0]));assert.throws(()=>w.erosion.restoreHydraulicShear([1]));
});
