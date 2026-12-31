import {createTerrainFrameBuilder} from "./island-terrain-render.js?v=worker-1";
let build=null;
self.onmessage=({data:{id,input}})=>{try{build??=createTerrainFrameBuilder();const result=build(input),transfer=[result.tex.buffer,result.rough.buffer];if(result.water.pos)transfer.push(result.water.pos.buffer,result.water.colors.buffer,result.water.indices.buffer);self.postMessage({id,terrainRevision:input.terrainRevision,result},transfer);}catch(e){self.postMessage({id,error:e?.message||String(e)});}};
