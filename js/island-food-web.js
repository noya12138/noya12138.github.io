import {ACTIVE_LAYOUT} from "./island-layout.js?v=layout-27";
import {MOSAIC_CONTROL} from "./island-mosaic.js?v=layout-27";
import {WORLD} from "./island-core.js?v=layout-27";
import {PN} from "./island-chemistry.js?v=layout-27";
const C=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const FAUNA_FIELDS=["detritivoreC","detritivoreN","pDetritivore","arthropodC","arthropodN","pArthropod",...(ACTIVE_LAYOUT.mosaic?["shoreC","shoreN","pShore"]:[])];
export const faunaC=c=>(c.detritivoreC||0)+(c.arthropodC||0)+(c.shoreC||0);
export const faunaN=c=>(c.detritivoreN||0)+(c.arthropodN||0)+(c.shoreN||0);
export const validFauna=c=>FAUNA_FIELDS.every(k=>Number.isFinite(c[k])&&c[k]>=0);
export const initFoodWeb=()=>({colonizedC:0,colonizedN:0,colonizedP:0,faunaConsumedC:0,faunaConsumedN:0,faunaConsumedP:0,aquaticConsumedC:0,aquaticConsumedN:0,aquaticConsumedP:0,faunaRespiration:0,faunaMortality:0,faunaGrowth:0,waterContactDrinks:0,waterContactVolume:0});
export const validFoodWeb=s=>s&&Object.keys(initFoodWeb()).every(k=>Number.isFinite(s[k])&&s[k]>=0);
const guilds=[["detritivoreC","detritivoreN","pDetritivore",9],["arthropodC","arthropodN","pArthropod",7],...(ACTIVE_LAYOUT.mosaic?[["shoreC","shoreN","pShore",9]]:[])];
export function initFauna(c,fresh=false){for(const k of FAUNA_FIELDS)c[k]=0;if(!fresh||c.pondCell)return;for(const [ck,nk,pk,cn] of guilds){const m=Math.min(.00013*(.3+.7*C(c.grassHabitat||0))*(ck==="shoreC"?C((c.moisture-.55)/.30):1),c.humusC*.002,c.humusN*cn,c.pOrganic/PN*cn);const n=m/cn,p=n*PN;c.humusC-=m;c.humusN-=n;c.pOrganic-=p;if(ck==="shoreC"&&MOSAIC_CONTROL){c.detritivoreC+=m;c.detritivoreN+=n;c.pDetritivore+=p;}else{c[ck]=m;c[nk]=n;c[pk]=p;}}}
const habitat=c=>C((c.soilTemp+4)/18)*C((39-c.soilTemp)/11)*C((c.moisture-.08)/.33)*C((1.05-c.moisture)/.40)*C(c.rootOxygen);
const shoreHabitat=c=>C((c.soilTemp+3)/17)*C((38-c.soilTemp)/10)*C((c.moisture-.42)/.45)*C((.14-(c.surfaceDepth||0))/.11)*C((c.rootOxygen+.20)/.70);
const accessibility=(c,k)=>C(1-(c.snow||0))*(1-.8*C(c.compaction))*(k==="shoreC"?shoreHabitat(c)*.52:habitat(c)*(k==="detritivoreC"?.26:.65));
export function accessibleFauna(c){if(!c||c.pondCell)return 0;return guilds.reduce((n,[k])=>n+accessibility(c,k)*c[k],0);}
export function consumeFauna(c,request){const avail=accessibleFauna(c);if(!(avail>0&&request>0))return {c:0,n:0,p:0};const q=Math.min(request,avail);let n=0,p=0;for(const [ck,nk,pk] of guilds){const cap=accessibility(c,ck)*c[ck],take=q*cap/avail,f=C(take/Math.max(1e-15,c[ck])),dn=Math.min(c[nk],c[nk]*f),dp=Math.min(c[pk],c[pk]*f);c[ck]-=take;c[nk]-=dn;c[pk]-=dp;n+=dn;p+=dp;}return {c:q,n,p};}
export function colonizeFauna(c,m,stats){if(c.pondCell||!(m>0))return {c:0,n:0,p:0};let n=0,p=0;for(const [ck,nk,pk,cn] of guilds){const shore=ACTIVE_LAYOUT.mosaic&&!MOSAIC_CONTROL?C((c.moisture-.5)/.4)*.25:0,q=m*(ck==="shoreC"?shore:(1-shore)*.5),dn=q/cn,dp=dn*PN;c[ck]+=q;c[nk]+=dn;c[pk]+=dp;n+=dn;p+=dp;}stats.colonizedC+=m;stats.colonizedN+=n;stats.colonizedP+=p;return {c:m,n,p};}
export function advanceFauna(c,dt,{carbon,hydro,stats}){if(c.pondCell||!(faunaC(c)>0))return;const d=dt/WORLD.activeSecondsPerDay,h=habitat(c);
 function feed(g,dk,dn,dp,rate,associated=false){const [ck,nk,pk,cn]=guilds[g],stock=c[dk],fit=ck==="shoreC"?shoreHabitat(c):h;if(!(stock>0&&c[ck]>0&&fit>0))return;const m=Math.min(stock,d*rate*c[ck]*fit,Math.max(0,c.soilO2)/2666.6666666667),n=Math.min(c[dn],c[dn]*(m/(dk==="grassShoot"?Math.max(stock,stock+c.grassRoot):stock))),p=Math.min(c[dp],associated?n*PN:c[dp]*(m/stock)),gain=Math.min(m*.28,n*cn,p/PN*cn),gn=gain/cn,gp=gn*PN;c[dk]-=m;c[dn]-=n;c[dp]-=p;c[ck]+=gain;c[nk]+=gn;c[pk]+=gp;const resp=hydro.consumeFungalOxygen(c.p,(m-gain)*.55);carbon.respire(resp,"soilRespiration");c.humusC+=m-gain-resp;c.humusN+=n-gn;c.pOrganic+=p-gp;stats.faunaGrowth+=gain;stats.faunaRespiration+=resp;}
 feed(0,"agedLeafC","agedLeafN","pOrganic",.65,true);feed(0,"fungalC","fungalN","pFungal",.42);feed(1,"grassShoot","grassN","pBiota",.38,true);feed(1,"detritivoreC","detritivoreN","pDetritivore",.26);if(ACTIVE_LAYOUT.mosaic){feed(2,"agedLeafC","agedLeafN","pOrganic",.67,true);feed(2,"fungalC","fungalN","pFungal",.31);}
 for(const [ck,nk,pk] of guilds){const f=-Math.expm1(-d*(.005+.065*(1-(ck==="shoreC"?shoreHabitat(c):h)))),m=c[ck]*f,n=c[nk]*f,p=c[pk]*f;c[ck]-=m;c[nk]-=n;c[pk]-=p;c.humusC+=m;c.humusN+=n;c.pOrganic+=p;stats.faunaMortality+=m;}
}
export function foodWebSummary(cells,s){return {...s,detritivores:cells.reduce((n,c)=>n+c.detritivoreC,0),arthropods:cells.reduce((n,c)=>n+c.arthropodC,0),shore:cells.reduce((n,c)=>n+(c.shoreC||0),0),faunaN:cells.reduce((n,c)=>n+faunaN(c),0),faunaP:cells.reduce((n,c)=>n+c.pDetritivore+c.pArthropod+(c.pShore||0),0),accessible:cells.reduce((n,c)=>n+accessibleFauna(c),0)};}
export function rankPondContacts(nodes,{position,depth,reach,dist}){let best=null;for(const node of nodes){const p=node.p,z=depth(p);if(z<.003&&!reach(p))continue;const d=dist(position,p),score=d+Math.max(0,z-.10)*3;if(!best||score<best.score)best={p,distance:d,score};}return best;}
