// Render snapshots are deliberately lossy Float32 views, never solver inputs.
export function regionStatic(t){return {width:t.width,height:t.height,count:t.count,areaM2:t.areaM2,cellSizeM:t.cellSizeM,ids:new Int32Array(t.graph.ids),cellGrid:new Int32Array(t.cellGrid),elevation:Float32Array.from(t.elevation),habitat:new Uint8Array(t.habitat),landform:new Uint8Array(t.landform),poolCover:new Uint8Array(t.poolCover),trees:t.trees.map(x=>({...x})),buildings:t.buildings.map(x=>({...x})),route:Int32Array.from(t.route),stats:t.stats};}
export function regionSnapshot(world,weather){
 const t=world.terrain,f=world.columns.ledger.fields,n=t.count,water=new Float32Array(n),ice=new Float32Array(n),plant=new Float32Array(n),cloud=new Float32Array(n),precipLiquid=new Float32Array(n),precipIce=new Float32Array(n),temp=new Float32Array(n),rootWater=new Float32Array(n);
 let flooded=0,soil=0,waterMass=0,plantMass=0,litterMass=0,cloudMass=0,rainKg=0,snowKg=0,tempSum=0;
 for(let i=0;i<n;i++){
  water[i]=f.surfaceWater[i]/1000;ice[i]=f.surfaceIce[i]/1000;plant[i]=f.plantC[i];cloud[i]=f.cloud[i]+f.cloudIce[i];precipLiquid[i]=world.columns.precipitationLiquid[i];precipIce[i]=world.columns.precipitationIce[i];temp[i]=world.columns.airTemp(i);rootWater[i]=f.rootWater[i];
  if(water[i]+ice[i]>.012)flooded++;waterMass+=f.surfaceWater[i]+f.surfaceIce[i];soil+=f.rootWater[i]+f.rootIce[i];plantMass+=f.plantC[i];litterMass+=f.litterC[i];cloudMass+=cloud[i];rainKg+=precipLiquid[i];snowKg+=precipIce[i];tempSum+=temp[i];
 }
 const audit=world.audit(),beams=world.columns.airMechanics.beamState(),tol=a=>Math.max(1e-5,Math.abs(a.initial)*1e-12),ok=Object.values(audit.conserved).every(a=>Math.abs(a.residual)<tol(a))&&audit.physical.gravityError<1e-5&&audit.physical.kineticError<1e-5&&audit.physical.agents.maxRecordError<1e-5&&audit.physical.agents.gravityError<1e-7;
 return {time:world.time,revision:audit.intervals,weather,agents:world.agents.views(),metrics:{flooded,soilWaterKg:soil,surfaceWaterKg:waterMass,plantC:plantMass,litterC:litterMass,cloudKg:cloudMass,rainKg,snowKg,temperature:tempSum/n},audit:{ok,conserved:audit.conserved,physical:audit.physical},flow:world.last?.flow??null,building:world.last?.building??null,mechanics:world.last?.mechanics??null,performance:world.last?.performance??null,water,ice,plant,cloud,precipLiquid,precipIce,temp,rootWater,bendX:Float32Array.from(beams.x),bendZ:Float32Array.from(beams.z)};
}
export function transferRegion(obj){const result=[];for(const v of Object.values(obj))if(ArrayBuffer.isView(v))result.push(v.buffer);return result;}
