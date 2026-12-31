import test from "node:test";
import assert from "node:assert/strict";
import {createRegionalTerrain,REGION_AREA,LANDFORM,HABITAT} from "../js/island-region-terrain.js";
test("exact 109991 connected 1 m² cells, real drainage/spill topology and habitat mosaic",()=>{
 const t0=performance.now(),r=createRegionalTerrain(),g=r.graph;console.log("Regional terrain",r.stats,"faces",g.from.length,"ms",Math.round(performance.now()-t0));
 assert.equal(r.count,REGION_AREA);assert.equal(r.areaM2,109991);assert.equal(r.cellSizeM,1);assert.equal(r.order.length,r.count);
 const rank=new Int32Array(r.count);for(let n=0;n<r.count;n++)rank[r.order[n]]=n;
 let discharge=0;for(let i=0;i<r.count;i++){const d=r.downstream[i];if(d<0)discharge+=r.contributing[i];else{assert(rank[d]<rank[i]);assert(r.filled[d]<r.filled[i]);assert.equal(Math.abs(r.x[d]-r.x[i])+Math.abs(r.z[d]-r.z[i]),1);}}
 assert.equal(discharge,r.count);assert(r.stats.maxElevation>20);assert(r.stats.minElevation<1);for(const key of [LANDFORM.HILL,LANDFORM.RIDGE,LANDFORM.SLOPE,LANDFORM.GULLY,LANDFORM.CHANNEL,LANDFORM.LAKE,LANDFORM.WETLAND,LANDFORM.FLOODPLAIN])assert(r.stats.landformCounts[key]>0,"missing landform "+key);
 assert(r.stats.lakeArea>100&&r.stats.lakeVolume>100);assert(r.stats.treeCount>50);assert(r.stats.buildingCount>0);assert(r.route.length>10);for(const i of r.route)assert(r.habitat[i]===HABITAT.PATH||r.habitat[i]===HABITAT.SETTLEMENT);
 for(let i=0;i<r.count;i++){assert(r.waterDepths.root[i]<=.6*r.porosity[i]);assert.equal(r.poolCover[i]>0,r.landform[i]===LANDFORM.LAKE);if(r.poolCover[i])assert(r.waterDepths.pool[i]<=r.depth[i]);}
 const b=createRegionalTerrain();assert.deepEqual(b.elevation,r.elevation);assert.deepEqual(b.downstream,r.downstream);assert.deepEqual(b.trees,r.trees);assert.deepEqual(b.buildings,r.buildings);
});
