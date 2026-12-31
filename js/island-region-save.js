// Separate region-only binary checkpoint. Store exact little-endian Float64
// buffers, ledger metadata and clock; no array-to-JSON expansion. gzip when
// available. The checksum covers metadata and all field bytes. IndexedDB uses
// atomic transactions and protects concurrent-tab updates and recoverable saves.
import {ISLAND_VERSION} from "./island-version.js?v=0.0.2.1";
const DB_NAME="noya-island-"+ISLAND_VERSION,STORE="state",MAGIC=0x4e595231,MAX=512*1024*1024;
const table=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);return c>>>0;});
function crc32(bytes){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=(c>>>8)^table[(c^bytes[i])&255];return (c^0xffffffff)>>>0;}
const encoder=new TextEncoder(),decoder=new TextDecoder("utf-8",{fatal:true});
function byteView(a){return new Uint8Array(a.buffer,a.byteOffset,a.byteLength);}
export function packRegionalCheckpoint(checkpoint,settings={}){
 if(!checkpoint||checkpoint.version!==ISLAND_VERSION||!checkpoint.ledger||!Number.isSafeInteger(checkpoint.count)||checkpoint.count<=0)throw Error("Invalid regional snapshot");
 const {fields,...ledger}=checkpoint.ledger,names=ledger.schema.map(p=>p.name);
 if(names.length>400||names.some(k=>!fields[k]||fields[k].length!==checkpoint.count))throw Error("Invalid checkpoint field length");
 const meta=encoder.encode(JSON.stringify({checkpoint:{...checkpoint,ledger},settings,names})),dataLength=checkpoint.count*names.length*8,total=12+meta.length+dataLength+4;
 if(total>MAX)throw Error("Regional checkpoint exceeds binary size limit");
 const buffer=new ArrayBuffer(total),b=new Uint8Array(buffer),d=new DataView(buffer);
 d.setUint32(0,MAGIC,true);d.setUint32(4,meta.length,true);d.setUint32(8,total,true);b.set(meta,12);
 let at=12+meta.length;for(const k of names){const a=fields[k] instanceof Float64Array?fields[k]:Float64Array.from(fields[k]);if(a.some(v=>!Number.isFinite(v)))throw Error("Nonfinite checkpoint field "+k);if(new Uint8Array(new Uint16Array([1]).buffer)[0]===1)b.set(byteView(a),at);else for(let i=0;i<a.length;i++)d.setFloat64(at+i*8,a[i],true);at+=a.byteLength;}
 d.setUint32(total-4,crc32(b.subarray(0,total-4)),true);return b;
}
export function unpackRegionalCheckpoint(raw){
 const bytes=raw instanceof Uint8Array?raw:new Uint8Array(raw);if(bytes.length<16||bytes.length>MAX)throw Error("Invalid regional binary size");const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(d.getUint32(0,true)!==MAGIC||d.getUint32(8,true)!==bytes.length||crc32(bytes.subarray(0,-4))!==d.getUint32(bytes.length-4,true))throw Error("Regional checkpoint checksum mismatch");
 const size=d.getUint32(4,true);if(size>bytes.length-16)throw Error("Invalid checkpoint header");const h=JSON.parse(decoder.decode(bytes.subarray(12,12+size))),cp=h.checkpoint,names=h.names,n=cp?.count;
 if(cp?.version!==ISLAND_VERSION||!Number.isSafeInteger(n)||n<=0||!Array.isArray(names)||!cp.ledger?.schema||JSON.stringify(names)!==JSON.stringify(cp.ledger.schema.map(p=>p.name))||12+size+8*n*names.length+4!==bytes.length)throw Error("Invalid regional checkpoint schema");
 const fields={};let at=12+size;for(const k of names){const a=new Float64Array(n);if(new Uint8Array(new Uint16Array([1]).buffer)[0]===1)byteView(a).set(bytes.subarray(at,at+8*n));else for(let i=0;i<n;i++)a[i]=d.getFloat64(at+i*8,true);if(a.some(v=>!Number.isFinite(v)))throw Error("Nonfinite stored regional field");fields[k]=a;at+=n*8;}
 return {checkpoint:{...cp,ledger:{...cp.ledger,fields}},settings:h.settings??{}};
}
export async function encodeRegionalRecord(checkpoint,settings={}){
 const bytes=packRegionalCheckpoint(checkpoint,settings),raw=new Blob([bytes]),gzip=typeof CompressionStream!=="undefined";
 const blob=gzip?await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob():raw;
 return {format:1,codec:gzip?"gzip":"raw",blob,revision:checkpoint.intervals,seed:checkpoint.seed,savedAt:Date.now(),id:globalThis.crypto?.randomUUID?.()??Date.now()+"-"+Math.random()};
}
export async function decodeRegionalRecord(record){
 if(record?.format!==1||!(record.blob instanceof Blob)||!["raw","gzip"].includes(record.codec)||record.blob.size>MAX)throw Error("Unsupported regional record");
 const bytes=record.codec==="gzip"?new Uint8Array(await new Response(record.blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()):new Uint8Array(await record.blob.arrayBuffer());
 const data=unpackRegionalCheckpoint(bytes);if(data.checkpoint.seed!==record.seed||data.checkpoint.intervals!==record.revision)throw Error("Regional record metadata mismatch");return data;
}
const completed=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error??Error("Regional transaction aborted"));});
const result=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
export async function openRegionStore(idb=globalThis.indexedDB){
 if(!idb)throw Error("Local IndexedDB unavailable");const open=idb.open(DB_NAME,1);open.onupgradeneeded=()=>open.result.createObjectStore(STORE);const db=await result(open);
 let expected=null,accepted=null,blocked=false,revision=-1;
 async function load(){
  const t=db.transaction(STORE,"readonly"),done=completed(t),s=t.objectStore(STORE),[current,backup]=await Promise.all([result(s.get("current")),result(s.get("backup"))]);await done;expected=current?.id??null;
  for(const [r,isBackup] of [[current,false],[backup,true]])if(r)try{const decoded=await decodeRegionalRecord(r);accepted=r;revision=r.revision;return {...decoded,message:isBackup?"Recovered regional backup":"Regional save restored"};}catch{}
  if(current||backup){blocked=true;return {message:"Regional save damaged; previous data protected",blocked};}return {message:"Independent regional autosave ready"};
 }
 async function save(checkpoint,settings){
  if(blocked)return {ok:false,message:"Regional autosave paused; data protected"};if(checkpoint.intervals<revision)return {ok:false,message:"Older checkpoint not written"};
  const record=await encodeRegionalRecord(checkpoint,settings),t=db.transaction(STORE,"readwrite"),done=completed(t),s=t.objectStore(STORE),current=await result(s.get("current"));
  if((current?.id??null)!==expected){blocked=true;await done;return {ok:false,message:"Another tab saved; regional autosave paused"};}
  if(accepted)s.put(accepted,"backup");s.put(record,"current");await done;expected=record.id;accepted=record;revision=record.revision;return {ok:true,message:"Regional world saved locally",bytes:record.blob.size};
 }
 return {load,save,close:()=>db.close()};
}
