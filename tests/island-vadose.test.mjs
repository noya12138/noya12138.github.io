import test from 'node:test';import assert from 'node:assert/strict';
import {vadoseFluxes} from '../js/island-water-cycle.js';
import {WORLD,rootWaterVolume,aquiferWaterVolume,ACCOUNT_NAMES} from '../js/island-core.js';
import {landEnthalpy,equilibratePorePhase} from '../js/island-transport.js';
import {createIslandWorld} from '../js/island-world.js';
const near=(a,b,t=1e-9)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
const base={rootCapacity:2.43,groundCapacity:3.456,areaM2:9,seconds:576,rootWater:2,vadoseWater:0,groundWater:0};
test('dry vadose first stores incoming drainage; finite interface flow reverses and freezing blocks liquid',()=>{
 const q=vadoseFluxes(base);assert(q.root>0);near(q.table,0);const wet=vadoseFluxes({...base,rootWater:.9,vadoseWater:1.7,groundWater:1});assert(wet.root<0&&wet.table>0);near(vadoseFluxes({...base,rootIce:2}).root,0);
 for(const v of [0,.5,1.7])for(const g of [0,1]){const p={...base,vadoseWater:v,groundWater:g,seconds:86400*365};const q=vadoseFluxes(p),r=p.rootWater-q.root,m=v+q.root-q.table,a=g+q.table;assert(r>=0&&r<=p.rootCapacity&&m>=-1e-9&&a>=-1e-9&&m+a<=p.groundCapacity+1e-9);near(r+m+a,p.rootWater+v+g);}
});
test('vadose water contributes thermodynamic sensible and latent heat, with conservative freeze and thaw',()=>{
 const c={soilTemp:-12,soilV:.008,groundV:.007,vadoseV:.009,soilIceV:0,groundIceV:0,vadoseIceV:0,surfaceV:0,snowV:0,iceV:0,surfaceTemp:0};const before=landEnthalpy(c);equilibratePorePhase(c);near(landEnthalpy(c),before,1e-6);assert(c.vadoseIceV>0);const volume=c.soilV+c.groundV+c.vadoseV;c.soilTemp=30;const heat=landEnthalpy(c);equilibratePorePhase(c);near(landEnthalpy(c),heat,1e-6);near(c.soilV+c.groundV+c.vadoseV,volume);assert(c.vadoseIceV===0);
});
test('storm/dry cycle carries water and solutes into real vadose and wetland states; checkpoint replays',()=>{
 const w=createIslandWorld({seed:611});let r;try{w.configure({season:'summer',weather:'storm',intensity:'strong',time:'day'},{immediate:true});let peak=0;for(let i=0;i<900;i++){w.advance(1/30);if(i%30===0)peak=Math.max(peak,w.snapshot().ecology.wetland.inundatedAreaM2);}let v=w.snapshot(),g=v.ecology.groundwater;assert(g.vadose.volume>0&&g.vadose.rootIn>0&&g.vadose.nitrogen>0&&peak>0);assert(v.fieldCells.some(c=>c.hydroperiod>0));assert(v.core.audit.ok);assert.equal(ACCOUNT_NAMES.length,28);near(g.vadose.budget.error,0,1e-8);
 w.configure({weather:'clear',time:'day'},{immediate:true});for(let i=0;i<300;i++)w.advance(1/30);v=w.snapshot();assert(v.core.audit.ok);assert(v.fieldCells.every(c=>c.vadoseV>=0&&c.vadoseIceV>=0&&c.vadoseIceV<=c.vadoseV+1e-12&&c.vadoseV+c.groundV<=aquiferWaterVolume()+1e-9));const cp=w.saveState();r=createIslandWorld({seed:cp.seed,checkpoint:cp});assert.deepEqual(cp,r.saveState());for(let i=0;i<30;i++){w.advance(1/30);r.advance(1/30);}assert.deepEqual(w.saveState(),r.saveState());const bad=structuredClone(cp);delete bad.field[0].vadoseV;assert.throws(()=>createIslandWorld({seed:cp.seed,checkpoint:bad}),/vadose checkpoint/);console.log('vadose wetland',g.vadose,peak);
 }finally{w.dispose();r?.dispose();}
});
