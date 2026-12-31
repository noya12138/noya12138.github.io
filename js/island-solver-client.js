// One outstanding snapshot request, with ordered commands and independent
// render scheduling. No SharedArrayBuffer or cross-origin isolation needed.
export function createSolverClient({onError=()=>{},workerFactory=()=>new Worker(new URL("./island-solver-worker.js?v=0.1.11.1",import.meta.url),{type:"module",name:"island-solver"})}={}){
 const worker=workerFactory(),pending=new Map();let sequence=0,view=null,viewPending=false,failed=false,diagnostics={running:false,stepMs:0,lagMs:0},snapshots=0;
 function fail(error){if(failed)return;failed=true;for(const p of pending.values())p.reject(error);pending.clear();worker.terminate();onError(error);}
 worker.onmessage=event=>{
  const data=event.data;
  if(data.type==="fatal"){fail(Error(data.error));return;}
  const p=pending.get(data.id);if(!p)return;pending.delete(data.id);
  if(!data.ok){p.reject(Error(data.error));return;}
  if(data.view&&(!view||data.view.revision>=view.revision)){if(!view||view.revision!==data.view.revision){view=data.view;snapshots++;}}
  if(data.diagnostics)diagnostics=data.diagnostics;
  p.resolve(data);
 };
 worker.onerror=e=>fail(Error(e.message||"Island solver worker failed"));
 worker.onmessageerror=()=>fail(Error("Island solver snapshot could not be decoded"));
 function request(type,fields={}){
  if(failed)return Promise.reject(Error("Island solver is unavailable"));
  const id=++sequence;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});try{worker.postMessage({type,id,...fields});}catch(err){pending.delete(id);reject(err);fail(err);}});
 }
 function requestView(){
  if(viewPending||failed)return;
  viewPending=true;request("view",{since:view?.revision}).catch(fail).finally(()=>{viewPending=false;});
 }
 return Object.freeze({
  init:(seed,checkpoints)=>request("init",{seed,checkpoints}),
  snapshot:()=>view,
  requestView,
  setRunning:value=>request("running",{value,since:view?.revision}),
  setTimeMode:mode=>request("time",{mode}),
  configure:(values,{immediate=false}={})=>request("climate",{values,immediate}),
  intervene:(kind,point,strength,manualAdvance)=>request("influence",{kind,point,strength,manualAdvance}),
  saveEncoded:()=>request("save"),
  diagnostics:()=>({...diagnostics,snapshots,viewPending}),
  dispose(){if(!failed){failed=true;for(const p of pending.values())p.reject(Error("Island solver disposed"));pending.clear();worker.terminate();}}
 });
}
