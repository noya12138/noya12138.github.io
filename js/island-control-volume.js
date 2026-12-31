// Conservative, SI control-volume primitives. One face represents one physical
// exchange; the same flux is debited from its donor and credited to its receiver.
// External ports are distinguished from cells. No balancing correction/residual
// is ever injected into the state. Thermal enthalpy may be signed; absolute
// mass/chemical/kinetic stocks may not. All arithmetic uses Float64.
import {stableSum,compensatedAdd} from "./island-numerics.js?v=precision-7";
export const BOUNDARY=-1;
export function pairFlux(delta,from,to,q){
  if(from!==BOUNDARY)delta[from]-=q;
  if(to!==BOUNDARY)delta[to]+=q;
}
export function faceGraph(width,height,mask=null){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0||width*height>10_000_000||mask&&mask.length!==width*height)throw Error("Invalid volume grid");
  const ids=new Int32Array(width*height);ids.fill(-1);
  let count=0;for(let i=0;i<ids.length;i++)if(!mask||mask[i])ids[i]=count++;
  const from=new Int32Array(count*2),to=new Int32Array(count*2),axis=new Uint8Array(count*2),boundaryCells=new Int32Array(count*4),boundarySides=new Uint8Array(count*4);
  let n=0,b=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const k=y*width+x,a=ids[k];if(a<0)continue;
    for(const [side,bid] of [[0,x>0?ids[k-1]:-1],[1,x+1<width?ids[k+1]:-1],[2,y>0?ids[k-width]:-1],[3,y+1<height?ids[k+width]:-1]]){
      if(bid===-1){boundaryCells[b]=a;boundarySides[b++]=side;}
      else if(side===1||side===3){from[n]=a;to[n]=bid;axis[n++]=side===1?0:1;}
    }
  }
  return {width,height,count,ids,from:from.subarray(0,n),to:to.subarray(0,n),axis:axis.subarray(0,n),boundaryCells:boundaryCells.subarray(0,b),boundarySides:boundarySides.subarray(0,b)};
}
// Fields are extensive SI quantities, not concentrations. A packet represents
// a physical transfer carrying all constituents together. Outgoing packets use
// the same donor snapshot, and share one limiting factor if any mass/energy
// stock would otherwise go negative. Incoming stock cannot be spent in the
// same step. Signed quantities such as enthalpy and momentum need no positivity
// limiter, but are carried with exactly the same packet factor.
export function createVolumeLedger(count,schema,initial={}){
  if(!Number.isSafeInteger(count)||count<=0||!Array.isArray(schema)||!schema.length)throw Error("Invalid volume ledger");
  const names=schema.map(s=>s.name),nonnegative=schema.map(s=>s.nonnegative!==false);
  if(new Set(names).size!==names.length||names.some(n=>typeof n!=="string"||!n))throw Error("Invalid field schema");
  const fields=Object.fromEntries(names.map((k,i)=>{
    const a=initial[k]===undefined?new Float64Array(count):Float64Array.from(initial[k]);
    if(a.length!==count||a.some(v=>!Number.isFinite(v)||(nonnegative[i]&&v<0)))throw Error("Invalid initial "+k);return [k,a];
  }));
  const groups=schema.map(s=>s.group??s.name),groupNames=[...new Set(groups)],conversion=Object.fromEntries(names.map(k=>[k,0])),conversionCorrection=Object.fromEntries(names.map(k=>[k,0]));
  const ports=Object.create(null),corrections=Object.create(null),baseline=Object.fromEntries(names.map(k=>[k,stableSum(fields[k])]));
  const outgoing=names.map(()=>new Float64Array(count)),delta=names.map(()=>new Float64Array(count)),factors=new Float64Array(count);
  let steps=0;
  function checkId(i){if(!Number.isSafeInteger(i)||i<BOUNDARY||i>=count)throw Error("Invalid control volume");}
  function step(packets,reactions=[]){
    for(const a of outgoing)a.fill(0);for(const a of delta)a.fill(0);factors.fill(1);
    for(const p of packets){
      checkId(p.from);checkId(p.to);
      if(p.from===p.to||((p.from===BOUNDARY||p.to===BOUNDARY)&&(!p.port||typeof p.port!=="string"))||p.q.length!==names.length)throw Error("Invalid transfer packet");
      for(let k=0;k<names.length;k++){
        const q=p.q[k];if(!Number.isFinite(q)||nonnegative[k]&&q<0)throw Error("Invalid transfer amount");
        if(nonnegative[k]&&p.from!==BOUNDARY){outgoing[k][p.from]+=q;if(!Number.isFinite(outgoing[k][p.from]))throw Error("Nonfinite donor demand");}
      }
    }
    // Local reaction amounts are signed changes to extensive stocks. Each
    // conserved group (e.g. thermal + chemical + kinetic energy in joules)
    // must balance independently. Species transformations must carry explicit
    // elemental mass groups, not arbitrary source terms.
    for(const r of reactions){
      checkId(r.cell);if(r.cell<0||r.q.length!==names.length)throw Error("Invalid local conversion");
      for(const g of groupNames){const values=r.q.filter((_,k)=>groups[k]===g);if(values.some(q=>!Number.isFinite(q))||Math.abs(stableSum(values))>8*Number.EPSILON*stableSum(values.map(Math.abs)))throw Error("Unbalanced conversion "+g);}
      for(let k=0;k<names.length;k++)if(nonnegative[k]&&r.q[k]<0){outgoing[k][r.cell]-=r.q[k];if(!Number.isFinite(outgoing[k][r.cell]))throw Error("Nonfinite reaction demand");}
    }
    for(let k=0;k<names.length;k++)if(nonnegative[k]){
      const source=fields[names[k]],demand=outgoing[k];for(let i=0;i<count;i++)if(demand[i]>source[i])factors[i]=Math.min(factors[i],source[i]/demand[i]);
    }
    for(const p of packets){
      const f=p.from===BOUNDARY?1:factors[p.from];
      for(let k=0;k<names.length;k++)pairFlux(delta[k],p.from,p.to,p.q[k]*f);
    }
    for(const r of reactions){const f=factors[r.cell];for(let k=0;k<names.length;k++)delta[k][r.cell]+=r.q[k]*f;}
    // Validate all final stocks before changing any persistent state or boundary
    // account. Roundoff of a bounded donor uses a documented ULP tolerance;
    // a materially negative or non-finite result is an error, not a clamp.
    for(let k=0;k<names.length;k++)for(let i=0;i<count;i++){
      const a=fields[names[k]][i],d=delta[k][i],v=a+d,scale=Math.max(Math.abs(a),Math.abs(d),Number.MIN_VALUE);
      if(!Number.isFinite(v)||(nonnegative[k]&&v< -16*Number.EPSILON*scale))throw Error("Invalid resulting stock "+names[k]);
    }
    for(const p of packets)if(p.from===BOUNDARY||p.to===BOUNDARY){
      const port=p.port;if(!Object.hasOwn(ports,port)){ports[port]=Object.fromEntries(names.map(k=>[k,0]));corrections[port]=Object.fromEntries(names.map(k=>[k,0]));}
      const f=p.from===BOUNDARY?1:-factors[p.from];for(let k=0;k<names.length;k++)compensatedAdd(ports[port],corrections[port],names[k],f*p.q[k]);
    }
    for(const r of reactions){const f=factors[r.cell];for(let k=0;k<names.length;k++)compensatedAdd(conversion,conversionCorrection,names[k],r.q[k]*f);}
    for(let k=0;k<names.length;k++)for(let i=0;i<count;i++){const a=fields[names[k]],v=a[i]+delta[k][i];a[i]=nonnegative[k]?Math.max(0,v):v;}
    steps++;return factors;
  }
  function audit(){
    const accounts={};for(const k of names){const initial=baseline[k],stock=stableSum(fields[k]),boundary=stableSum(Object.values(ports).map(p=>p[k]));accounts[k]={initial,stock,boundary,conversion:conversion[k],residual:stableSum([stock,-initial,-boundary,-conversion[k]])};}
    const conserved=Object.fromEntries(groupNames.map(g=>{const members=names.filter((_,k)=>groups[k]===g).map(k=>accounts[k]),initial=stableSum(members.map(v=>v.initial)),stock=stableSum(members.map(v=>v.stock)),boundary=stableSum(members.map(v=>v.boundary));return [g,{initial,stock,boundary,residual:stableSum([stock,-initial,-boundary])}];}));
    return {steps,accounts,conserved,ports:structuredClone(ports)};
  }
  function save(){return {version:1,count,schema:schema.map(s=>({...s})),steps,baseline:{...baseline},fields:Object.fromEntries(names.map(k=>[k,Array.from(fields[k])])),ports:structuredClone(ports),corrections:structuredClone(corrections),conversion:{...conversion},conversionCorrection:{...conversionCorrection}};}
  function restore(saved){
    if(!saved||saved.version!==1||saved.count!==count||JSON.stringify(saved.schema)!==JSON.stringify(schema)||!Number.isSafeInteger(saved.steps)||saved.steps<0)throw Error("Invalid ledger checkpoint");
    const next=createVolumeLedger(count,schema,saved.fields);
    for(const k of names)if(![saved.baseline?.[k],saved.conversion?.[k],saved.conversionCorrection?.[k]].every(Number.isFinite))throw Error("Invalid audit baseline");
    if(!saved.ports||!saved.corrections||Object.keys(saved.ports).some(p=>names.some(k=>!Number.isFinite(saved.ports[p]?.[k])||!Number.isFinite(saved.corrections[p]?.[k]))))throw Error("Invalid boundary ledger");
    for(const k of names){fields[k].set(next.fields[k]);baseline[k]=saved.baseline[k];conversion[k]=saved.conversion[k];conversionCorrection[k]=saved.conversionCorrection[k];}
    for(const p of Object.keys(ports)){delete ports[p];delete corrections[p];}
    Object.assign(ports,structuredClone(saved.ports));Object.assign(corrections,structuredClone(saved.corrections));steps=saved.steps;
  }
  return {fields,step,audit,save,restore};
}
