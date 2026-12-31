// The coordinator owns the only mutable Float64 world. A fixed set of workers
// evaluates independent chunks of the same immutable stage snapshot. Results
// are copied back by chunk start index, regardless of completion order. No
// SharedArrayBuffer, independently advanced island, or parallel ledger writes.
import {hydraulicProposalChunk} from "./island-region-parallel-hydraulic.js?v=0.0.3.0";
import {cloudProposalChunk} from "./island-region-parallel-cloud.js?v=0.0.3.0";
import {regionalFieldChunk} from "./island-region-weather.js?v=0.0.3.0";
export function evaluatePhysicalChunk(kind,fields,params){
 return kind==="regional-forcing"?regionalFieldChunk(fields,params):kind.startsWith("cloud-")?cloudProposalChunk(kind,fields,params):hydraulicProposalChunk(kind,fields,params);
}
export function runPhysicalStages(iterator){let next=iterator.next();while(!next.done){const t=next.value;next=iterator.next(evaluatePhysicalChunk(t.kind,t.fields,t.params));}return next.value;}
export async function runParallelPhysicalStages(iterator,pool){let next=iterator.next();while(!next.done){const data=await pool.run(next.value);next=iterator.next(data);}return next.value;}
const allowedWorkers=[0,4,8,16];
export function createPhysicalPool({workers=4,makeWorker=()=>new Worker(new URL("./island-region-parallel-task.js?v=0.0.3.0",import.meta.url),{type:"module"})}={}){
 if(!allowedWorkers.includes(workers))throw Error("Unsupported regional worker count");
 let slots=[],counter=0,closed=false,failed=false,busy=false,stageMs=0,stages=0,dispatches=0,bytesSent=0,bytesReturned=0;
 function dispose(){for(const s of slots){if(s.pending){s.pending.reject(Error("Physical task worker stopped"));s.pending=null;}s.worker.terminate();}slots=[];}
 function start(){if(slots.length||closed||failed||!workers)return;
   try{for(let i=0;i<workers;i++){
     const worker=makeWorker(),s={worker,pending:null};slots.push(s);
     const message=data=>{const p=s.pending;if(!p||data.id!==p.id)return;s.pending=null;if(data.error)p.reject(Error(data.error));else p.resolve(data.result);};
     const error=e=>{if(s.pending){s.pending.reject(Error(e?.message??"Physical task failed"));s.pending=null;}failed=true;};
     if(typeof worker.addEventListener==="function"){worker.addEventListener("message",e=>message(e.data));worker.addEventListener("error",error);worker.addEventListener("messageerror",error);}
     else{worker.on("message",message);worker.on("error",error);worker.on("exit",code=>{if(code!==0&&!closed)error(Error("Physical task exited "+code));});}
   }}catch(e){failed=true;dispose();}
 }
 function ask(s,kind,fields,params){const id=++counter,transfer=Object.values(fields).filter(ArrayBuffer.isView).map(a=>a.buffer);return new Promise((resolve,reject)=>{s.pending={id,resolve,reject};try{s.worker.postMessage({id,kind,fields,params},transfer);}catch(e){s.pending=null;reject(e);}});}
 async function run({kind,fields,params,count}){
   const begin=performance.now();if(busy)throw Error("Overlapping physical task stages");busy=true;
   let output;
   try{
    if(closed)throw Error("Closed physical task pool");
    // Sparse cloud operations spend most time scanning zeros; avoid
    // transferring megabytes when too few cells contain condensate.
    let parallel=count>=1024;
    if(parallel&&(kind==="cloud-evaporate"||kind==="cloud-precipitate")){
      let active=0;for(let i=0;i<count&&active<2048;i++)if(fields.cloud[i]+fields.cloudIce[i]>0)active++;
      parallel=active>=2048;
    }
    if(workers&&parallel&&!failed)start();
    if(!slots.length||failed||!parallel)return output=evaluatePhysicalChunk(kind,fields,params);
    dispatches++;
    const n=Math.min(slots.length,count),jobs=[];
    // Ownership transfer applies only to stage-specific copies. The sole
    // authoritative field arrays are never detached or concurrently mutated.
    for(let j=0;j<n;j++){
      const first=Math.floor(j*count/n),last=Math.floor((j+1)*count/n),chunk={};
      for(const [name,a] of Object.entries(fields)){if(a){if(!ArrayBuffer.isView(a)||a.length!==count)throw Error("Invalid chunk field "+name);chunk[name]=a.slice(first,last);bytesSent+=chunk[name].byteLength;}}
      jobs.push(ask(slots[j],kind,chunk,params));
    }
    const parts=await Promise.all(jobs);output={};
    for(let j=0;j<n;j++){
      const first=Math.floor(j*count/n);
      for(const [name,arr] of Object.entries(parts[j])){
        if(!ArrayBuffer.isView(arr)||arr.length!==Math.floor((j+1)*count/n)-first)throw Error("Invalid result field "+name);
        if(!output[name])output[name]=new arr.constructor(count);output[name].set(arr,first);bytesReturned+=arr.byteLength;
      }
    }
    return output;
   }catch(e){
     // This stage was proposal-only: no commit occurred. A failed transport
     // can safely retry the exact same computation in the coordinator.
     if(closed)throw e;failed=true;dispose();output=evaluatePhysicalChunk(kind,fields,params);return output;
   }finally{busy=false;stageMs+=performance.now()-begin;stages++;}
 }
 return {run,close(){closed=true;dispose();},resetStats(){stageMs=stages=dispatches=bytesSent=bytesReturned=0;},stats(){return {parallelWorkers:failed?0:slots.length,requestedWorkers:workers,parallelMS:stageMs,parallelStages:stages,parallelDispatches:dispatches,parallelBytesSent:bytesSent,parallelBytesReturned:bytesReturned,parallelFallback:failed};}};
}

