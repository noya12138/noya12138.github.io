import {packCheckpoint,unpackCheckpoint} from "./island-save-codec.js?v=0.1.11.2";
// Local, versioned and checksummed checkpoints. No account or network transfer.
// localStorage.setItem replaces one complete string atomically. Retain the
// last verified checkpoint separately, and never overwrite a newer tab's save.
export const SAVE_KEY="noya.island.checkpoint.v1",BACKUP_KEY=SAVE_KEY+".backup";
const LIMIT=3500000;
function hash(value){let h=2166136261;for(let i=0;i<value.length;i++){h=Math.imul(h^value.charCodeAt(i),16777619);}return (h>>>0).toString(16).padStart(8,"0");}
export function encodeCheckpoint(checkpoint,now=Date.now()){
  const payload=JSON.stringify(checkpoint);
  if(payload.length>LIMIT)throw new Error("Checkpoint exceeds storage limit");
  if(payload.length>=100000){const packed=packCheckpoint(payload);if(packed.payload.length<payload.length*.90)return JSON.stringify({format:2,codec:"lz4-block",version:checkpoint.version,savedAt:now,checksum:hash(payload),...packed});}
  return JSON.stringify({format:1,savedAt:now,checksum:hash(payload),payload});
}
export function decodeCheckpoint(raw){
  if(typeof raw!=="string"||raw.length>LIMIT*1.3)throw new Error("Invalid checkpoint size");
  const e=JSON.parse(raw);
  if(![1,2].includes(e?.format)||!Number.isFinite(e.savedAt)||typeof e.payload!=="string")throw new Error("Damaged or incompatible checkpoint");
  const plain=e.format===2&&e.codec==="lz4-block"?unpackCheckpoint(e.payload,e.size):e.format===1?e.payload:null;
  if(plain===null||plain.length>LIMIT||hash(plain)!==e.checksum)throw new Error("Damaged or incompatible checkpoint");
  const checkpoint=JSON.parse(plain);if(e.format===2&&e.version!==checkpoint.version)throw Error("Checkpoint version mismatch");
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
  function commitEncoded(next,currentRevision,{force=false}={}){
    if(blocked)return {ok:false,message:"Autosave paused · stored data protected"};
    if(!Number.isSafeInteger(currentRevision)||typeof next!=="string"||next.length>LIMIT*1.3)return {ok:false,message:"Invalid checkpoint · previous save retained"};
    if(currentRevision<revision||!force&&currentRevision===revision)return {ok:true,skipped:true};
    try{
      if(storage.getItem(SAVE_KEY)!==initial){blocked=true;return {ok:false,message:"Autosave paused · another tab saved"};}
      if(lastGood!==null&&storage.getItem(BACKUP_KEY)!==lastGood)storage.setItem(BACKUP_KEY,lastGood);
      storage.setItem(SAVE_KEY,next);
      lastGood=initial=next;revision=currentRevision;
      return {ok:true,message:"Saved locally · "+new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"})};
    }catch{return {ok:false,message:"Autosave failed · previous save retained"};}
  }
  function save(world,{force=false}={}){
    if(blocked)return {ok:false,message:"Autosave paused · stored data protected"};
    const state=world.snapshot();
    if(!state.physics?.enabled)return {ok:false,message:"Waiting for 3D world"};
    if(!force&&state.revision===revision)return {ok:true,skipped:true};
    try{return commitEncoded(encodeCheckpoint(world.saveState()),state.revision,{force});}
    catch{return {ok:false,message:"Autosave failed · previous save retained"};}
  }
  return {options,accept,save,commitEncoded};
}
