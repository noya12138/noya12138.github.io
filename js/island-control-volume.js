// Conservative, SI control-volume primitives. One face represents one physical
// exchange; the same flux is debited from its donor and credited to its receiver.
// External ports are distinguished from cells. No balancing correction/residual
// is ever injected into the state. Thermal enthalpy may be signed; absolute
// mass/chemical/kinetic stocks may not. All arithmetic uses Float64.
import {stableSum} from "./island-numerics.js?v=0.0.3.0";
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
// Sparse typed-array transfer queue. One operation can carry any subset of
// stocks; no big graph of per-cell JS objects is needed. Grow geometrically,
// reuse across intervals. Port names are interned once.
export function createFluxBatch(fieldCount,capacity=1024,terms=capacity*4){
 if(!Number.isSafeInteger(fieldCount)||fieldCount<=0||fieldCount>65535||!Number.isSafeInteger(capacity)||capacity<=0||!Number.isSafeInteger(terms)||terms<=0)throw Error("Invalid batch capacity");
 let from=new Int32Array(capacity),to=new Int32Array(capacity),port=new Int32Array(capacity),offset=new Int32Array(capacity+1),indices=new Uint16Array(terms),values=new Float64Array(terms),size=0,used=0;
 const ports=[],portIds=new Map(),seen=new Uint32Array(fieldCount);let stamp=0;const grow=(source,n)=>{const next=new source.constructor(n);next.set(source);return next;};
 function add(a,b,keys,q,tag=null){
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<BOUNDARY||b<BOUNDARY||keys.length!==q.length||!keys.length||a===BOUNDARY&&b===BOUNDARY||((a===BOUNDARY||b===BOUNDARY)&&(typeof tag!=="string"||!tag)))throw Error("Invalid sparse exchange");
  // A caller may use view() for inspection and even pass its subarrays back
  // as input; preserve TypedArray.set overlap semantics in that rare case.
  if(ArrayBuffer.isView(keys)&&keys.buffer===indices.buffer)keys=keys.slice();
  if(ArrayBuffer.isView(q)&&q.buffer===values.buffer)q=q.slice();
  if(++stamp===4294967296){seen.fill(0);stamp=1;}
  if(size===from.length){const n=from.length*2;from=grow(from,n);to=grow(to,n);port=grow(port,n);offset=grow(offset,n+1);}
  if(used+keys.length>indices.length){const n=Math.max(used+keys.length,indices.length*2);indices=grow(indices,n);values=grow(values,n);}
  // Fuse validation and copying. These writes only touch unused capacity;
  // size/used cannot advance on an invalid term, just as before.
  for(let j=0;j<keys.length;j++){
    const i=keys[j],v=q[j];
    if(!Number.isSafeInteger(i)||i<0||i>=fieldCount||!Number.isFinite(v))throw Error("Invalid sparse term");
    if(seen[i]===stamp)throw Error("Duplicate sparse term");seen[i]=stamp;indices[used+j]=i;values[used+j]=v;
  }
  let id=-1;if(a===BOUNDARY||b===BOUNDARY){if(!portIds.has(tag)){portIds.set(tag,ports.length);ports.push(tag);}id=portIds.get(tag);}
  from[size]=a;to[size]=b;port[size]=id;offset[size]=used;used+=keys.length;offset[++size]=used;
 }
 function reset(){size=used=0;offset[0]=0;}
 function view(){return {from,to,port,offset,indices,values,size,used,ports,fieldCount};}
 return {add,reset,view};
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
  const groups=schema.map(s=>s.group??s.name),groupNames=[...new Set(groups)],conversion=new Float64Array(names.length),conversionCorrection=new Float64Array(names.length);
  const ports=Object.create(null),corrections=Object.create(null),baseline=Object.fromEntries(names.map(k=>[k,stableSum(fields[k])]));
  const named=a=>Object.fromEntries(names.map((k,i)=>[k,a[i]])),namedPorts=o=>Object.fromEntries(Object.entries(o).map(([tag,a])=>[tag,named(a)]));
  const stockArrays=names.map(k=>fields[k]),outgoing=names.map(()=>new Float64Array(count)),delta=names.map(()=>new Float64Array(count)),factors=new Float64Array(count);
  let steps=0;
  function checkId(i){if(!Number.isSafeInteger(i)||i<BOUNDARY||i>=count)throw Error("Invalid control volume");}
  const buffer=createFluxBatch(names.length),groupIndex=groups.map(g=>groupNames.indexOf(g)),sums=new Float64Array(groupNames.length),magnitudes=new Float64Array(groupNames.length),groupStamp=new Uint32Array(groupNames.length),groupTouched=new Uint32Array(groupNames.length),active=new Uint8Array(names.length),activeList=[];
  function step(packets,reactions=[]){
    buffer.reset();
    for(const p of packets){if(p.from===p.to||p.q.length!==names.length)throw Error("Invalid transfer packet");const keys=[],q=[];for(let k=0;k<names.length;k++){if(!Number.isFinite(p.q[k]))throw Error("Invalid transfer amount");if(p.q[k]!==0){keys.push(k);q.push(p.q[k]);}}checkId(p.from);checkId(p.to);if(keys.length)buffer.add(p.from,p.to,keys,q,p.port);}
    for(const r of reactions){if(r.cell<0||r.q.length!==names.length)throw Error("Invalid local conversion");checkId(r.cell);const keys=[],q=[];for(let k=0;k<names.length;k++){if(!Number.isFinite(r.q[k]))throw Error("Invalid local conversion");if(r.q[k]!==0){keys.push(k);q.push(r.q[k]);}}if(keys.length)buffer.add(r.cell,r.cell,keys,q);}
    return stepBatch(buffer);
  }
  function stepBatch(batch){
    const {from,to,port,offset,indices,values,size,ports:tags,fieldCount}=batch.view();
    if(fieldCount!==names.length)throw Error("Batch schema mismatch");
    active.fill(0);activeList.length=0;factors.fill(1);groupStamp.fill(0);
    // Sparse local operations (agents, buildings, disturbances) need not
    // sweep all 110k volumes for each participating stock. Same donor
    // snapshot, factors and physical operations, only touched indices.
    let affected=null;if(size*4<count){const set=new Set();for(let op=0;op<size;op++){const a=from[op],b=to[op];checkId(a);checkId(b);if(a!==BOUNDARY)set.add(a);if(b!==BOUNDARY)set.add(b);}affected=Array.from(set);}
    const cellN=affected?affected.length:count,clear=a=>{if(affected){for(const i of affected)a[i]=0;}else a.fill(0);};
    for(let op=0;op<size;op++){
      const a=from[op],b=to[op],reaction=a===b;checkId(a);checkId(b);let touchedGroups=0;if(reaction&&a<0)throw Error("Invalid local conversion");
      for(let j=offset[op];j<offset[op+1];j++){
        const k=indices[j],q=values[j];
        if(!active[k]){active[k]=1;activeList.push(k);clear(delta[k]);if(nonnegative[k])clear(outgoing[k]);}
        if(!Number.isFinite(q)||!reaction&&nonnegative[k]&&q<0)throw Error("Invalid transfer amount");
        if(reaction){const g=groupIndex[k];if(groupStamp[g]!==op+1){groupStamp[g]=op+1;groupTouched[touchedGroups++]=g;sums[g]=0;magnitudes[g]=0;}sums[g]+=q;magnitudes[g]+=Math.abs(q);}
        const demand=reaction?-q:q;
        if(a!==BOUNDARY&&nonnegative[k]&&demand>0){outgoing[k][a]+=demand;if(!Number.isFinite(outgoing[k][a]))throw Error("Nonfinite donor demand");}
      }
      if(reaction){let bad=groupNames.length;for(let j=0;j<touchedGroups;j++){const g=groupTouched[j];if(!Number.isFinite(magnitudes[g])||Math.abs(sums[g])>8*Number.EPSILON*magnitudes[g])bad=Math.min(bad,g);}
        if(bad<groupNames.length)throw Error("Unbalanced conversion "+groupNames[bad]+" at cell "+a+" residual "+sums[bad]+" / "+magnitudes[bad]+": "+Array.from({length:offset[op+1]-offset[op]},(_,x)=>names[indices[offset[op]+x]]+"="+values[offset[op]+x]).join(", "));}
    }
    for(const k of activeList)if(nonnegative[k]){const source=stockArrays[k],demand=outgoing[k];
      if(affected){for(let j=0;j<cellN;j++){const i=affected[j];if(demand[i]>source[i])factors[i]=Math.min(factors[i],source[i]/demand[i]);}}
      else for(let i=0;i<cellN;i++)if(demand[i]>source[i])factors[i]=Math.min(factors[i],source[i]/demand[i]);}
    for(let op=0;op<size;op++){
      const a=from[op],b=to[op],f=a===BOUNDARY?1:factors[a];
      if(a===b){for(let j=offset[op];j<offset[op+1];j++)delta[indices[j]][a]+=values[j]*f;}
      else if(a===BOUNDARY){for(let j=offset[op];j<offset[op+1];j++)delta[indices[j]][b]+=values[j]*f;}
      else if(b===BOUNDARY){for(let j=offset[op];j<offset[op+1];j++)delta[indices[j]][a]-=values[j]*f;}
      else for(let j=offset[op];j<offset[op+1];j++){const d=delta[indices[j]],q=values[j]*f;d[a]-=q;d[b]+=q;}
    }
    for(const k of activeList){const stock=stockArrays[k],deltas=delta[k],positive=nonnegative[k];
      // All validation precedes any commit, and each stock is checked with the
      // original scale and threshold, in exactly the same cell order.
      if(affected){for(let j=0;j<cellN;j++){const i=affected[j],a=stock[i],d=deltas[i],v=a+d,scale=Math.max(Math.abs(a),Math.abs(d),Number.MIN_VALUE);if(!Number.isFinite(v)||(positive&&v< -16*Number.EPSILON*scale))throw Error("Invalid resulting stock "+names[k]);}}
      else for(let i=0;i<cellN;i++){const a=stock[i],d=deltas[i],v=a+d,scale=Math.max(Math.abs(a),Math.abs(d),Number.MIN_VALUE);if(!Number.isFinite(v)||(positive&&v< -16*Number.EPSILON*scale))throw Error("Invalid resulting stock "+names[k]);}
    }
    for(let op=0;op<size;op++){
      const a=from[op],b=to[op];if(a!==b&&a!==BOUNDARY&&b!==BOUNDARY)continue;
      const reaction=a===b,tag=tags[port[op]],f=a===BOUNDARY?1:factors[a];
      if(!reaction&&!Object.hasOwn(ports,tag)){ports[tag]=new Float64Array(names.length);corrections[tag]=new Float64Array(names.length);}
      const totals=reaction?conversion:ports[tag],correction=reaction?conversionCorrection:corrections[tag],sign=reaction||a===BOUNDARY?1:-1;
      for(let j=offset[op];j<offset[op+1];j++){const k=indices[j],y=sign*f*values[j]-correction[k],old=totals[k],next=old+y;correction[k]=(next-old)-y;totals[k]=next;}
    }
    for(const k of activeList){const a=stockArrays[k],d=delta[k],positive=nonnegative[k];
      if(affected){for(let j=0;j<cellN;j++){const i=affected[j],v=a[i]+d[i];a[i]=positive?Math.max(0,v):v;}}
      else if(positive){for(let i=0;i<cellN;i++)a[i]=Math.max(0,a[i]+d[i]);}
      else for(let i=0;i<cellN;i++)a[i]+=d[i];
    }
    steps++;return factors;
  }
  function audit(){
    const accounts={};for(let j=0;j<names.length;j++){const k=names[j],initial=baseline[k],stock=stableSum(fields[k]),boundary=stableSum(Object.values(ports).map(p=>p[j]));accounts[k]={initial,stock,boundary,conversion:conversion[j],residual:stableSum([stock,-initial,-boundary,-conversion[j]])};}
    const conserved=Object.fromEntries(groupNames.map(g=>{const members=names.filter((_,k)=>groups[k]===g).map(k=>accounts[k]),initial=stableSum(members.map(v=>v.initial)),stock=stableSum(members.map(v=>v.stock)),boundary=stableSum(members.map(v=>v.boundary));return [g,{initial,stock,boundary,residual:stableSum([stock,-initial,-boundary])}];}));
    return {steps,accounts,conserved,ports:namedPorts(ports)};
  }
  function save({typed=false}={}){return {version:1,count,schema:schema.map(s=>({...s})),steps,baseline:{...baseline},fields:Object.fromEntries(names.map(k=>[k,typed?new Float64Array(fields[k]):Array.from(fields[k])])),ports:namedPorts(ports),corrections:namedPorts(corrections),conversion:named(conversion),conversionCorrection:named(conversionCorrection)};}
  function restore(saved){
    if(!saved||saved.version!==1||saved.count!==count||JSON.stringify(saved.schema)!==JSON.stringify(schema)||!Number.isSafeInteger(saved.steps)||saved.steps<0)throw Error("Invalid ledger checkpoint");
    const next={fields:{}};for(let j=0;j<names.length;j++){const k=names[j],raw=saved.fields?.[k];if(!raw||raw.length!==count)throw Error("Invalid checkpoint field "+k);const a=raw instanceof Float64Array?raw:Float64Array.from(raw);if(a.some(v=>!Number.isFinite(v)||(nonnegative[j]&&v<0)))throw Error("Invalid checkpoint stock "+k);next.fields[k]=a;}
    for(const k of names)if(![saved.baseline?.[k],saved.conversion?.[k],saved.conversionCorrection?.[k]].every(Number.isFinite))throw Error("Invalid audit baseline");
    if(!saved.ports||!saved.corrections||Object.keys(saved.ports).some(p=>names.some(k=>!Number.isFinite(saved.ports[p]?.[k])||!Number.isFinite(saved.corrections[p]?.[k]))))throw Error("Invalid boundary ledger");
    for(let j=0;j<names.length;j++){const k=names[j];fields[k].set(next.fields[k]);baseline[k]=saved.baseline[k];conversion[j]=saved.conversion[k];conversionCorrection[j]=saved.conversionCorrection[k];}
    for(const p of Object.keys(ports)){delete ports[p];delete corrections[p];}
    for(const [tag,p] of Object.entries(saved.ports)){ports[tag]=Float64Array.from(names,k=>p[k]);corrections[tag]=Float64Array.from(names,k=>saved.corrections[tag][k]);}steps=saved.steps;
  }
  return {fields,step,stepBatch,audit,save,restore};
}
