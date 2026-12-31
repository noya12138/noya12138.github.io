// Observer-only presentation of verified physical intervals. A revision/time
// pair is ingested once. Duplicate configure/save snapshots do not replay
// locomotion. The display stays behind the solver by up to one interval.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export function createMotionPlayback({now=()=>performance.now(),reduced=()=>false}={}){
 let latest=null,active=null,queue=[],arrival=0,period=0,pause=false,display=null;
 const fallback=s=>({time:s.time,agents:s.agents??[],items:s.items??[],bendX:s.bendX,bendZ:s.bendZ});
 const finish=s=>({time:s.time,from:fallback(s),to:fallback(s),f:1,intervalF:1,seconds:0,playing:false,revision:s.revision});
 function ingest(s,t=now()){
  if(!latest){latest=s;arrival=t;display=finish(s);return;}
  if(s.time<latest.time||s.revision<latest.revision)throw Error("Out-of-order regional snapshot");
  if(s.time===latest.time){latest=s;if(!active&&!queue.length)display=finish(s);return;}
  const raw=Math.max(1,t-arrival),compute=Math.max(1,s.performance?.totalMs??raw),observed=Math.min(raw,compute*1.5+4000);period=period?period*.45+(observed+450)*.55:compute+250;
  const frames=s.motionFrames?.length>1?s.motionFrames:[fallback(latest),fallback(s)];
  const end=frames.at(-1).time,start=frames[0].time;
  if(start!==latest.time||end!==s.time||frames.some((x,i)=>i&&x.time<=frames[i-1].time))throw Error("Invalid confirmed motion interval");
  const job={start,end,frames,revision:s.revision,duration:Math.max(200,period),snapshot:s};
  latest=s;arrival=t;if(pause||reduced()){active=null;queue=[];display=finish(s);return;}
  queue.push(job);if(!active)startNext(t);
 }
 function startNext(t){if(!queue.length){active=null;return;}active=queue.shift();active.at=t;active.duration=Math.max(120,active.duration/(1+queue.length*.65));}
 function sample(t=now()){
  if(pause||reduced()||!latest){return display;}
  if(!active&&queue.length)startNext(t);
  while(active){
   const f=clamp((t-active.at)/active.duration),time=active.start+(active.end-active.start)*f,frames=active.frames;
   let k=1;while(k<frames.length-1&&frames[k].time<time)k++;
   const a=frames[k-1],b=frames[k],seconds=b.time-a.time;display={time,from:a,to:b,f:seconds?clamp((time-a.time)/seconds):1,intervalF:f,seconds,playing:f<1,revision:active.revision};
   if(f<1)return display;
   const ended=active.at+active.duration,finished=active.snapshot;active=null;if(queue.length){startNext(ended);continue;}display=finish(finished);return display;
  }return display;
 }
 function setPaused(value,t=now()){pause=!!value;if(pause&&latest){display=finish(latest);active=null;queue=[];}else if(queue.length&&!active)startNext(t);}
 return {ingest,sample,setPaused,get pending(){return queue.length+(active?1:0);}};
}
export function pathPose(from,to,f,seconds){
 const a=from??to,b=to??from;if(!a||!b)return null;
 const trail=b.trail?.length>1?b.trail:[[a.x,a.y,a.z],[b.x,b.y,b.z]],lengths=[0];for(let i=1;i<trail.length;i++)lengths.push(lengths[i-1]+Math.hypot(...trail[i].map((v,j)=>v-trail[i-1][j])));
 const total=lengths.at(-1),duration=Math.max(0,Math.min(seconds,b.motionSeconds??seconds)),u=duration>0&&total>1e-8?clamp(f*seconds/duration):1,progress=total*u;
 let k=1;while(k<lengths.length-1&&lengths[k]<progress)k++;
 const len=lengths[k]-lengths[k-1],r=len?clamp((progress-lengths[k-1])/len):1,p=trail[k-1].map((v,i)=>v+(trail[k][i]-v)*r);
 if(total<1e-8){p[0]=a.x+(b.x-a.x)*f;p[1]=a.y+(b.y-a.y)*f;p[2]=a.z+(b.z-a.z)*f;}
 const yaw=total>1e-8?Math.atan2(trail[k][0]-trail[k-1][0],trail[k][2]-trail[k-1][2]):b.yaw;
 const distance=seconds>0?(a.distanceMeters??0)+progress:(b.distanceMeters??0);return {x:p[0],y:p[1],z:p[2],yaw,walking:u<1&&total>1e-8,distance,alive:f<1?a.alive:b.alive,swimming:f<.5?a.swimming:b.swimming};
}
