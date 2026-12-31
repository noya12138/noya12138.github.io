// Authoritative world on one Worker thread. Rendering receives committed
// snapshots; all numerical stages and Rapier retain their original order.
import {createIslandWorld} from "./island-world.js?v=0.1.11.0";
import {createIslandPhysics} from "./island-physics.js?v=0.1.11.0";
import {MASTER_DT} from "./island-core.js?v=0.1.11.0";
import {encodeCheckpoint} from "./island-save.js?v=0.1.11.0";

export function createSolverRuntime({post,now=()=>performance.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id)}){
 let world=null,running=false,timer=null,due=0,lastStepMs=0,fault=null,initializing=false;
 const period=MASTER_DT*1000;
 function pause(){running=false;if(timer!==null)cancel(timer);timer=null;due=0;}
 function diagnostics(){return {running,stepMs:lastStepMs,lagMs:running?Math.max(0,now()-due):0};}
 function stepOnce(){const start=now();world.advance(MASTER_DT);lastStepMs=now()-start;}
 function queue(){if(running&&timer===null)timer=schedule(tick,Math.max(0,due-now()));}
 function tick(){timer=null;if(!running)return;
  if(now()+.01<due){queue();return;}
  try{stepOnce();due+=period;queue();}
  catch(err){pause();fault=String(err?.message||err);post({type:"fatal",error:fault});}
 }
 function setRunning(value){if(value===running)return;if(!value){pause();return;}running=true;due=now()+period;queue();}
 function snapshot(since){const state=world.snapshot();return {view:state.revision===since?null:state,diagnostics:diagnostics()};}
 async function initialize({seed,checkpoints=[]}){
  if(world||initializing)throw Error("Solver already initialized");initializing=true;let chosenIndex=-1;
  try{
   for(let i=0;i<checkpoints.length;i++){
    const physics=await createIslandPhysics();
    try{const checkpoint=checkpoints[i];world=createIslandWorld({seed:checkpoint.seed,physics,checkpoint});chosenIndex=i;break;}
    catch(err){physics.dispose();console.warn("Checkpoint rejected",err?.message||err);}
   }
   if(!world){const physics=await createIslandPhysics();try{world=createIslandWorld({seed,physics});}catch(err){physics.dispose();throw err;}}
   return {...snapshot(),chosenIndex};
  }finally{initializing=false;}
 }
 async function handle(message){
  const {id,type}=message||{};
  try{
   let result;
   if(type==="init")result=await initialize(message);
   else{
    if(!world)throw Error("Solver not initialized");
    if(fault)throw Error(fault);
    switch(type){
     case "view":result=snapshot(message.since);break;
     case "running":setRunning(!!message.value);result=snapshot(message.since);break;
     case "time":world.setTimeMode(message.mode);result=snapshot();break;
     case "climate":world.configure(message.values,{immediate:!!message.immediate});result=snapshot();break;
     case "influence":{
      const outcome=world.intervene(message.kind,message.point,message.strength);
      if(outcome.ok&&message.manualAdvance)world.advance(.2);
      result={...snapshot(),outcome};break;
     }
     case "step":{
      // Explicit paused stepping for deterministic verification; live pacing
      // always advances one unchanged master interval per scheduled task.
      if(running||!Number.isSafeInteger(message.count)||message.count<1||message.count>120)throw Error("Invalid paused step");
      for(let i=0;i<message.count;i++)stepOnce();result=snapshot();break;
     }
     case "save":{
      const state=world.snapshot();
      result={revision:state.revision,encoded:encodeCheckpoint(world.saveState()),diagnostics:diagnostics()};break;
     }
     default:throw Error("Unknown solver command");
    }
   }
   post({type:"response",id,ok:true,...result});
  }catch(err){post({type:"response",id,ok:false,error:String(err?.message||err)});}
 }
 return {handle,dispose(){pause();world?.dispose();world=null;}};
}
if(typeof WorkerGlobalScope!=="undefined"&&globalThis instanceof WorkerGlobalScope){
 const runtime=createSolverRuntime({post:message=>postMessage(message)});
 onmessage=event=>{void runtime.handle(event.data);};
}
