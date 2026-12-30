import test from 'node:test';
import assert from 'node:assert/strict';
import {ACTIVE_LAYOUT,createIslandLayout,polygonContains,COMPACT_OUTLINE} from '../js/island-layout.js';
import {WORLD,regionGeometry} from '../js/island-core.js';
import {createIslandWorld,free,onIsland,treeSpecs,terrainMesh,terrainHeight,pond,buildingZones,islandResidents} from '../js/island-world.js';
import {createIslandPhysics} from '../js/island-physics.js';
import {createIslandSave,encodeCheckpoint,decodeCheckpoint,SAVE_KEY,BACKUP_KEY} from '../js/island-save.js';
const near=(a,b,t=1e-9)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
test('both layout contracts preserve physical cell spacing and original lattice centers',()=>{
 const a=createIslandLayout(),b=createIslandLayout('expanded');assert.equal(a.cellCount,395);assert.equal(b.cellCount,688);assert.equal(b.fieldColumns*b.fieldRows,864);
 const ga=regionGeometry(a.outline,a.cellCount),gb=regionGeometry(b.outline,b.cellCount);near(gb.polygonAreaM2/ga.polygonAreaM2,1.30*1.34);near(gb.cellSizeM,3);
 assert(Math.abs(gb.gridAreaM2-gb.polygonAreaM2)/gb.polygonAreaM2<.02);
 for(let i=0;i<a.fieldColumns;i++)for(let j=0;j<a.fieldRows;j++){const p=a.fieldPoint(i,j);assert.deepEqual(p,b.fieldPoint(i+b.offset[0],j+b.offset[1]));if(polygonContains(a.outline,p))assert(polygonContains(b.outline,p));}
});
test('active world geometry, actual mesh and aligned resident/animal paths',()=>{
 const s=ACTIVE_LAYOUT,w=createIslandWorld({seed:2001}),v=w.snapshot(),m=terrainMesh();assert.equal(v.fieldCells.length,s.cellCount);assert(v.core.audit.ok);assert.equal(WORLD.lengthMeters,5);assert.equal(WORLD.fieldSpacing,.6);assert.equal(buildingZones.length,4);assert.equal(treeSpecs.length,s.expanded?5:2);
 const xs=[],zs=[];for(let i=0;i<m.vertices.length;i+=3){xs.push(m.vertices[i]);zs.push(m.vertices[i+2]);assert(Number.isFinite(m.vertices[i+1]));}
 const polyX=s.outline.map(p=>p[0]),polyZ=s.outline.map(p=>p[1]);near(Math.min(...xs),Math.min(...polyX),.002);near(Math.max(...xs),Math.max(...polyX),.002);near(Math.min(...zs),Math.min(...polyZ),.002);near(Math.max(...zs),Math.max(...polyZ),.002);
 assert(islandResidents.plans.every(p=>{const end=p.pts.at(-1);return p.length>0&&onIsland(p.home)&&onIsland(end)&&!onIsland([end[0]+p.exit*.25,end[1]]);}));
 if(s.expanded){const extra=v.fieldCells.filter(c=>!polygonContains(COMPACT_OUTLINE,c.p));assert.equal(extra.length,293);assert(extra.some(c=>terrainHeight(c.p)<-.045)&&extra.some(c=>terrainHeight(c.p)>.12));assert(v.worldItems.filter(o=>o.stage==='planted').some(o=>!polygonContains(COMPACT_OUTLINE,o.p)));}
 w.dispose();
});
test('expanded native physics, new-land influence, checksummed independent save and deterministic resume',{skip:!ACTIVE_LAYOUT.expanded},async()=>{
 const w=createIslandWorld({seed:2002,physics:await createIslandPhysics()});let r;
 try{const c=w.snapshot().fieldCells.find(c=>!polygonContains(COMPACT_OUTLINE,c.p)&&free(c.p));assert(c);assert(w.intervene("rain",c.p,.7).ok);assert(w.intervene("stone",c.p,.5).ok);for(let i=0;i<90;i++)w.advance(1/30);
 const s=w.snapshot(),cp=w.saveState();assert(s.core.audit.ok);assert.equal(cp.core.layout,'expanded');assert.equal(s.physics.steps,180);
 const store=new Map([['noya.island.checkpoint.v1','protected classic'],['noya.island.checkpoint.v1.backup','protected classic backup']]),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},save=createIslandSave(storage);assert.equal(save.options.length,0);save.accept(null,w);assert(save.save(w).ok);assert.equal(store.get('noya.island.checkpoint.v1'),'protected classic');assert.equal(store.get('noya.island.checkpoint.v1.backup'),'protected classic backup');assert(SAVE_KEY.endsWith('.expanded'));
 for(let i=0;i<30;i++)w.advance(1/30);assert(save.save(w).ok);assert(store.has(BACKUP_KEY));const saved=decodeCheckpoint(store.get(SAVE_KEY)).checkpoint;assert.equal(JSON.stringify(saved),JSON.stringify(w.saveState()));console.log('expanded checkpoint lengths',JSON.stringify(saved).length,store.get(SAVE_KEY).length,store.get(BACKUP_KEY).length);
 r=createIslandWorld({seed:saved.seed,physics:await createIslandPhysics(),checkpoint:saved});assert.equal(JSON.stringify(r.saveState()),JSON.stringify(saved));for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.equal(JSON.stringify(r.saveState()),JSON.stringify(w.saveState()));assert(w.snapshot().core.audit.ok);
 const wrong=structuredClone(saved);delete wrong.core.layout;assert.throws(()=>decodeCheckpoint(encodeCheckpoint(wrong)),/layout/);
 }finally{w.dispose();r?.dispose();}
});

test('pore roundoff migration is narrowly bounded, and genuine negative stocks are rejected',()=>{
 const w=createIslandWorld({seed:2020}),cp=w.saveState();let r;
 try{
  const c=cp.field.find(c=>!c.pondCell&&c.groundV===0&&c.soilV>0);
  const tiny=2e-25;c.soilIceV=tiny;c.groundV=c.groundIceV=-tiny;
  r=createIslandWorld({seed:2020,checkpoint:cp});const fixed=r.snapshot().fieldCells.find(x=>x.i===c.i&&x.j===c.j);assert.equal(fixed.groundV,0);assert.equal(fixed.groundIceV,0);assert.equal(fixed.soilIceV,0);assert(r.snapshot().core.audit.ok);
  const bad=structuredClone(cp),b=bad.field.find(x=>x.i===c.i&&x.j===c.j);b.groundV=b.groundIceV=-1e-8;b.soilIceV=1e-8;assert.throws(()=>createIslandWorld({seed:2020,checkpoint:bad}),/pore phase/);
 }finally{w.dispose();r?.dispose();}
});
