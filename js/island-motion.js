// Visual-only continuous canopy response to the existing local wind and
// shake signals. A damped angular oscillator removes phase jumps caused by
// multiplying absolute world time by a changing wind-dependent frequency.
const C=(v,a,b)=>Math.max(a,Math.min(b,v));
function oscillate(pos,vel,target,dt,omega,damping){
 const decay=omega*damping,freq=omega*Math.sqrt(1-damping*damping),a=pos-target,b=(vel+decay*a)/freq,e=Math.exp(-decay*dt),c=Math.cos(freq*dt),s=Math.sin(freq*dt);
 return [target+e*(a*c+b*s),e*((-decay*a+freq*b)*c+(-decay*b-freq*a)*s)];
}
export function createCanopyMotion(index=0){
 let x=0,z=0,vx=0,vz=0,last=null,previousShake=0,wasReduced=false;
 const stiffness=index===0?3.2:2.7,damping=.82,bendLimit=index===0?.052:.078,phase=index*2.41+.57;
 function sample(t,{windX=0,windZ=0,strength=0,shake=0,flexibility=1,reduced=false}={}){
  strength=C(Number.isFinite(strength)?strength:0,0,1);shake=C(Number.isFinite(shake)?shake:0,0,2);
  if(reduced){x=z=vx=vz=0;last=t;previousShake=shake;wasReduced=true;return {x,z,vx,vz};}
  const speed=Math.hypot(windX,windZ),dx=speed>.001?windX/speed:1,dz=speed>.001?windZ/speed:0;
  // Constant oscillator frequencies, changing amplitudes only. The response
  // itself is integrated, so even an abrupt change in force cannot teleport.
  const flex=C(flexibility,.70,1.15),drag=strength*strength,along=flex*(bendLimit*drag+.006*drag*Math.sin(t*1.45+phase)+.003*drag*Math.sin(t*.67+phase*1.6)),
        cross=.006*flex*drag*Math.sin(t*1.13+phase*.7),
        targetX=along*dz+cross*dx,targetZ=-along*dx+cross*dz;
  if(last===null||t<last){x=targetX;z=targetZ;vx=vz=0;last=t;previousShake=shake;wasReduced=false;return {x,z,vx,vz};}
  const dt=C(t-last,0,.25);if(wasReduced){wasReduced=false;previousShake=shake;}
  if(dt>0){
   const impulse=Math.max(0,shake-previousShake);
   if(impulse>.025){const kick=C(impulse*(.022+.024*strength),0,.065);vx=C(vx+kick*dz,-.32,.32);vz=C(vz-kick*dx,-.32,.32);}
   [x,vx]=oscillate(x,vx,targetX,dt,stiffness,damping);[z,vz]=oscillate(z,vz,targetZ,dt,stiffness,damping);
   previousShake=shake;last=t;
  }
  return {x,z,vx,vz};
 }
 return {sample};
}
// Rotate the upper trunk and branches around their actual shared junction,
// not around the foot of the tree. q = Z rotation times X rotation.
export function canopyHinge([px,py,pz],x,z,scale=[1,1,1]){
 const sx=Math.sin(x*.5),cx=Math.cos(x*.5),sz=Math.sin(z*.5),cz=Math.cos(z*.5),q=[sx*cz,sx*sz,cx*sz,cx*cz],[a,b,c,d]=q;
 const [sx0,sy0,sz0]=[px*scale[0],py*scale[1],pz*scale[2]],tx=2*(b*sz0-c*sy0),ty=2*(c*sx0-a*sz0),tz=2*(a*sy0-b*sx0);
 const offset=[px-sx0-d*tx-b*tz+c*ty,py-sy0-d*ty-c*tx+a*tz,pz-sz0-d*tz-a*ty+b*tx];
 return {q,offset};
}
