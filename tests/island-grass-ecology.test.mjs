import test from "node:test";
import assert from "node:assert/strict";
import {initTurf,advanceTurf,turfCarbon,turfPatch,turfCapacity,turfAppearance,turfEstablishment,TURF_COVER_COEFFICIENT} from "../js/island-vegetation.js";
import {spreadGroundLife} from "../js/island-soil-life.js";
const cell=(x,z,habitat=1)=>({p:[x,z],i:Math.round(x/.6),j:Math.round(z/.6),grassHabitat:habitat,grassShoot:0,grassRoot:0,grassN:0,grassSeedC:0,grassSeedN:0,mossC:0,mossN:0,soilCarbon:.08,nMass:.05,soilTemp:21,sun:.9,snow:0,water:0,moisture:.51,rootOxygen:.95,compaction:0,windX:0,windZ:0,neighbors:[]});
function ledger(cells){
 let airC=1,water=1;
 const at=p=>cells.find(c=>c.p===p);
 const hydro={takeN:(p,q)=>{const c=at(p),n=Math.min(c.nMass,q);c.nMass-=n;return n;},depositN:(p,q)=>at(p).nMass+=q,transpire:(p,q)=>{const v=Math.min(water,q);water-=v;return v;}};
 const carbon={fix:q=>{const v=Math.min(airC,q);airC-=v;return v;},deposit:(c,q)=>c.soilCarbon+=q,respire:q=>airC+=q};
 return {hydro,carbon,totals:()=>[airC+cells.reduce((s,c)=>s+turfCarbon(c)+c.grassSeedC+c.soilCarbon,0),cells.reduce((s,c)=>s+c.nMass+c.grassN+c.grassSeedN,0)]};
}
const close=(a,b)=>assert(Math.abs(a-b)<1e-10,`${a} differs from ${b}`);
test("initial biomass is spatially coherent and heterogeneous, path stays sparse, and C/N remain conserved",()=>{
 const cells=[];for(let i=0;i<25;i++)for(let j=0;j<15;j++)cells.push(cell(-7.2+i*.6,-4.2+j*.6));
 const {hydro,totals}=ledger(cells),initial=totals();for(const c of cells)initTurf(c,hydro);
 let density=cells.map(c=>turfAppearance(c).density).sort((a,b)=>a-b);
 assert(density[20]<.15&&density.at(-20)>.75);assert(density.at(-20)-density[20]>.55);assert.equal(TURF_COVER_COEFFICIENT,3.8);
 const mean=cells.reduce((s,c)=>s+turfPatch(c),0)/cells.length;
 let self=0,adj=0;for(let i=0;i<24;i++)for(let j=0;j<15;j++){const a=turfPatch(cells[i*15+j])-mean,b=turfPatch(cells[(i+1)*15+j])-mean;self+=a*a;adj+=a*b;}
 assert(adj/self>.65);
 const a=cell(1.2,1.8),path=cell(1.2,1.8,.08),none=cell(1.2,1.8,0);
 for(const c of [a,path,none])initTurf(c,ledger([c]).hydro);
 assert(path.grassShoot<a.grassShoot*.09);assert.equal(turfAppearance(none).height,0);assert.equal(turfAppearance(none).density,0);
 for(const [i,v] of totals().entries())close(v,initial[i]);
 console.log({coverP05:density[20],coverP95:density.at(-20),neighborCorrelation:adj/self});
});
test("seed bank transports actual C/N downwind and germinates only in suitable open habitat",()=>{
 const donor=cell(0,0),east=cell(.6,0),west=cell(-.6,0),flood=cell(0,.6),road=cell(0,-.6,0);
 donor.windX=5;donor.grassShoot=.012;donor.grassRoot=.005;donor.grassN=.017/18;donor.neighbors=[east,west,flood,road];
 flood.water=1;flood.rootOxygen=0;const cells=[donor,east,west,flood,road],{hydro,carbon,totals}=ledger(cells),initial=totals();
 for(let i=0;i<1000;i++)spreadGroundLife(cells,.2,i,hydro,carbon,"summer");
 assert(east.grassSeedC>west.grassSeedC*1.5);assert(flood.grassSeedC>0);assert.equal(road.grassSeedC,0);
 assert.equal(flood.grassShoot,0);
 const before=east.grassShoot;for(let i=0;i<2000;i++)spreadGroundLife(cells,.2,i,hydro,carbon,"spring");
 assert(east.grassShoot>before&&east.grassRoot>0);assert.equal(flood.grassShoot,0);
 assert(donor.grassShoot+donor.grassRoot<.017);assert(turfEstablishment(east)>0&&turfEstablishment(flood)===0);
 for(const [i,v] of totals().entries())close(v,initial[i]);
 console.log({east:east.grassShoot,west:west.grassShoot,flood:flood.grassShoot});
});
test("biomass follows water, light, trampling and winter conditions without creating vegetation",()=>{
 const good=cell(0,0),dry=cell(.6,0),shade=cell(1.2,0),road=cell(1.8,0),empty=cell(2.4,0);
 const cells=[good,dry,shade,road,empty],{hydro,carbon,totals}=ledger(cells),initial=totals();
 for(const c of cells.slice(0,4)){c.grassShoot=.004;c.grassRoot=.003;c.grassN=.007/18;c.soilCarbon-=.007;c.nMass-=.007/18;}
 Object.assign(dry,{moisture:.13,rootOxygen:.5});shade.sun=.06;road.compaction=.95;
 for(let i=0;i<1200;i++)for(const c of cells)advanceTurf(c,.2,1,hydro,carbon);
 console.log({good:good.grassShoot,dry:dry.grassShoot,shade:shade.grassShoot,road:road.grassShoot});assert(good.grassShoot>dry.grassShoot*3&&good.grassShoot>shade.grassShoot*1.8&&good.grassShoot>road.grassShoot*3);
 assert.equal(turfCarbon(empty),0);assert.equal(turfAppearance(empty).density,0);
 for(const c of cells)assert(turfCarbon(c)<=turfCapacity(c)+1e-10);
 for(const [i,v] of totals().entries())close(v,initial[i]);
});
