import {ACTIVE_LAYOUT} from "./island-layout.js?v=worker-1";
import {packCheckpoint,unpackCheckpoint} from "./island-save-codec.js?v=behavior-1";
// Local, versioned and checksummed checkpoints. No account or network transfer.
// localStorage.setItem replaces one complete string atomically. Retain the
// last verified checkpoint separately, and never overwrite a newer tab's save.
export const SAVE_KEY="noya.island.checkpoint.v1"+(ACTIVE_LAYOUT.expanded?"."+ACTIVE_LAYOUT.id:""),BACKUP_KEY=SAVE_KEY+".backup";
const limitFor=layout=>layout==="mosaic"?11500000:layout==="expanded"?6500000:3500000;const LIMIT=limitFor(ACTIVE_LAYOUT.id);
function hash(value){let h=2166136261;for(let i=0;i<value.length;i++){h=Math.imul(h^value.charCodeAt(i),16777619);}return (h>>>0).toString(16).padStart(8,"0");}
export function encodeCheckpoint(checkpoint,now=Date.now()){
  const payload=JSON.stringify(checkpoint);
  if(payload.length>LIMIT)throw new Error("Checkpoint exceeds storage limit");
  if(payload.length>=100000){const packed=packCheckpoint(payload);if(packed.payload.length<payload.length*.90)return JSON.stringify({format:2,codec:"lz4-block",version:checkpoint.version,savedAt:now,checksum:hash(payload),...packed});}
  return JSON.stringify({format:1,savedAt:now,checksum:hash(payload),payload});
}
export function decodeCheckpoint(raw,{layout=ACTIVE_LAYOUT.id}={}){
  const max=limitFor(layout);if(typeof raw!=="string"||raw.length>max*1.3)throw new Error("Invalid checkpoint size");
  const e=JSON.parse(raw);
  if(![1,2].includes(e?.format)||!Number.isFinite(e.savedAt)||typeof e.payload!=="string")throw new Error("Damaged or incompatible checkpoint");
  const plain=e.format===2&&e.codec==="lz4-block"?unpackCheckpoint(e.payload,e.size):e.format===1?e.payload:null;
  if(plain!==null&&plain.length>max)throw new Error("Invalid checkpoint size");if(plain===null||hash(plain)!==e.checksum)throw new Error("Damaged or incompatible checkpoint");
  const checkpoint=JSON.parse(plain);if((checkpoint.core?.layout??"compact")!==layout)throw Error("Incompatible island layout");if(e.format===2&&e.version!==checkpoint.version)throw Error("Checkpoint version mismatch");
  if(![1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19].includes(checkpoint?.version)||!Number.isInteger(checkpoint.seed)||checkpoint.seed<0||checkpoint.seed>0xffffffff||!checkpoint.physics)throw new Error("Unsupported checkpoint");
  return {checkpoint,savedAt:e.savedAt};
}
export function createIslandSave(storage){
  let initial=null,backup=null,blocked=false,lastGood=null,revision=-1;
  const options=[];
  try{
    if(!storage)throw new Error("Storage unavailable");
    initial=storage.getItem(SAVE_KEY);backup=storage.getItem(BACKUP_KEY);
    // An older open page must not overwrite a newer-format checkpoint.
    for(const raw of [initial,backup])if(raw!==null){try{const e=JSON.parse(raw);if(e.format>2||(e.format===2&&e.version>19)||(e.format===1&&typeof e.payload==="string"&&hash(e.payload)===e.checksum&&JSON.parse(e.payload).version>19))blocked=true;}catch{}}
    for(const [raw,isBackup] of [[initial,false],[backup,true]])if(raw!==null){try{options.push({...decodeCheckpoint(raw),raw,isBackup});}catch{}}
  }catch{blocked=true;}
  // A damaged/future save is retained, never silently replaced by a new world.
  if((initial!==null||backup!==null)&&!options.length)blocked=true;
  function accept(option,world){
    if(option){lastGood=option.raw;revision=world.snapshot().revision;return blocked?"World restored · autosave paused":option.isBackup?"Recovered backup":"World restored";}
    if(initial!==null||backup!==null)blocked=true;
    return blocked?"Save unavailable · existing data retained":"Local autosave ready";
  }
  function save(world,{force=false,prepared=null}={}){
    if(blocked)return {ok:false,message:"Autosave paused · stored data protected"};
    if(!world.snapshot().physics?.enabled)return {ok:false,message:"Waiting for 3D world"};
    if(world.snapshot().revision<revision||!force&&world.snapshot().revision===revision)return {ok:true,skipped:true};
    try{
      if(storage.getItem(SAVE_KEY)!==initial){blocked=true;return {ok:false,message:"Autosave paused · another tab saved"};}
      const next=prepared??encodeCheckpoint(world.saveState());
      // Backup failure (quota, security) must not destroy the current save.
      if(lastGood!==null&&storage.getItem(BACKUP_KEY)!==lastGood)storage.setItem(BACKUP_KEY,lastGood);
      storage.setItem(SAVE_KEY,next);
      lastGood=initial=next;revision=world.snapshot().revision;
      return {ok:true,message:"Saved locally · "+new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"})};
    }catch{return {ok:false,message:"Autosave failed · previous save retained"};}
  }
  function savePrepared(raw,rev,{force=false}={}){if(typeof raw!=="string"||!Number.isSafeInteger(rev)||rev<0)return {ok:false,message:"Invalid prepared checkpoint"};return save({snapshot:()=>({revision:rev,physics:{enabled:true}})},{force,prepared:raw});}
  return {options,accept,save,savePrepared};
}


// Expanded native Rapier checkpoints can exceed the shared localStorage
// quota with two generations. Keep them in a separate IndexedDB database;
// primary and backup are committed in the same transaction. Classic keys
// and their existing synchronous behavior are not touched.
export function createExpandedIslandSave(indexedDB){
 const options=[];let db=null,initial=null,backup=null,blocked=false,lastGood=null,revision=-1,pending=false;
 const ready=new Promise(resolve=>{
  if(!indexedDB){blocked=true;resolve();return;}
  let request;try{request=indexedDB.open("noya-island-"+ACTIVE_LAYOUT.id+"-v1",1);}catch{blocked=true;resolve();return;}
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("checkpoints"))request.result.createObjectStore("checkpoints");};
  request.onerror=request.onblocked=()=>{blocked=true;resolve();};
  request.onsuccess=()=>{
   db=request.result;db.onversionchange=()=>{blocked=true;db.close();};
   try{const tx=db.transaction("checkpoints","readonly"),store=tx.objectStore("checkpoints"),a=store.get(SAVE_KEY),b=store.get(BACKUP_KEY);
    tx.oncomplete=()=>{initial=a.result??null;backup=b.result??null;
     for(const [raw,isBackup] of [[initial,false],[backup,true]])if(raw!==null){try{const e=JSON.parse(raw);if(e.format>2||(e.format===2&&e.version>19)||(e.format===1&&typeof e.payload==="string"&&hash(e.payload)===e.checksum&&JSON.parse(e.payload).version>19))blocked=true;}catch{}
      try{options.push({...decodeCheckpoint(raw),raw,isBackup});}catch{}}
     if((initial!==null||backup!==null)&&!options.length)blocked=true;resolve();
    };tx.onerror=tx.onabort=()=>{blocked=true;resolve();};
   }catch{blocked=true;resolve();}
  };
 });
 function accept(option,world){if(option){lastGood=option.raw;revision=world.snapshot().revision;return blocked?"Expanded restore — autosave paused":option.isBackup?"Expanded backup restored":"Expanded world restored";}if(initial!==null||backup!==null)blocked=true;return blocked?"Expanded save unavailable — earlier data retained":"Expanded autosave ready";}
 async function save(world,{force=false,prepared=null}={}){
  await ready;
  if(blocked||!db)return {ok:false,message:"Expanded autosave paused — stored data protected"};
  if(pending)return {ok:true,skipped:true};
  if(!world.snapshot().physics?.enabled)return {ok:false,message:"Waiting for 3D world"};
  const rev=world.snapshot().revision;if(rev<revision||!force&&rev===revision)return {ok:true,skipped:true};
  let next;try{next=prepared??encodeCheckpoint(world.saveState());}catch{return {ok:false,message:"Expanded checkpoint failed — previous save retained"};}
  pending=true;return new Promise(resolve=>{
   let conflict=false,prior=lastGood;
   const finish=result=>{pending=false;resolve(result);};
   try{const tx=db.transaction("checkpoints","readwrite"),store=tx.objectStore("checkpoints"),existing=store.get(SAVE_KEY);
    existing.onsuccess=()=>{if((existing.result??null)!==initial){conflict=true;blocked=true;tx.abort();return;}if(prior!==null)store.put(prior,BACKUP_KEY);store.put(next,SAVE_KEY);};
    tx.oncomplete=()=>{lastGood=initial=next;revision=rev;finish({ok:true,message:"Expanded world saved locally"});};
    tx.onabort=tx.onerror=()=>finish({ok:false,message:conflict?"Expanded autosave paused — another tab saved":"Expanded autosave failed — previous save retained"});
   }catch{finish({ok:false,message:"Expanded autosave failed — previous save retained"});}
  });
 }
 function savePrepared(raw,rev,{force=false}={}){if(typeof raw!=="string"||!Number.isSafeInteger(rev)||rev<0)return Promise.resolve({ok:false,message:"Invalid prepared checkpoint"});return save({snapshot:()=>({revision:rev,physics:{enabled:true}})},{force,prepared:raw});}
 return {ready,options,accept,save,savePrepared,canBootstrap:()=>!blocked&&initial===null&&backup===null};
}
// A read-only source for a one-time expansion. Never modifies localStorage;
// current is preferred, backup can be tried if current fails validation.
export function classicExpansionSources(storage){
 const options=[];let present=false;
 if(!storage)return {options,present:false};
 try{for(const [k,isBackup] of [["noya.island.checkpoint.v1",false],["noya.island.checkpoint.v1.backup",true]]){const raw=storage.getItem(k);if(raw===null)continue;present=true;try{options.push({...decodeCheckpoint(raw,{layout:"compact"}),isBackup});}catch{}}}catch{return {options,present:true};}
 return {options,present};
}
