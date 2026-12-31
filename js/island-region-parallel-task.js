// Isolated pure kernel worker; browser and Node test entry share the exact
// worker source and computation. Every reply is an owned typed-array block.
import {evaluatePhysicalChunk} from "./island-region-parallel.js?v=0.0.3.0";
const dispatch=(m,reply)=>{
 try{const result=evaluatePhysicalChunk(m.kind,m.fields,m.params);reply({id:m.id,result},Object.values(result).map(a=>a.buffer));}
 catch(e){reply({id:m.id,error:e?.message??String(e)},[]);}
};
if(typeof self!=="undefined"&&typeof self.postMessage==="function"){
 self.onmessage=e=>dispatch(e.data,(data,transfer)=>self.postMessage(data,transfer));
}else{
 const {parentPort}=await import("node:worker_threads");
 parentPort.on("message",data=>dispatch(data,(message,transfer)=>parentPort.postMessage(message,transfer)));
}

