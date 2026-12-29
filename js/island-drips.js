// Visual sampling of the existing conservative roof runoff, not an additional
// water source. A fractional drop budget emits only after enough runoff has
// accumulated; very small positive flow no longer draws a permanent streak.
export function createRoofDrips(){
 const lifetime=1, maxDrops=22, rateScale=3600, negligibleFlow=1e-7;
 let previous=null, credit=0, serial=0, active=[];
 function sample(t,flow,reduced=false){
  if(!Number.isFinite(t))return active;
  if(reduced||previous===null||t<previous||t-previous>.5){
   previous=t;credit=0;active=[];return active;
  }
  const dt=t-previous;previous=t;
  active=active.filter(d=>t-d.born<lifetime);
  if(dt<=0)return active;
  if(!Number.isFinite(flow)||flow<=negligibleFlow){credit=0;return active;}
  const rate=Math.min(maxDrops/lifetime,flow*rateScale),before=credit,total=before+dt*rate,n=Math.floor(total+1e-10);
  credit=Math.max(0,total-n);
  for(let i=0;i<n;i++){
   const born=t-dt+(i+1-before)/rate;
   if(active.length<maxDrops)active.push({id:serial++,born:Math.min(t,born)});
  }
  return active;
 }
 return {sample};
}
