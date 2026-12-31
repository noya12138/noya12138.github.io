// Checkpoint compression is independent of the simulation and display.
import {encodeCheckpoint} from "./island-save.js?v=worker-1";
self.onmessage=({data:{id,checkpoint}})=>{try{self.postMessage({id,raw:encodeCheckpoint(checkpoint)});}catch(e){self.postMessage({id,error:e?.message||String(e)});}};
