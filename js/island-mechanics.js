// SI reduced-order elastic cantilever, with a resolved air parcel rather than
// an inexhaustible visual wind. A midpoint force updates both momenta; drag
// and material damping dissipate mechanical energy into explicit heat. The
// ground support receives equal/opposite reaction impulse at zero velocity.
// This is a small-deflection first-mode model, not a full branching FEM.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],norm=a=>Math.hypot(...a);
const finitePositive=(...x)=>x.every(v=>Number.isFinite(v)&&v>0);
export function beamProperties({length,radius,youngModulus,density,crownMass=0,dragArea,dampingRatio=.12,dragCoefficient=.8}){
 if(!finitePositive(length,radius,youngModulus,density,dragArea,dragCoefficient)||!Number.isFinite(crownMass)||crownMass<0||!Number.isFinite(dampingRatio)||dampingRatio<0)throw Error("Invalid cantilever parameters");
 const area=Math.PI*radius**2,I=Math.PI*radius**4/4,mass=.236*density*area*length+crownMass,stiffness=3*youngModulus*I/length**3,damping=2*dampingRatio*Math.sqrt(mass*stiffness);
 return {length,radius,youngModulus,density,crownMass,area,I,mass,stiffness,damping,dragArea,dragCoefficient,frequencyHz:Math.sqrt(stiffness/mass)/(2*Math.PI)};
}
export function mechanicalEnergy(state,beam,airMass){return .5*(beam.mass*dot(state.v,state.v)+beam.stiffness*dot(state.x,state.x)+airMass*dot(state.wind,state.wind));}
export function beamAirStep(state,beam,{airMass,airDensity=1.2,dt}){
 if(!finitePositive(airMass,airDensity,dt,beam.mass,beam.stiffness)||!Number.isFinite(beam.damping)||beam.damping<0||![state.x,state.v,state.wind].every(a=>a?.length===2&&a.every(Number.isFinite)))throw Error("Invalid coupled mechanics step");
 const m=beam.mass,k=beam.stiffness,c=beam.damping,D=m+dt*c*.5+dt*dt*k*.25;
 const base=state.v.map((v,i)=>(m*v-dt*k*state.x[i]*.5)/D),alpha=dt*.5*(1/airMass+1/D),r0=state.wind.map((w,i)=>w-base[i]),r0mag=norm(r0),coef=.5*airDensity*beam.dragCoefficient*beam.dragArea;
 // Solve the implicit quadratic relative-speed force exactly along r0.
 const factor=2/(1+Math.sqrt(1+4*alpha*coef*r0mag)),r=r0.map(x=>x*factor),F=r.map(x=>coef*norm(r)*x);
 const vm=base.map((x,i)=>x+dt*.5*F[i]/D),next={x:state.x.map((x,i)=>x+dt*vm[i]),v:vm.map((x,i)=>2*x-state.v[i]),wind:state.wind.map((x,i)=>x-dt/airMass*F[i])};
 const dragHeat=dt*dot(F,r),materialHeat=dt*c*dot(vm,vm),heat=dragHeat+materialHeat,before=mechanicalEnergy(state,beam,airMass),after=mechanicalEnergy(next,beam,airMass);
 const groundImpulse=next.v.map((x,i)=>-(m*(x-state.v[i])+airMass*(next.wind[i]-state.wind[i])));
 const midpointX=state.x.map((x,i)=>(x+next.x[i])*.5),rootMoment=beam.stiffness*norm(midpointX)*beam.length,rootStressPa=rootMoment*beam.radius/beam.I;
 return {...next,force:F,dragHeat,materialHeat,heat,before,after,residual:after-before+heat,groundImpulse,rootMoment,rootStressPa,smallDeflection:norm(next.x)<=.1*beam.length};
}
