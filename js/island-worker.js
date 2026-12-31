import {createIslandRuntime} from "./island-runtime.js?v=worker-1";
import {encodeCheckpoint} from "./island-save.js?v=worker-1";
let codec=null,codecId=0;const pending=new Map();
function codecFailed(err){codec?.terminate();codec=null;for(const p of pending.values()){clearTimeout(p.timer);p.reject(err);}pending.clear();}
try{
 codec=new Worker(new URL("./island-codec-worker.js?v=worker-1&layout="+new URLSearchParams(location.search).get("layout"),import.meta.url),{type:"module",name:"island-checkpoint"});
 codec.onmessage=({data:m})=>{const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error)):p.resolve(m.raw);};
 codec.onerror=()=>codecFailed(Error("Checkpoint worker failed"));
}catch{}
async function encode(cp){if(!codec)return encodeCheckpoint(cp);try{return await new Promise((resolve,reject)=>{const id=++codecId;const timer=setTimeout(()=>codecFailed(Error("Checkpoint encoder timed out")),30000);pending.set(id,{resolve,reject,timer});try{codec.postMessage({id,checkpoint:cp});}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}});}catch{return encodeCheckpoint(cp);}}
const runtime=createIslandRuntime({encode,onFatal:e=>self.postMessage({fatal:e?.message||String(e)})});
self.onmessage=async({data:{id,type,args}})=>{try{const value=await runtime.dispatch(type,args);self.postMessage({id,value});}catch(e){self.postMessage({id,error:e?.message||String(e)});}};
