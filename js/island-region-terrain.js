// Regional physical layout in metres. 109,991 active one-square-metre
// control volumes (nearest whole cell to 10× the existing 10,999.07 m²
// mosaic). The boundary is irregular and terrain is not a stretched old map.
import {faceGraph} from "./island-control-volume.js?v=0.0.1.0";
export const REGION_AREA=109991,REGION_WIDTH=440,REGION_HEIGHT=340;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);},gauss=(x,z,cx,cz,sx,sz)=>Math.exp(-(((x-cx)/sx)**2+((z-cz)/sz)**2));
const hash=(a,b,seed)=>{let n=Math.imul(a+137,73856093)^Math.imul(b+271,19349663)^seed;n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;};
function noise2(x,z,seed){const a=Math.floor(x),b=Math.floor(z),u=smooth(x-a),v=smooth(z-b),ab=hash(a,b,seed)*(1-u)+hash(a+1,b,seed)*u,cd=hash(a,b+1,seed)*(1-u)+hash(a+1,b+1,seed)*u;return ab*(1-v)+cd*v;}
class Heap{
 constructor(){this.ids=[];this.cost=[];}
 push(id,c){let i=this.ids.length;this.ids.push(id);this.cost.push(c);while(i){const p=(i-1)>>1;if(this.cost[p]<=c)break;this.ids[i]=this.ids[p];this.cost[i]=this.cost[p];i=p;}this.ids[i]=id;this.cost[i]=c;}
 pop(){if(!this.ids.length)return null;const id=this.ids[0],cost=this.cost[0],last=this.ids.pop(),c=this.cost.pop();if(this.ids.length){let i=0;while(i*2+1<this.ids.length){let j=i*2+1;if(j+1<this.ids.length&&this.cost[j+1]<this.cost[j])j++;if(this.cost[j]>=c)break;this.ids[i]=this.ids[j];this.cost[i]=this.cost[j];i=j;}this.ids[i]=last;this.cost[i]=c;}return [id,cost];}
}
export const LANDFORM=Object.freeze({PLAIN:0,HILL:1,RIDGE:2,SLOPE:3,GULLY:4,CHANNEL:5,LAKE:6,WETLAND:7,FLOODPLAIN:8,SHORE:9});
export const HABITAT=Object.freeze({MEADOW:0,WOODLAND:1,DRY_GRASS:2,RIPARIAN:3,WETLAND:4,OPEN_WATER:5,ROCK:6,SETTLEMENT:7,PATH:8});
export function createRegionalTerrain(seed=12138,{width=REGION_WIDTH,height=REGION_HEIGHT,target=REGION_AREA}={}){
 if(!Number.isSafeInteger(seed)||!Number.isSafeInteger(target)||target<=0||target>width*height)throw Error("Invalid regional area");
 const score=new Float64Array(width*height),rank=Array.from({length:score.length},(_,i)=>i),phase=(seed%313)/313*Math.PI*2;
 for(let r=0;r<height;r++)for(let c=0;c<width;c++){
   const x=(c+.5-width/2)/(width*.48),z=(r+.5-height/2)/(height*.47),a=Math.atan2(z,x);
   score[r*width+c]=(x*x+z*z)/(1+.055*Math.sin(5*a+phase)+.035*Math.cos(9*a-phase)+.025*Math.sin(13*a+phase));
 }
 rank.sort((a,b)=>score[a]-score[b]||a-b);const mask=new Uint8Array(score.length);for(let i=0;i<target;i++)mask[rank[i]]=1;
 const threshold=score[rank[target-1]],graph=faceGraph(width,height,mask),n=graph.count,cellGrid=new Int32Array(n),x=new Float64Array(n),z=new Float64Array(n),elevation=new Float64Array(n),rowOf=new Int32Array(n),colOf=new Int32Array(n);
 for(let r=0;r<height;r++)for(let c=0;c<width;c++){const i=graph.ids[r*width+c];if(i<0)continue;cellGrid[i]=r*width+c;rowOf[i]=r;colOf[i]=c;x[i]=c+.5-width/2;z[i]=r+.5-height/2;
  const X=x[i],Z=z[i],axis=-38+24*Math.sin(Z*.018)+.11*Z,d=Math.abs(X-axis),floor=2.2+(height/2-Z)*.038+.16*Math.sin(Z*.06),broad=8+24*gauss(X,Z,-130,-65,72,77)+18*gauss(X,Z,104,-103,66,62)+17*gauss(X,Z,132,47,69,67)+5*gauss(X,Z,-98,88,65,65);
  const relief=1.25*Math.sin(X*.067+phase)*Math.cos(Z*.041)+.55*Math.sin((X+Z)*.113)+.22*Math.cos(X*.21-Z*.15+phase);
  let h=Math.min(broad+relief,floor+.022*d**1.45+(.30+.008*d)*Math.sin(Z*.11+X*.035)**2);
  // Natural bed depression along the valley. The actual lake extent is
  // subsequently derived from a priority-flood spill surface, not a texture.
  h-=4.5*gauss(X,Z,-38+24*Math.sin(25*.018)+.11*25,25,26,30);
  // Broad accessible terrace on the east side, gently blended into hills.
  const terrace=smooth((1-Math.hypot((X-82)/45,(Z-57)/35))/.45);h=h*(1-terrace)+(20+.025*(X-82)+.008*(Z-57))*terrace;
  const edge=smooth((threshold-score[r*width+c])/.13);elevation[i]=Math.max(.35,.55+(h-.55)*edge);
 }
 const near=(i,fn)=>{const r=rowOf[i],c=colOf[i];for(let s=0;s<4;s++){const a=c+(s===0?-1:s===1?1:0),b=r+(s===2?-1:s===3?1:0);if(a>=0&&a<width&&b>=0&&b<height){const j=graph.ids[b*width+a];if(j>=0)fn(j,s);}}};
 // Priority flood obtains a true non-decreasing spill path to an open edge
 // for every active cell. Parent indices are assigned once when visited.
 const filled=Float64Array.from(elevation),downstream=new Int32Array(n).fill(-1),seen=new Uint8Array(n),order=new Int32Array(n),heap=new Heap(),edge=new Uint8Array(n);let count=0;
 for(const i of graph.boundaryCells)if(!seen[i]){seen[i]=edge[i]=1;heap.push(i,filled[i]);}
 while(heap.ids.length){const [i,h]=heap.pop();order[count++]=i;near(i,j=>{if(seen[j])return;seen[j]=1;downstream[j]=i;filled[j]=Math.max(elevation[j],h+1e-7);heap.push(j,filled[j]);});}
 if(count!==n)throw Error("Disconnected regional control volume");
 const contributing=new Float64Array(n).fill(1);for(let k=n-1;k>=0;k--){const i=order[k],j=downstream[i];if(j>=0)contributing[j]+=contributing[i];}
 const slope=new Float64Array(n),depth=new Float64Array(n),landform=new Uint8Array(n),habitat=new Uint8Array(n),conductivity=new Float64Array(n),hydraulicK=new Float64Array(n),porosity=new Float64Array(n),surfaceWaterDepth=new Float64Array(n),rootWaterDepth=new Float64Array(n),vadoseWaterDepth=new Float64Array(n),aquiferWaterDepth=new Float64Array(n),poolWaterDepth=new Float64Array(n),plantC=new Float64Array(n),litterC=new Float64Array(n),mineralN=new Float64Array(n),mineralP=new Float64Array(n),poolCover=new Uint8Array(n);
 for(let i=0;i<n;i++){
   let max=0;near(i,j=>max=Math.max(max,Math.abs(elevation[j]-elevation[i])));slope[i]=max;depth[i]=Math.max(0,filled[i]-elevation[i]);
   const X=x[i],Z=z[i],axis=-38+24*Math.sin(Z*.018)+.11*Z,dist=Math.abs(X-axis),lake=depth[i]>.30,wet=depth[i]>.035||contributing[i]>650&&max<.06,channel=contributing[i]>420&&downstream[i]>=0,shore=edge[i]||elevation[i]<1.2,high=elevation[i]>25;
   let l=LANDFORM.PLAIN,hab=HABITAT.MEADOW;
   if(lake){l=LANDFORM.LAKE;hab=HABITAT.OPEN_WATER;poolCover[i]=1;poolWaterDepth[i]=depth[i]-.12;}
   else if(wet){l=LANDFORM.WETLAND;hab=HABITAT.WETLAND;surfaceWaterDepth[i]=Math.max(0,depth[i]-.12);}
   else if(channel){l=LANDFORM.CHANNEL;hab=HABITAT.RIPARIAN;surfaceWaterDepth[i]=Math.min(.025,contributing[i]*.000006);}
   else if(shore){l=LANDFORM.SHORE;hab=HABITAT.DRY_GRASS;}
   else if(high&&max<.18){l=LANDFORM.RIDGE;hab=HABITAT.WOODLAND;}
   else if(max>.32){l=LANDFORM.SLOPE;hab=HABITAT.ROCK;}
   else if(max>.14&&contributing[i]>45){l=LANDFORM.GULLY;hab=HABITAT.RIPARIAN;}
   else if(elevation[i]>17){l=LANDFORM.HILL;hab=HABITAT.WOODLAND;}
   else if(dist<22&&max<.12){l=LANDFORM.FLOODPLAIN;hab=HABITAT.MEADOW;}
   else if((.63*noise2(X/28,Z/28,seed)+.27*noise2(X/11,Z/11,seed+31)+.10*noise2(X/4,Z/4,seed+71))>.52){hab=HABITAT.WOODLAND;}
   if(!lake&&!wet&&!channel&&max<.18&&Math.hypot((X-82)/30,(Z-57)/25)<1&&elevation[i]>5)hab=HABITAT.SETTLEMENT;
   landform[i]=l;habitat[i]=hab;
 }
 // Dijkstra over actual dry passable terrain, not a straight path through a
 // wetland or cliff. Link terrace to an interior cultivation meadow.
 let start=-1,best=Infinity;for(let i=0;i<n;i++)if(habitat[i]===HABITAT.SETTLEMENT){const d=(x[i]-82)**2+(z[i]-57)**2;if(d<best){best=d;start=i;}}
 const prev=new Int32Array(n).fill(-1),cost=new Float64Array(n).fill(Infinity),roadHeap=new Heap();let goal=-1;
 if(start>=0){cost[start]=0;roadHeap.push(start,0);while(roadHeap.ids.length){const [i,cost0]=roadHeap.pop();if(cost0!==cost[i])continue;if(!edge[i]&&habitat[i]===HABITAT.MEADOW&&Math.hypot(x[i]-82,z[i]-57)>31&&slope[i]<.17){goal=i;break;}near(i,j=>{if(poolCover[j]||habitat[j]===HABITAT.WETLAND||landform[j]===LANDFORM.CHANNEL||slope[j]>.5)return;const d=cost0+1+12*Math.abs(elevation[j]-elevation[i])**2;if(d<cost[j]){cost[j]=d;prev[j]=i;roadHeap.push(j,d);}});}}
 const route=[];if(goal>=0){for(let i=goal;i>=0;i=prev[i]){route.push(i);if(habitat[i]!==HABITAT.SETTLEMENT)habitat[i]=HABITAT.PATH;if(i===start)break;}}route.reverse();
 const garden=new Uint8Array(n);let gardenArea=0;if(goal>=0)for(let i=0;i<n;i++){if(!edge[i]&&!poolCover[i]&&habitat[i]===HABITAT.MEADOW&&slope[i]<.20&&Math.hypot(x[i]-x[goal],z[i]-z[goal])<45){garden[i]=1;gardenArea++;}}if(goal>=0&&!garden[goal]){garden[goal]=1;gardenArea++;}
 const maxSlopeForTree=i=>slope[i]<.20&&surfaceWaterDepth[i]<.025;
 const trees=[],buildings=[];for(let i=0;i<n;i++){const hab=habitat[i],l=landform[i],wet=hab===HABITAT.WETLAND||hab===HABITAT.RIPARIAN||l===LANDFORM.FLOODPLAIN,rock=hab===HABITAT.ROCK,urban=hab===HABITAT.SETTLEMENT||hab===HABITAT.PATH;
   conductivity[i]=rock?2.2:wet?1.45:1.1;hydraulicK[i]=urban?2e-7:rock?2e-6:wet?1.5e-6:1e-5;porosity[i]=rock?.22:wet?.51:.43;
   rootWaterDepth[i]=.60*porosity[i]*(wet?.88:.58);vadoseWaterDepth[i]=.80*porosity[i]*(wet?.82:.48);aquiferWaterDepth[i]=1.6*.24*(wet?.8:.48);
   plantC[i]=hab===HABITAT.WOODLAND?1.2:hab===HABITAT.MEADOW?.35:hab===HABITAT.RIPARIAN?.5:hab===HABITAT.WETLAND?.45:hab===HABITAT.DRY_GRASS?.12:hab===HABITAT.OPEN_WATER?.06:rock?.025:urban?.015:0;
   litterC[i]=hab===HABITAT.WOODLAND?1.4:urban?.025:wet?.6:.3;mineralN[i]=wet?.025:.012;mineralP[i]=wet?.004:.002;
   if((hab===HABITAT.WOODLAND||hab===HABITAT.RIPARIAN&&maxSlopeForTree(i))&&colOf[i]%9===2+Math.floor(5*hash(Math.floor(colOf[i]/9),Math.floor(rowOf[i]/9),seed+81))&&rowOf[i]%9===2+Math.floor(5*hash(Math.floor(colOf[i]/9),Math.floor(rowOf[i]/9),seed+91))&&hash(colOf[i],rowOf[i],seed)>.12){const height=4+hash(colOf[i],rowOf[i],seed+1)*7,radius=.07+height*.013;const kind=wet?"riparian":elevation[i]>19&&hash(colOf[i],rowOf[i],seed+52)>.30?"conifer":"broadleaf";trees.push({cell:i,x:x[i],z:z[i],height,radius,kind});}
   if(hab===HABITAT.SETTLEMENT&&colOf[i]%12===6&&rowOf[i]%12===6&&slope[i]<.13){let ok=true;for(let rr=-3;rr<=3;rr++)for(let cc=-3;cc<=3;cc++){const j=graph.ids[(rowOf[i]+rr)*width+colOf[i]+cc];if(j===undefined||j<0||habitat[j]!==HABITAT.SETTLEMENT)ok=false;}if(ok)buildings.push({cell:i,x:x[i],z:z[i],width:6,depth:7,height:5.5});}
 }
 let min=Infinity,max=-Infinity,lakeArea=0,lakeVolume=0;const landformCounts=Array(10).fill(0),habitatCounts=Array(9).fill(0);for(let i=0;i<n;i++){min=Math.min(min,elevation[i]);max=Math.max(max,elevation[i]);landformCounts[landform[i]]++;habitatCounts[habitat[i]]++;lakeArea+=poolCover[i];lakeVolume+=poolWaterDepth[i];}
 let signature=2166136261;const hashByte=b=>{signature=Math.imul(signature^b,16777619);};for(const a of [mask,elevation,landform,habitat])for(const b of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))hashByte(b);for(const p of trees)for(const b of new Uint8Array(new Float64Array([p.cell,p.height,p.radius,p.kind==="conifer"?1:p.kind==="riparian"?2:0]).buffer))hashByte(b);const terrainSignature=(signature>>>0).toString(16).padStart(8,"0");
 return {seed,terrainSignature,width,height,count:n,areaM2:n,cellSizeM:1,graph,mask,cellGrid,x,z,elevation,filled,downstream,order,contributing,slope,depth,landform,habitat,conductivity,hydraulicK,porosity,poolCover,garden,waterDepths:{surface:surfaceWaterDepth,root:rootWaterDepth,vadose:vadoseWaterDepth,aquifer:aquiferWaterDepth,pool:poolWaterDepth},biology:{plantC,litterC,mineralN,mineralP},trees,buildings,route,stats:{minElevation:min,maxElevation:max,lakeArea,lakeVolume,landformCounts,habitatCounts,treeCount:trees.length,buildingCount:buildings.length,gardenArea,roadLength:Math.max(0,route.length-1)}};
}
