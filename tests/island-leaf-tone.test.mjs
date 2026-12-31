import test from "node:test";
import assert from "node:assert/strict";
import {canopyLeafTone,airLeafTone,groundLeafTone,mixLeafTone,litterDisplayTone,validLeafTone} from "../js/island-leaf-tone.js";
import {advanceLitter,newLitter,shedLeaf,litterAir,driftLitter,advanceNutrient,validLitter} from "../js/island-litter.js";
const spring={leaf:"#75a45d",winter:0},autumn={leaf:"#ba6b35",winter:0},winter={leaf:"#436b5a",winter:1};
test("canopy, newly shed leaves and overwintered foliage follow one shared spectral palette",()=>{
 for(const tree of [0,1])for(const p of [spring,autumn,winter])assert(validLeafTone(canopyLeafTone(tree,p,.86,.24)));
 const green=canopyLeafTone(1,spring),gold=canopyLeafTone(1,autumn),dry=canopyLeafTone(1,winter);
 assert(green[1]>green[0]);assert(gold[0]>gold[1]&&dry[0]>dry[1]);
 assert.equal(canopyLeafTone(0,spring)[3],1);assert.deepEqual(canopyLeafTone(0,spring),canopyLeafTone(0,autumn));
 assert(litterDisplayTone(green,.5)[1]>litterDisplayTone(green,.5)[0]);assert(litterDisplayTone(gold,.5)[0]>litterDisplayTone(gold,.5)[1]);
});
test("falling leaf color is captured at shedding, mixed by carbon and preserved on landing and drift",()=>{
 const trees=[[0,0,1],[0,0,1]],litter=newLitter(trees),a=canopyLeafTone(1,spring),b=canopyLeafTone(1,autumn);
 shedLeaf(litter,1,.001,.00001,a);shedLeaf(litter,1,.001,.00002,b);
 const expected=mixLeafTone(a,.001,b,.001),x={p:[0,0],windX:0,windZ:0,wind:.7,moisture:.12,snow:0,soilTemp:18,rootOxygen:1,freshLeafC:0,freshLeafN:0,agedLeafC:0,agedLeafN:0,humusC:0,humusN:0,neighbors:[]};
 const dest={...x,p:[1,0],neighbors:[]};x.neighbors=[dest];x.windX=1;
 const env={trees,random:()=>.5,localEnv:()=>x,height:()=>0,onIsland:()=>true,pondFactor:()=>2,roofAt:()=>-1,hydro:{depositOrganic(){throw Error("unexpected pond")},depositN(){}},carbon:{deposit(){},output(){throw Error("unexpected export")}}};
 advanceLitter(litter,0,env);
 assert.equal(litter.air.length,1);assert.deepEqual(airLeafTone(litter.air[0]),expected);assert.equal(litterAir(litter,"c"),.002);assert(validLitter(litter,2));
 const saved=JSON.parse(JSON.stringify(litter));assert.deepEqual(saved.air[0].tone,expected);
 advanceLitter(saved,12,env);assert.equal(saved.air.length,0);assert.equal(x.freshLeafC,.002);assert.deepEqual(groundLeafTone(x,false),expected);
 driftLitter([x,dest],2,()=>-1,env.hydro);assert(dest.freshLeafC>0);assert.deepEqual(groundLeafTone(dest,false),expected);assert(Math.abs(x.freshLeafC+dest.freshLeafC-.002)<1e-14);
 advanceNutrient(dest,2,1,env.hydro,env.carbon,saved);assert(dest.agedLeafC>0&&validLeafTone(groundLeafTone(dest,true)));assert(groundLeafTone(dest,true)[0]>groundLeafTone(dest,true)[1]);
});
