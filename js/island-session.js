// Main-thread client: one pending frame request, no queued render snapshots.
export async function createIslandSession(init,{onFatal=()=>{}}={}){
 let worker=null,runtime=null,nextId=0,disposed=false,latest=null,framePending=false,running=false,runPromise=Promise.resolve();const pending=new Map();
 const fatal=e=>{if(disposed)return;disposed=true;for(const p of pending.values())p.reject(e);pending.clear();worker?.terminate();runtime?.dispose();onFatal(e);};
 if(typeof Worker==="function"){try{worker=new Worker(new URL("./island-worker.js?v=worker-1&layout="+init.layout,import.meta.url),{type:"module",name:"island-simulation"});}catch{}}
 if(!worker){const {createIslandRuntime}=await import("./island-runtime.js?v=worker-1");runtime=createIslandRuntime({onFatal:fatal});}
 if(worker){worker.onmessage=({data:m})=>{if(m.fatal){fatal(Error(m.fatal));return;}const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.error?p.reject(Error(m.error)):p.resolve(m.value);};worker.onerror=e=>fatal(Error(e.message||"Simulation worker failed"));worker.onmessageerror=()=>fatal(Error("Simulation message could not be decoded"));}
 function request(type,args={}){if(disposed)return Promise.reject(Error("Simulation session closed"));if(runtime)return runtime.dispatch(type,args);return new Promise((resolve,reject)=>{const id=++nextId;pending.set(id,{resolve,reject});try{worker.postMessage({id,type,args});}catch(e){pending.delete(id);reject(e);}});}
 function adopt(result){const v=result.frame;if(v&&(!latest||v.revision>=latest.revision))latest=v;return result;}
 let opened;try{opened=adopt(await request("init",init));}catch(e){disposed=true;worker?.terminate();runtime?.dispose();throw e;}
 return {chosen:opened.chosen,mode:worker?"worker":"local",snapshot:()=>latest,
 requestFrame(){if(framePending||disposed)return;framePending=true;request("frame",{revision:latest.revision}).then(adopt,e=>fatal(e)).finally(()=>{framePending=false;});},
 setRunning(on){if(disposed||running===!!on)return runPromise;running=!!on;runPromise=request("run",{running}).then(adopt).catch(fatal);return runPromise;},
 async configure(values,options){return adopt(await request("configure",{values,options}));},
 async intervene(kind,p,strength,reduced){return adopt(await request("intervene",{kind,p,strength,reduced})).result;},
 prepareSave(){return request("save");},
 dispose(){if(disposed)return;disposed=true;for(const p of pending.values())p.reject(Error("Simulation session closed"));pending.clear();worker?.terminate();runtime?.dispose();}
 };
}
