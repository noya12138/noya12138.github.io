import test from "node:test";
import assert from "node:assert/strict";
import {buildRegionMesh,buildWaterMesh} from "../js/island-region-render.js";
test("shoreline mesh clips real wet triangles without inventing cells or changing physical depths",()=>{
 const t={width:2,height:1,count:2,cellGrid:new Int32Array([0,1]),ids:new Int32Array([0,1]),elevation:new Float32Array([0,.10])},terrain=buildRegionMesh(t),s={water:new Float32Array([.018,0]),ice:new Float32Array(2),turbidity:new Float32Array(2)},before=[...s.water],mesh=buildWaterMesh(t,terrain,s);
 assert.equal(mesh.wetCount,1);assert(mesh.pos.length>0&&mesh.pos.every(Number.isFinite));assert.equal(mesh.pos.length,mesh.colors.length);
 for(let i=0;i<mesh.pos.length;i+=3)assert(mesh.pos[i]<=1e-8,"outside physical wet cell");
 assert.deepEqual([...s.water],before);
});

import {smoothWaterNormals} from "../js/island-region-render.js";
test("connected water shading shares exact normals between adjacent verified triangles",()=>{const p=Float32Array.from([0,0,0,0,0,1,1,0,0,1,0,0,0,0,1,1,.1,1]),n=smoothWaterNormals(p);assert.deepEqual(Array.from(n.slice(6,9)),Array.from(n.slice(9,12)));assert.deepEqual(Array.from(n.slice(3,6)),Array.from(n.slice(12,15)));for(let i=0;i<n.length;i+=3)assert(Math.abs(Math.hypot(n[i],n[i+1],n[i+2])-1)<1e-6);});
