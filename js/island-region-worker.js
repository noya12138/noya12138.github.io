import {createRegionalWorld} from "./island-regional-world.js?v=0.0.3.0";
import {regionWeather,regionalSettings,parallelRegionalForcing,REGION_DEFAULTS} from "./island-region-weather.js?v=0.0.3.0";
import {regionStatic,regionSnapshot,transferRegion} from "./island-region-snapshot.js?v=0.0.3.0";
import {COLUMN_SCHEMA} from "./island-column.js?v=0.0.3.0";
import {createFluxBatch,BOUNDARY} from "./island-control-volume.js?v=0.0.3.0";
import {openRegionStore} from "./island-region-save.js?v=0.0.3.0";
import {createPhysicalPool} from "./island-region-parallel.js?v=0.0.3.0";
let pool=null,world,settings={...REGION_DEFAULTS},store=null,saveStatus="Local storage unavailable",lastSaved=-1,busy=false;
const send=(kind,data={},arrays=[])=>postMessage({kind,...data},arrays);
function measuredSnapshot(){const start=performance.now(),snap=regionSnapshot(world,regionWeather(world.time,settings,world.terrain.seed)),buffers=transferRegion(snap);snap.performance={...(snap.performance??{}),...pool?.stats(),snapshotMs:performance.now()-start,transferBytes:buffers.reduce((sum,b)=>sum+b.byteLength,0)};return {snap,buffers};}
function snapshot(kind="snapshot"){const {snap,buffers}=measuredSnapshot();send(kind,{snapshot:snap},buffers);}
async function save(){if(!world||!store)return;try{const r=await store.save(world.save({typed:true}),settings);if(r.ok)lastSaved=world.time;saveStatus=r.message;send("save",{...r});}catch(e){send("save",{ok:false,message:"Regional save failed; previous save retained"});}}
self.onmessage=async({data:m})=>{
 if(busy){send("busy",{id:m.id});return;}busy=true;
 try{
  if(m.kind==="init"){
   const requested=m.parallelWorkers??(navigator.hardwareConcurrency>=32?16:navigator.hardwareConcurrency>=16?8:navigator.hardwareConcurrency>=8?4:0);pool=createPhysicalPool({workers:requested});
   let recovered=null;try{store=await openRegionStore();recovered=await store.load();saveStatus=recovered.message;}catch(e){saveStatus="Local storage unavailable";}
   try{world=createRegionalWorld({checkpoint:recovered?.checkpoint??null,seed:recovered?.checkpoint?.seed??12138});settings=regionalSettings({...REGION_DEFAULTS,...recovered?.settings},{},world.time);if(recovered?.checkpoint)lastSaved=world.time;}catch(e){store?.close();store=null;saveStatus="Existing regional save retained; incompatible checkpoint";world=createRegionalWorld();}
   const terrain=regionStatic(world.terrain),{snap,buffers}=measuredSnapshot();send("ready",{terrain,snapshot:snap,saveStatus},[...transferRegion(terrain),...buffers]);
  }else if(m.kind==="step"){
   if(!world)throw Error("World not initialized");const dt=m.dt??60;if(Array.isArray(settings.shades))settings={...settings,shades:settings.shades.filter(q=>q.until>world.time)};const w=regionWeather(world.time+dt*.5,settings,world.terrain.seed);pool.resetStats();const forcingBegin=performance.now(),forcing=await parallelRegionalForcing(world,w,pool),forcingMs=performance.now()-forcingBegin;const result=await world.advanceParallel(dt,forcing,{surfaceSubsteps:Math.max(1,Math.ceil(dt/Number(settings.hydraulicStep)))},pool);result.performance.forcingMs=forcingMs;snapshot();
   if(world.time-lastSaved>=600)await save();
  }else if(m.kind==="configure"){settings=regionalSettings(settings,m.settings,world.time);snapshot();}
  else if(m.kind==="save"){await save();}
  else if(m.kind==="influence"){
    // Local god-mode intervention: physically named external boundary
    // energy, vapor or wind work; shade modifies subsequent absorbed sunlight.
    if(!Number.isSafeInteger(m.cell)||m.cell<0||m.cell>=world.terrain.count)throw Error("Invalid region cell");
    const strength=Math.min(1,Math.max(0,Number(m.strength)||0)),t=world.terrain,radius=6+24*strength,cells=[],weights=[],x=t.x[m.cell],z=t.z[m.cell];
    for(let i=0;i<t.count;i++){const d=Math.hypot(t.x[i]-x,t.z[i]-z);if(d<=radius){cells.push(i);weights.push(Math.max(0,1-d/radius));}}
    const cols=world.columns,batch=createFluxBatch(COLUMN_SCHEMA.length,Math.max(1,cells.length),Math.max(8,cells.length*2)),k=Object.fromEntries(COLUMN_SCHEMA.map((v,i)=>[v.name,i]));
    if(m.force==="heat"||m.force==="cold"){
      for(let j=0;j<cells.length;j++)batch.add(BOUNDARY,cells[j],[k.surfaceH],[(m.force==="heat"?1:-1)*strength*18000*weights[j]],"intervention-heat");
      cols.ledger.stepBatch(batch);cols.equilibrate();
    }else if(m.force==="rain"){
      cols.airMechanics.snapshot();for(let j=0;j<cells.length;j++){const i=cells[j],q=strength*.25*weights[j],h=q*(2450000+1850*cols.airTemp(i));if(q>0)batch.add(BOUNDARY,i,[k.vapor,k.airH],[q,h],"intervention-vapor");}cols.ledger.stepBatch(batch);cols.airMechanics.massExchange({boundary:true});cols.gravity.reconcile({boundary:true,only:["air"]});
    }else if(m.force==="wind"){cols.airMechanics.regionalWind(10*strength,{windX:3+8*strength,windZ:2,renewalSeconds:1,cells,port:"intervention-wind-work"});}
    else if(m.force==="nutrient"){
      for(let j=0;j<cells.length;j++){const i=cells[j],q=.003*strength*weights[j];if(q>0)batch.add(BOUNDARY,i,[k.mineralN,k.mineralP],[q,q/8],"intervention-nutrients");}cols.ledger.stepBatch(batch);cols.gravity.reconcile({boundary:true,only:["mineral"],cells});
    }else if(["stone","seed","leaf"].includes(m.force)){
      if(!world.items.drop(m.cell,m.force,strength))throw Error("Physical item limit reached");
    }else if(m.force==="shade"){const list=Array.isArray(settings.shades)?settings.shades.filter(q=>q.until>world.time):[];settings={...settings,shades:[...list,{x,z,radius,strength,until:world.time+1800}].slice(-12)};}
    else throw Error("Unsupported influence");snapshot();
  }
 }catch(e){send("error",{message:e?.message??String(e),stack:e?.stack??""});}finally{busy=false;send("idle",{id:m.id});}
};
