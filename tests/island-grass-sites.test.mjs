import test from "node:test";
import assert from "node:assert/strict";
import {createGrassSlots,eligibleGrassSite,GRASS_TUFT_CAPACITY} from "../js/island-grass-sites.js";
import {seededRandom} from "../js/island-detail.js";
import {clamp,trailZ,terrainHeight} from "../js/island-world.js";

test("exactly 2^15 distinct eligible potential crowns with original 18625 retained",()=>{
 const slots=createGrassSlots(),original=[],r=seededRandom(3546),spacing=.080;
 assert.equal(GRASS_TUFT_CAPACITY,32768);
 assert.equal(slots.length,GRASS_TUFT_CAPACITY);
 assert.equal(new Set(slots.map(p=>p.x+","+p.z)).size,slots.length);
 for(let j=0;j<Math.ceil(9.44/spacing);j++)for(let i=0;i<Math.ceil(15.7/spacing);i++){
  const x=-7.85+(i+.5+(r()-.5)*.72)*spacing,z=-4.72+(j+.5+(r()-.5)*.72)*spacing;
  if(!eligibleGrassSite(x,z))continue;
  const margin=.25+.75*clamp((Math.abs(z-trailZ(x))-.14)/.45,0,1);
  original.push({x,z,base:terrainHeight([x,z]),rot:r()*6.283,scale:(.60+r()*.54)*(.54+.46*margin),tone:r(),rank:r(),margin,variant:(i+j*7)%9});
 }
 assert.equal(original.length,18625);
 assert.deepEqual(slots.slice(0,original.length),original);
 for(const p of slots){assert(eligibleGrassSite(p.x,p.z));assert(p.rank>=0&&p.rank<1);assert(p.variant>=0&&p.variant<9);}
 assert.deepEqual(slots,createGrassSlots());
 const quadrants=points=>Array.from({length:4},(_,i)=>points.filter(p=>(p.x>=0?1:0)+(p.z>=0?2:0)===i).length);
 const a=quadrants(original),b=quadrants(slots.slice(original.length));
 for(let i=0;i<4;i++)assert(Math.abs(b[i]/(slots.length-original.length)-a[i]/original.length)<.03);
});
