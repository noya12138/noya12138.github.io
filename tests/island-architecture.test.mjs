import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import {letters,bw,bh,startX,gap,buildingZones} from "../js/island-world.js";
import {facadePlan,buildFacade,buildingPalettes,facadeCrack} from "../js/island-architecture.js";
const config=i=>({bw,bh,x0:startX+i*(5*bw+gap),z:(buildingZones[i].z1+buildingZones[i].z2)/2});
test("architectural plan preserves every occupied cell, door, roof and open letter counter",()=>{
 for(let i=0;i<letters.length;i++){
  const grid=letters[i],p=facadePlan(grid,i,config(i));
  assert.equal(p.cells.length,grid.join("").split("1").length-1);
  const occupied=new Set(p.cells.map(c=>c.r+":"+c.c));let roofs=0,doors=0;
  for(let r=0;r<grid.length;r++)for(let c=0;c<5;c++){
   assert.equal(occupied.has(r+":"+c),grid[r][c]==="1");
   if(grid[r][c]!=="1")continue;
   if(r===0||grid[r-1][c]!=="1"){roofs++;assert.equal(p.roofs.filter(q=>q.r===r&&c>=q.start&&c<q.end).length,1);}
   if(r===grid.length-1&&(c+i)%4===0){doors++;assert.ok(p.doors.some(q=>q.r===r&&q.c===c));assert.ok(!p.windows.some(q=>q.r===r&&q.c===c&&q.side==="front"));}
  }
  assert.equal(p.roofs.reduce((n,r)=>n+r.end-r.start,0),roofs);assert.equal(p.doors.length,doors);
  for(const q of p.windows){assert.ok(p.occupied(q.r,q.c));if(q.side==="left")assert.ok(!p.occupied(q.r,q.c-1));if(q.side==="right")assert.ok(!p.occupied(q.r,q.c+1));}
 }
});
test("geometry detail is bounded, authored on real facade segments, original hinges and eaves stay attached",()=>{
 const cube=new THREE.BoxGeometry(1,1,1),m=new THREE.MeshStandardMaterial(),materials=Object.fromEntries(["wall","roof","frame","glass","door","plinth","trim","metal","brass","interior"].map(k=>[k,m]));
 for(let i=0;i<letters.length;i++){
  const group=new THREE.Group(),cfg=config(i),box=(parent,mat,x,y,z,w,h,d)=>{const o=new THREE.Mesh(cube,mat);o.position.set(x,y,z);o.scale.set(w,h,d);parent.add(o);return o;};
  const model=buildFacade(THREE,{group,box,materials,grid:letters[i],index:i,...cfg});
  assert(model.stats.elements>700);assert(model.stats.windows>25);
  const plan=facadePlan(letters[i],i,cfg);
  assert.equal(model.doorLeaves.length,plan.doors.length);
  for(const d of model.doorLeaves){const q=plan.doors.find(q=>q.c===d.c);assert.equal(d.leaf.parent,group);assert(Math.abs(d.leaf.position.x-(q.x-.105))<1e-10);assert.equal(d.leaf.position.z,cfg.z+.581);}
  const bounds=new THREE.Box3().setFromObject(group);
  assert(bounds.min.x>=cfg.x0-.15&&bounds.max.x<=cfg.x0+5*bw+.15);
  assert(bounds.min.z>=cfg.z-.67&&bounds.max.z<=cfg.z+.78);
  const top=Math.max(...plan.roofs.map(q=>q.y));assert(bounds.max.y<=top+.085&&bounds.max.y>=top);
  assert.equal(model.eaves.length,plan.roofs.reduce((n,r)=>n+r.end-r.start,0));
  for(const e of model.eaves)assert(plan.roofs.some(r=>e.x>=r.x-r.width/2&&e.x<=r.x+r.width/2&&Math.abs(e.y-r.y-.02)<1e-10));
 }
 assert.equal(new Set(buildingPalettes.map(p=>p.roof)).size,4);
});
 test("weathering cracks belong to masonry flanks and never cross recessed panes",()=>{
  for(let seed=0;seed<100;seed++){const points=facadeCrack({x:0,y:1,z:0,bw,bh,seed});
   for(const [x,y,z] of points){assert(Math.abs(x)>.276/2);assert(Math.abs(x)<bw/2);assert(Math.abs(y-1)<bh/2);assert.equal(z,.524);}
  }
 });
