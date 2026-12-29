// Small bounded LZ4-style block codec for synchronous local autosave.
// No remote dependency; exact UTF-8 round-trip, no quantization.
const HASH_BITS=16,HASH_SIZE=1<<HASH_BITS,MAX_OFFSET=65535,MAX_BYTES=14_000_000;
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const word=(b,i)=>(b[i]|b[i+1]<<8|b[i+2]<<16|b[i+3]<<24)>>>0;
function toBase64(b){let s="";for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);}
function fromBase64(s){if(typeof s!=="string"||s.length>MAX_BYTES*1.4)throw Error("Invalid compressed data");const v=atob(s),a=new Uint8Array(v.length);for(let i=0;i<v.length;i++)a[i]=v.charCodeAt(i);return a;}
export function packCheckpoint(text){
 const src=enc.encode(text),n=src.length;if(n>MAX_BYTES)throw Error("Checkpoint too large");
 const dst=new Uint8Array(n+Math.ceil(n/255)+32),table=new Int32Array(HASH_SIZE);table.fill(-1);let p=0,i=0,anchor=0;
 const extra=x=>{while(x>=255){dst[p++]=255;x-=255;}dst[p++]=x;};
 const hash=x=>Math.imul(x,0x9e3779b1)>>>16;
 function emit(lit,offset,len){const code=len-4;dst[p++]=(Math.min(lit,15)<<4)|Math.min(Math.max(code,0),15);if(lit>=15)extra(lit-15);dst.set(src.subarray(anchor,anchor+lit),p);p+=lit;if(offset){dst[p++]=offset&255;dst[p++]=offset>>>8;if(code>=15)extra(code-15);}}
 while(i+4<=n){const w=word(src,i),h=hash(w),j=table[h];table[h]=i;if(j<0||i-j>MAX_OFFSET||word(src,j)!==w){i++;continue;}
  let len=4;while(i+len<n&&src[j+len]===src[i+len])len++;
  emit(i-anchor,i-j,len);const end=i+len;i=end;anchor=end;
  // Update a few positions near the match boundary without O(match) hashing.
  for(let k=Math.max(0,end-3);k+4<=n&&k<end;k++)table[hash(word(src,k))]=k;
 }
 if(anchor<n||p===0)emit(n-anchor,0,4);
 return {size:n,payload:toBase64(dst.subarray(0,p))};
}
export function unpackCheckpoint(payload,size){
 if(!Number.isSafeInteger(size)||size<0||size>MAX_BYTES)throw Error("Invalid checkpoint decompression size");
 const src=fromBase64(payload),out=new Uint8Array(size);let i=0,p=0;
 const length=base=>{if(base<15)return base;let v;do{if(i>=src.length)throw Error("Truncated compressed length");v=src[i++];base+=v;if(base>size)throw Error("Compressed length exceeds checkpoint");}while(v===255);return base;};
 while(i<src.length){const token=src[i++],lit=length(token>>>4);if(i+lit>src.length||p+lit>size)throw Error("Invalid checkpoint literals");out.set(src.subarray(i,i+lit),p);i+=lit;p+=lit;if(i===src.length)break;if(i+2>src.length)throw Error("Truncated match");const off=src[i++]|src[i++]<<8;if(off<1||off>p)throw Error("Invalid match offset");const len=length(token&15)+4;if(p+len>size)throw Error("Invalid checkpoint match");for(let k=0;k<len;k++){out[p]=out[p-off];p++;}}
 if(p!==size)throw Error("Wrong decompressed checkpoint size");return dec.decode(out);
}
