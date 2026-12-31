// The sole owner of the coupled simulation and native Rapier world.
import {createIslandWorld} from "./island-world.js?v=worker-1";
import {createIslandPhysics} from "./island-physics.js?v=worker-1";
import {ACTIVE_LAYOUT} from "./island-layout.js?v=worker-1";
import {CADENCE} from "./island-core.js?v=worker-1";
import {encodeCheckpoint} from "./island-save.js?v=worker-1";
export function createIslandRuntime({encode=encodeCheckpoint,onFatal=()=>{}}={}){
 let world=null,running=false,timer=null,last=0,disposed=false;
 function stop(){running=false;if(timer!==null)clearTimeout(timer);timer=null;}
 function loop(){
  if(!running||disposed||!world)return;
  const start=performance.now(),dt=Math.max(0,(start-last)/1000);last=start;
  try{world.advance(dt);}catch(e){stop();onFatal(e);return;}
  if(running)timer=setTimeout(loop,Math.max(0,1000/CADENCE.masterHz-(performance.now()-start)));
 }
 function setRunning(on){if(!world||disposed||running===!!on)return;stop();if(on){running=true;last=performance.now();timer=setTimeout(loop,1000/CADENCE.masterHz);}}
 function frame(revision=-1){if(!world)throw Error("World not initialized");const v=world.renderSnapshot();return v.revision===revision?null:v;}
 async function open({seed,options=[],sources=[],sourcesPresent=false,canBootstrap=true,layout}){
  if(world||disposed||layout!==ACTIVE_LAYOUT.id)throw Error("Incorrect runtime layout");
  let chosen=-1;
  async function restore(cp,expandCompact=false){const physics=await createIslandPhysics();try{return createIslandWorld({seed:cp.seed,physics,checkpoint:cp,expandCompact});}catch(err){physics.dispose();console.warn("Checkpoint rejected",err);return null;}}
  for(let i=0;i<options.length;i++){world=await restore(options[i]);if(world){chosen=i;break;}}
  if(!world&&layout==="expanded"){
   if(!canBootstrap)throw Error("Expanded save retained. Unable to restore it; the classic world remains available at ?layout=compact.");
   for(const cp of sources){world=await restore(cp,true);if(world)break;}
   if(!world&&sourcesPresent)throw Error("Expanded save not created. Open ?layout=compact once to upgrade the classic save, then try again.");
  }
  if(!world&&layout==="mosaic"&&!canBootstrap)throw Error("Mosaic save retained: unable to restore it.");
  if(!world){const physics=await createIslandPhysics();try{world=createIslandWorld({seed,physics});}catch(e){physics.dispose();throw e;}}
  return {chosen,frame:frame()};
 }
 async function dispatch(type,args={}){
  if(disposed)throw Error("Runtime disposed");
  if(type==="init")return open(args);
  if(!world)throw Error("World not initialized");
  switch(type){
   case "run":setRunning(args.running);return args.running?{}:{frame:frame()};
   case "frame":return {frame:frame(args.revision)};
   case "advance":if(running)throw Error("Manual advance requires paused world");world.advance(args.delta);return {frame:frame()};
   case "configure":world.configure(args.values,args.options);return {frame:frame()};
   case "intervene":{const result=world.intervene(args.kind,args.p,args.strength);if(result.ok&&args.reduced)world.advance(.2);return {result,frame:frame()};}
   case "save":{const cp=world.saveState(),revision=cp.state.revision;return {revision,raw:await encode(cp)};}
   default:throw Error("Unknown simulation request "+type);
  }
 }
 return {dispatch,dispose(){stop();world?.dispose();world=null;disposed=true;}};
}
