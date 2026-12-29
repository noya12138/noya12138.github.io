// Compensated accumulation for long-lived signed or positive flux ledgers.
// Compensation is persisted independently of the visible cumulative sum.
export function compensatedAdd(totals,correction,key,value){
 const y=value-(correction[key]||0),old=totals[key],next=old+y;
 correction[key]=(next-old)-y;totals[key]=next;
}
export function emptyCorrection(keys){return Object.fromEntries(keys.map(k=>[k,0]));}
export function restoreCorrection(raw,keys){
 if(raw===undefined)return emptyCorrection(keys);
 if(!raw||keys.some(k=>!Number.isFinite(raw[k])))throw Error("Invalid numeric ledger compensation");
 return Object.fromEntries(keys.map(k=>[k,raw[k]]));
}
export function stableSum(values){
 let total=0,correction=0;
 for(const x of values){const next=total+x;correction+=Math.abs(total)>=Math.abs(x)?(total-next)+x:(x-next)+total;total=next;}
 return total+correction;
}
