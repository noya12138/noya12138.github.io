// Conservative two-box aquatic biogeochemistry (m3 water, kg elemental C/N,
// mol alkalinity). Accelerated illustrative kinetics, not calibrated limnology.
const F=.45,C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const CN=Object.freeze({algae:6,plants:11,grazers:5,fish:5,eggs:5});
export const aquaticBiomassC=a=>Object.keys(CN).reduce((s,k)=>s+(a[k]||0)*CN[k],0);
const keys=["dic","doc","poc","ch4","don","pon","alk","ca","mic","micN","dip","pop"],dissolved=["dic","doc","ch4","don","alk","ca","dip"];const P_RATIO=.13;const MIC_CN=6;
const empty=()=>({dic:0,doc:0,poc:0,ch4:0,don:0,pon:0,alk:0,ca:0,mic:0,micN:0,dip:0,pop:0});
const cMass=b=>b.dic+b.doc+b.poc+b.ch4+b.mic,nMass=b=>b.don+b.pon+b.micN;
const sumBoxes=(boxes,fn)=>boxes.reduce((s,b)=>s+fn(b),0);
function move(src,dst,f,which=keys){f=C(f);for(const k of which){const x=src[k]*f;src[k]-=x;dst[k]+=x;}}
function add(dst,load){for(const k of keys)dst[k]+=load?.[k]||0;}
function speciate(dic,alk,volume,temp){
 if(volume<1e-10)return {pH:7,co2:0,hco3:0,co3:0};
 // Freshwater carbonic acid equilibrium; temperature-adjusted approximate
 // pKa and water dissociation. Concentrations here are mol/L.
 const D=dic/0.012/volume/1000,A=alk/volume/1000,t=C(temp,0,40),k1=10**(-6.35+.008*(t-25)),k2=10**(-10.33+.010*(t-25)),kw=10**(-14+.025*(t-25));
 const fractions=ph=>{const H=10**(-ph),d=H*H+k1*H+k1*k2;return [H*H/d,k1*H/d,k1*k2/d,H];};
 let lo=3,hi=12;for(let j=0;j<30;j++){const m=(lo+hi)*.5,[a,b,c,h]=fractions(m),charge=D*(b+2*c)+kw/h-h;if(charge>A)hi=m;else lo=m;}
 const pH=(lo+hi)*.5,[a,b,c]=fractions(pH);return {pH,co2:dic*a,hco3:dic*b,co3:dic*c};
}
export {speciate as carbonateEquilibrium};
export function createPondBiogeochemistry(){
 let top=empty(),deep=empty(),bed=empty(),buried=empty(),ice=empty(),residue=empty(),initialized=false,initial=0,lastMethane=0,lastCO2=0,cached=null,pActive=false,pLiving=0,pRelease=0,pBurial=0,pUptake=0;
 const counterNames=["input","output","fixed","respired","gasIn","gasOut","methaneOut","methaneOxidized","burial","resuspended","runoff","baseflow","seepage","overflow","litter","sedimentExport","calcitePrecipitation","calciteDissolution","microbialGrowth","microbialGrazing"];
 let budget=Object.fromEntries(counterNames.map(k=>[k,0]));
 const boxes=()=>[top,deep,bed,buried,ice,residue],total=a=>sumBoxes(boxes(),cMass)+aquaticBiomassC(a),organicN=()=>sumBoxes(boxes(),nMass);
 function reset(){cached=null;pActive=false;pLiving=pRelease=pBurial=pUptake=0;top=empty();deep=empty();bed=empty();buried=empty();ice=empty();residue=empty();initialized=false;initial=0;lastMethane=lastCO2=0;budget=Object.fromEntries(counterNames.map(k=>[k,0]));}
 function seed(a,volume,carbon,cells,takeN){
  if(initialized)return;cached=null;
  // Move initial stocks from existing atmospheric/soil carbon and mineral N;
  // do not introduce material when upgrading an old save.
  const funding=q=>{let left=q;const fromAir=carbon.takeAir(left);left-=fromAir;for(const c of cells){const d=Math.min(c.soilCarbon,left);c.soilCarbon-=d;left-=d;if(left<1e-14)break;}if(left>1e-10)throw Error("Insufficient carbon for aquatic initialization");return q-left;};
  funding(aquaticBiomassC(a));const dic=funding(volume*.024),doc=funding(volume*.003),poc=funding(volume*.001),sed=funding(.009);
  top.dic=dic*F;deep.dic=dic*(1-F);top.doc=doc*F;deep.doc=doc*(1-F);top.poc=poc*F;deep.poc=poc*(1-F);bed.poc=sed;top.alk=volume*1.75*F;deep.alk=volume*1.75*(1-F);top.ca=volume*1.0*F;deep.ca=volume*1.0*(1-F);
  const n=takeN(Math.min(.00035,(doc+poc+sed)/14));top.don=n*.15;deep.don=n*.15;top.pon=n*.10;deep.pon=n*.10;bed.pon=n*.50;
  initialized=true;initial=total(a);
 }
 function enablePhosphorus(a,v){if(pActive)return;pActive=true;pLiving=Object.keys(CN).reduce((s,k)=>s+(a[k]||0)*P_RATIO,0);top.dip=v*.00022*F;deep.dip=v*.00022*(1-F);bed.dip=.004;bed.pop=.0012;top.pop=.00018;deep.pop=.0002;cached=null;}
 function phosphorus(){return {total:boxes().reduce((s,b)=>s+b.dip+b.pop,0)+pLiving,top:top.dip,deep:deep.dip,organic:top.pop+deep.pop,bed:bed.dip+bed.pop,buried:buried.dip+buried.pop,ice:ice.dip+ice.pop,residue:residue.dip+residue.pop,biomass:pLiving,uptake:pUptake,release:pRelease,burial:pBurial};}
 function addPhosphate(q){if(q>0){top.dip+=q;cached=null;}}
 function pCap(layer,n){return pActive?Math.min(n,layer.dip/P_RATIO):n;}
 function pTake(layer,n){if(pActive){const q=Math.min(layer.dip,n*P_RATIO);layer.dip-=q;pLiving+=q;pUptake+=q;}}
 function pReturn(layer,n,f){if(pActive){const q=Math.min(pLiving,Math.max(0,n)*P_RATIO);pLiving-=q;layer.dip+=q*f;layer.pop+=q*(1-f);}}
 function rebalance(u,l){
  const v=u+l;if(v<1e-12){move(top,residue,1);move(deep,residue,1);return;}
  if(u<1e-12){move(top,deep,1);}if(l<1e-12){move(deep,top,1);}
  const target=v*F;if(u>target&&u>0)move(top,deep,(u-target)/u);else if(u<target&&l>0)move(deep,top,(target-u)/l);
 }
 function receive(load,kind){if(!load)return;budget.input+=cMass({...empty(),...load});if(kind&&kind in budget)budget[kind]+=cMass({...empty(),...load});}
 function send(load,kind){budget.output+=cMass({...empty(),...load});if(kind&&kind in budget)budget[kind]+=cMass({...empty(),...load});}
 function waterIn(q,v,load={},layer="top",kind=null){
  if(!initialized||q<=0)return;cached=null;add(layer==="deep"?deep:top,load);receive(load,kind);rebalance(v*F+(layer==="top"?q:0),v*(1-F)+(layer==="deep"?q:0));
 }
 function waterOut(q,v,mode="solvent",layer="top"){
  const out=empty();if(!initialized||q<=0)return out;cached=null;q=Math.min(q,v);let u=v*F,l=v*(1-F);
  const a=layer==="top"?Math.min(u,q):Math.max(0,q-l),b=q-a;
  const f1=a/Math.max(u,1e-12),f2=b/Math.max(l,1e-12);
  if(mode==="freeze"){move(top,ice,f1*.035,dissolved);move(deep,ice,f2*.035,dissolved);}
  else if(mode!=="solvent"){const which=mode==="seepage"||mode==="drink"?dissolved:keys;move(top,out,f1,which);move(deep,out,f2,which);send(out,mode);}
  rebalance(Math.max(0,u-a),Math.max(0,l-b));return out;
 }
 function thaw(q,oldIce){cached=null;const out=empty();move(ice,out,q/Math.max(oldIce,1e-12));return out;}
 function iceExport(q,oldIce){const out=thaw(q,oldIce);send(out,"overflow");return out;}
 function meltIn(q,v,load){if(!initialized||q<=0)return;cached=null;add(top,load);rebalance(v*F+q,v*(1-F));}
 function sedimentExport(f){cached=null;const out=empty();move(bed,out,f,["poc","pon","dic","ca","mic","micN","dip","pop"]);send(out,"sedimentExport");return out;}
 function depositOrganic(q,n=0){if(!initialized)return;cached=null;const l={...empty(),doc:q*.24,poc:q*.76,don:n*.24,pon:n*.76};add(top,l);receive(l,"litter");}
 function step(a,dt,{volume,airTemp,light,wind,iceCover,silt,column,takeN,releaseN,carbon}){
  if(!initialized)return;cached=null;lastMethane=lastCO2=0;
  const st=column.stats(),u=volume*F,l=volume*(1-F),dry=C(volume/.04),warm=C(1-Math.abs(st.surfaceTemp-19)/24,.05,1),photo=C(light*(1-a.turbidity*.75)*(1-iceCover*.9))*dry;
  a.waterTemp=st.surfaceTemp;a.oxygen=.65*st.surfaceOxygen+.35*st.deepOxygen;
  if(volume>1e-10)move(residue,deep,1-Math.exp(-dt*.24));
  const exchange=column.exchangeVolume?column.exchangeVolume(dt,wind,iceCover):Math.min(u,l)*(1-Math.exp(-dt*(.02+.16*wind*(1-iceCover))));
  const x=empty(),y=empty();move(top,x,exchange/Math.max(u,1e-12));move(deep,y,exchange/Math.max(l,1e-12));add(deep,x);add(top,y);
  const o=[Math.max(0,st.surfaceOxygen*u),Math.max(0,st.deepOxygen*l)],prod=[0,0],used=[0,0];
  const consume=(idx,want,stoich=2666.6666666667)=>{const q=Math.min(Math.max(0,want),o[idx]/stoich);const g=q*stoich;o[idx]-=g;used[idx]+=g;return q;};
  const produce=(idx,mass)=>{const g=mass*2666.6666666667;o[idx]+=g;prod[idx]+=g;};
  const resource=()=>C((a.oxygen+1)/6),nFit=C((a.algae+a.plants)/(.010+volume*.016),0,1);
  function grow(k,layer,idx,want){
   const n=takeN(pCap(layer,Math.min(want,layer.dic/CN[k]))),q=n*CN[k];pTake(layer,n);layer.dic-=q;a[k]+=n;budget.fixed+=q;produce(idx,q);
  }
  const chemical=speciate(top.dic,top.alk,u,st.surfaceTemp),deepChem=speciate(deep.dic,deep.alk,l,st.deepTemp),fit=(q,v)=>C((9.0-q.pH)/.9)*C((q.pH-5.5)/1.1)*C((q.co2+q.hco3*.035)/Math.max(v*.00022,1e-12));
  grow("algae",top,0,dt*.00014*.62*photo*warm*(1-nFit)*fit(chemical,u));
  grow("plants",deep,1,dt*.00014*.38*photo*warm*(1-nFit)*fit(deepChem,l)*(1-a.turbidity*.45));
  function detritus(layer,c,n,f=.28){layer.doc+=c*f;layer.poc+=c*(1-f);layer.don+=n*f;layer.pon+=n*(1-f);}
  function feed(prey,pred,want,assim,layer,idx){
   const loss=Math.min(a[prey],want),carbonLost=loss*CN[prey],gain=Math.min(loss*assim,carbonLost/CN[pred]);a[prey]-=loss;a[pred]+=gain;
   const remainC=carbonLost-gain*CN[pred],remainN=loss-gain,resp=consume(idx,remainC*.38);layer.dic+=resp;budget.respired+=resp;detritus(layer,remainC-resp,remainN,.36);pReturn(layer,remainN,0);
  }
  feed("algae","grazers",dt*a.grazers*.36*resource()*warm*dry,.56,top,0);
  feed("grazers","fish",dt*a.fish*.29*resource()*warm*dry,.60,deep,1);
  // Microbial loop: grazers also consume suspended heterotrophic biomass.
  {const c=Math.min(top.mic,dt*a.grazers*CN.grazers*.045*resource()*dry),n=top.mic>0?top.micN*c/top.mic:0,gain=Math.min(n*.48,c/CN.grazers);top.mic-=c;top.micN-=n;a.grazers+=gain;const remainder=c-gain*CN.grazers,resp=consume(0,remainder*.32);top.dic+=resp;detritus(top,remainder-resp,n-gain,.40);budget.microbialGrazing+=c;budget.respired+=resp;}
  const mortality=C((1-dry)*.20+Math.max(0,3-a.oxygen)*.023+Math.max(0,Math.abs(a.waterTemp-18)-17)*.002);
  for(const k of ["algae","plants","grazers","fish","eggs"]){
   const layer=k==="algae"||k==="grazers"?top:deep,idx=layer===top?0:1;
   const demand=a[k]*CN[k]*dt*(.0014+.0018*(1-photo))*warm,resp=consume(idx,Math.min(a[k]*CN[k],demand));a[k]-=resp/CN[k];releaseN(resp/CN[k]);pReturn(layer,resp/CN[k],1);layer.dic+=resp;budget.respired+=resp;
   const loss=Math.min(a[k],dt*a[k]*(k==="eggs"?.002+(1-dry)*.07:.006+mortality*(k==="fish"?1.7:1)));a[k]-=loss;detritus(layer,loss*CN[k],loss,k==="fish"?.20:.35);pReturn(layer,loss,0);if(k==="fish")a.deaths+=loss;
  }
  const laying=Math.min(a.fish,dt*.008*a.fish*warm*resource()*dry),hatch=Math.min(a.eggs,dt*.025*a.eggs*warm*resource()*dry);a.fish+=hatch-laying;a.eggs+=laying-hatch;a.births+=hatch;
  // Hydrolysis and donor-limited oxidation/mineralization. Anaerobic pathways
  // send part of organic carbon to methane, the remainder to inorganic carbon.
  function hydrolyze(b,rate){const f=1-Math.exp(-dt*rate),q=b.poc*f,n=b.pon*f;b.poc-=q;b.pon-=n;b.doc+=q;b.don+=n;}
  function mineralize(b,target,idx,rate,anaerobic){
   const before=b.doc,wanted=before*(1-Math.exp(-dt*rate*warm))*dry,oxic=consume(idx,wanted),anoxic=Math.min(Math.max(0,before-oxic),(wanted-oxic)*anaerobic),q=oxic+anoxic;
   if(q<=0)return;const n=before>0?b.don*q/before:0;b.doc-=q;b.don-=n;
   const need=(oxic*.24+anoxic*.08)/MIC_CN,fromDon=Math.min(n,need),extra=takeN(pCap(b,need-fromDon)),microN=fromDon+extra,microC=microN*MIC_CN;pTake(b,extra);
   b.mic+=microC;b.micN+=microN;releaseN(n-fromDon);budget.microbialGrowth+=microC;
   const aerobicC=Math.min(oxic,microC),anaerobicC=microC-aerobicC,oxidized=oxic-aerobicC,reduced=anoxic-anaerobicC,oxygenRefund=aerobicC*2666.6666666667;o[idx]+=oxygenRefund;used[idx]-=oxygenRefund;
   target.dic+=oxidized+.52*reduced;target.ch4+=.48*reduced;budget.respired+=oxidized+reduced;
  }
  for(const [b,target,idx] of [[top,top,0],[deep,deep,1],[bed,deep,1]]){const before=b.mic,resp=consume(idx,Math.min(before,dt*.002*before*warm)),death=Math.min(before-resp,dt*.008*(before-resp)),n=before>0?b.micN*(resp+death)/before:0;const respN=resp+death>0?n*resp/(resp+death):0;b.mic-=resp+death;b.micN-=n;target.dic+=resp;releaseN(respN);pReturn(target,respN,1);detritus(b,death,n-respN,.55);pReturn(b,n-respN,0);budget.respired+=resp;}
  hydrolyze(top,.055);hydrolyze(deep,.045);hydrolyze(bed,.019);
  mineralize(top,top,0,.14,.10);mineralize(deep,deep,1,.10,.45);mineralize(bed,deep,1,.065,.80);
  const settling=1-Math.exp(-dt*.14*(1-.70*wind));move(top,deep,settling,["poc","pon","pop"]);move(deep,bed,settling,["poc","pon","pop"]);move(deep,bed,settling*.07,["mic","micN"]);
  const lift=dt*.045*wind*wind*(1-iceCover)*dry,pre=bed.poc;move(bed,deep,lift,["poc","pon","mic","micN","pop"]);budget.resuspended+=pre-bed.poc;
  // Carbonate precipitation/dissolution: CaCO3 carries one C and one Ca,
  // precipitation consumes two alkalinity equivalents; dissolution reverses it.
  for(const [b,v,t] of [[top,u,st.surfaceTemp],[deep,l,st.deepTemp]])if(v>1e-10){const q=speciate(b.dic,b.alk,v,t),omega=(q.co3/.012/v/1000)*(b.ca/v/1000)/3.3e-9;if(omega>1.1){const precip=Math.min(b.dic,b.alk*.006,b.ca*.012,dt*.00016*v*C((omega-1.1)/3));b.dic-=precip;b.alk-=precip/.006;b.ca-=precip/.012;bed.dic+=precip;bed.ca+=precip/.012;budget.calcitePrecipitation+=precip;}else if(omega<.85){const dissolve=Math.min(bed.dic,bed.ca*.012,dt*.00009*v*C(1-omega));bed.dic-=dissolve;bed.ca-=dissolve/.012;b.dic+=dissolve;b.alk+=dissolve/.006;b.ca+=dissolve/.012;budget.calciteDissolution+=dissolve;}}
  // Phosphate binds to oxic sediment, releases during hypoxia, and organic P mineralizes with temperature.
  if(pActive){for(const b of [top,deep,bed]){const q=Math.min(b.pop,b.pop*(1-Math.exp(-dt*.035*warm)));b.pop-=q;b.dip+=q;}const ox=C(st.deepOxygen/5),bind=Math.min(deep.dip,dt*.10*deep.dip*ox),release=Math.min(bed.dip,dt*.012*bed.dip*(1-ox)**2);deep.dip+=release-bind;bed.dip+=bind-release;pRelease+=release;const burial=dt*.0007*(bed.dip+bed.pop),f=C(dt*.0007);move(bed,buried,f,["dip","pop"]);pBurial+=burial;}
  const oldBed=bed.poc+bed.dic;move(bed,buried,dt*.0012,["poc","pon","dic","ca"]);budget.burial+=oldBed-bed.poc-bed.dic;
  for(const [b,idx] of [[top,0],[deep,1]]){
   const q=consume(idx,b.ch4*(1-Math.exp(-dt*.13*warm)),5333.333333333);b.ch4-=q;b.dic+=q;budget.methaneOxidized+=q;
  }
  if(volume>1e-10){
   const spec=speciate(top.dic,top.alk,u,st.surfaceTemp),equilibrium=.00017*C(carbon.co2Factor(),.15,1.5)*Math.exp(-.021*(st.surfaceTemp-20))*u,k=(.025+.14*wind)*(1-iceCover*.95);
   const gas=(equilibrium-spec.co2)*(1-Math.exp(-dt*k));
   if(gas>0){const q=carbon.takeAir(gas);top.dic+=q;budget.input+=q;budget.gasIn+=q;lastCO2=q/Math.max(dt,1e-12);}
   else{const q=Math.min(top.dic,-gas);top.dic-=q;carbon.giveAir(q);budget.output+=q;budget.gasOut+=q;lastCO2=-q/Math.max(dt,1e-12);}
   const q1=Math.min(top.ch4,top.ch4*(1-Math.exp(-dt*(.08+.18*wind)*(1-iceCover*.97)))),q2=Math.min(deep.ch4,Math.max(0,deep.ch4-l*.00018)*dt*.13*(1-iceCover*.96));top.ch4-=q1;deep.ch4-=q2;carbon.emitMethane(q1+q2);budget.output+=q1+q2;budget.methaneOut+=q1+q2;lastMethane=(q1+q2)/Math.max(dt,1e-12);
   a.pH=speciate(top.dic,top.alk,u,st.surfaceTemp).pH;
  }
  const saturation=C(13.9-.24*Math.max(0,a.waterTemp),5,14),aeration=(.026+wind*.09)*(1-iceCover*.86);
  a.oxygen=column.oxygenCarbonStep(dt,{wind,ice:iceCover,aeration,saturation,prod,used});
  a.turbidity=C(a.turbidity+(C(.06+35*silt/Math.max(.08,volume)+a.algae*65+(top.poc+deep.poc)/Math.max(.08,volume)*12)-a.turbidity)*Math.min(1,dt*.23));
 }
 function harvest(a,request){let c=0,n=0,p=0;for(const [k,share] of [["plants",.30],["grazers",.65]]){const q=Math.min(a[k]*share,Math.max(0,request-c)/CN[k]);if(!(q>0))continue;a[k]-=q;n+=q;c+=q*CN[k];}if(pActive){p=Math.min(pLiving,n*P_RATIO);pLiving-=p;}budget.output+=c;cached=null;return {c,n,p};}
 function stats(a,volume,temp=13){if(cached&&cached.volume===volume&&cached.temp===temp)return cached.value;const U=speciate(top.dic,top.alk,volume*F,temp),D=speciate(deep.dic,deep.alk,volume*(1-F),temp),t=total(a);const value=Object.freeze({total:t,initial,error:t-initial-budget.input+budget.output,...budget,methaneFlux:lastMethane,co2Flux:lastCO2,biomass:aquaticBiomassC(a),dic:top.dic+deep.dic,doc:top.doc+deep.doc,poc:top.poc+deep.poc,methane:top.ch4+deep.ch4,sediment:cMass(bed),buried:cMass(buried),microbes:top.mic+deep.mic+bed.mic,mineralCarbon:bed.dic+buried.dic,alkalinity:top.alk+deep.alk,ice:cMass(ice),residue:cMass(residue),organicN:organicN(),surfaceDIC:top.dic/Math.max(1e-12,volume*F)*1000,deepDIC:deep.dic/Math.max(1e-12,volume*(1-F))*1000,surfacePH:U.pH,deepPH:D.pH,co2:U.co2+D.co2,bicarbonate:U.hco3+D.hco3,carbonate:U.co3+D.co3});cached={volume,temp,value};return value;}
 function save(){return {top:{...top},deep:{...deep},bed:{...bed},buried:{...buried},ice:{...ice},residue:{...residue},initialized,initial,lastMethane,lastCO2,budget:{...budget},pActive,pLiving,pRelease,pBurial,pUptake};}
 function restore(s){reset();if(!s)return;const legacy=!s.pActive;s=structuredClone(s);if(legacy)for(const k of ["top","deep","bed","buried","ice","residue"]){if(s[k]){s[k].dip??=0;s[k].pop??=0;}}if(s.initialized!==true||!Number.isFinite(s.initial)||s.initial<0||counterNames.some(k=>!Number.isFinite(s.budget?.[k])||s.budget[k]<0)||["top","deep","bed","buried","ice","residue"].some(k=>keys.some(j=>!Number.isFinite(s[k]?.[j])||s[k][j]<-1e-12)))throw Error("Invalid aquatic carbon state");if(!Number.isFinite(s.lastMethane??0)||(s.lastMethane??0)<0||!Number.isFinite(s.lastCO2??0))throw Error("Invalid pond gas flux");({top,deep,bed,buried,ice,residue,initial,budget,initialized}=structuredClone(s));lastMethane=s.lastMethane??0;lastCO2=s.lastCO2??0;if(s.pActive){if([s.pLiving,s.pRelease,s.pBurial,s.pUptake].some(x=>!Number.isFinite(x)||x<0))throw Error("Invalid aquatic phosphorus");({pActive,pLiving,pRelease,pBurial,pUptake}=s);}}
 return {harvest,seed,reset,enablePhosphorus,phosphorus,addPhosphate,phosphorusEnabled:()=>pActive,waterIn,waterOut,thaw,iceExport,meltIn,depositOrganic,sedimentExport,step,total,organicN,stats,save,restore,initialized:()=>initialized};
}
export const LAND_C=["soilDOC","soilDIC","surfaceDOC","surfaceDIC","surfacePOC","groundDOC","groundDIC","groundDON","groundCH4","groundAlk","soilDON","soilCH4","soilAlk","surfaceDON","surfacePON","surfaceCH4","surfaceAlk","soilCa","surfaceCa","groundCa","vadoseDOC","vadoseDIC","vadoseCH4","vadoseDON","vadoseAlk","vadoseCa"];
export const landCarbon=c=>(c.soilDOC||0)+(c.soilDIC||0)+(c.surfaceDOC||0)+(c.surfaceDIC||0)+(c.surfacePOC||0)+(c.groundDOC||0)+(c.groundDIC||0)+(c.groundCH4||0)+(c.soilCH4||0)+(c.surfaceCH4||0)+(c.vadoseDOC||0)+(c.vadoseDIC||0)+(c.vadoseCH4||0);
export const landOrganicN=c=>(c.groundDON||0)+(c.soilDON||0)+(c.surfaceDON||0)+(c.surfacePON||0)+(c.vadoseDON||0);
export function initLandCarbon(c){
 for(const k of LAND_C)c[k]=0;
 if(!c.pondCell){const q=Math.min(c.soilCarbon||0,.0014);c.soilCarbon-=q;c.soilDOC=q*.58;c.soilDIC=q*.42;c.soilAlk=.06;c.soilCa=.035;c.groundAlk=0;}
}
const map={dic:"DIC",doc:"DOC",ch4:"CH4",don:"DON",alk:"Alk",ca:"Ca",poc:"POC",pon:"PON",dip:"P",pop:"POP"};
const soilDissolved=dissolved.map(k=>[k,"soil"+map[k]]);
// Same donor-limited transfer as landWater + addLandWater, without a temporary load object.
export function transferSoilWater(src,dst,q,volume){
 const f=C(q/Math.max(volume,1e-12));
 for(const [k,name] of soilDissolved){if(!Number.isFinite(src[name]))continue;let load=src[name]*f;if(k==="dip")load=Math.min(load,q*.0005);src[name]-=load;if(load){if(Number.isFinite(dst[name]))dst[name]+=load;else if(k==="dip"&&Number.isFinite(dst.soilP))dst.soilP+=load;}}
}
export function landWater(c,from,q,volume,particulate=false){
 const load=empty(),f=C(q/Math.max(volume,1e-12));
 for(const k of particulate?keys:dissolved){const name=from+map[k];if(!Number.isFinite(c[name]))continue;load[k]=c[name]*f;
  // Soil labile P includes sorbed/exchangeable material; only the dissolved
  // fraction travels with water. Ground and surface pools are already mobile.
  if(from==="soil"&&k==="dip")load[k]=Math.min(load[k],q*.0005);c[name]-=load[k];}return load;
}
export function addLandWater(c,to,load){for(const k of keys){const name=to+map[k],q=load[k]||0;if(!q)continue;if(Number.isFinite(c[name]))c[name]+=q;else if(k==="poc")c.soilCarbon+=q;else if(k==="pon")c.nMass+=q;else if(k==="pop"&&Number.isFinite(c.pOrganic))c.pOrganic+=q;else if(k==="dip"&&Number.isFinite(c.soilP))c.soilP+=q;}}
export const carbonLoad=cMass,organicNitrogenLoad=nMass;
export function scaleLoad(load,f){return Object.fromEntries(keys.map(k=>[k,(load[k]||0)*f]));}
// Solubilisation is not oxidation. Aerobic DOC and methane oxidation require
// finite oxygen; denitrification is handled by the mineral-N chemistry.
// Saturated groundwater without a resolved O2 pool uses a slow anoxic endpoint.
export function soilCarbonTransform(c,dt,carbon,oxygen=()=>0){
 if(c.pondCell)return;const source=Math.min(c.soilCarbon,dt*c.soilCarbon*.00010*(.2+c.moisture)*C((c.soilTemp+5)/25));c.soilCarbon-=source;c.soilDOC+=source;
 const ox=C(c.rootOxygen),nitrate=Math.max(0,c.nMass-(c.ammoniumN||0)),mineralise=(prefix,q,methaneShare)=>{const ck=prefix+"DOC",nk=prefix+"DON",don=c[ck]>0?c[nk]*q/c[ck]:0;c[ck]-=q;c[prefix+"DIC"]+=q*(1-methaneShare);c[prefix+"CH4"]+=q*methaneShare;c[nk]-=don;if(prefix==="soil")c.nMass+=don;else c.groundN+=don;};
 const doc=oxygen(Math.min(c.soilDOC,dt*c.soilDOC*.009*ox),"doc");mineralise("soil",doc,0);
 // Methanogenesis is suppressed while nitrate or oxygen is available.
 const anoxic=(1-ox)**2*C((c.moisture-.75)/.25)*C(1-nitrate/.00008);
 const anaerobic=Math.min(c.soilDOC,dt*c.soilDOC*.0005*anoxic);mineralise("soil",anaerobic,.5);
 const groundwater=Math.min(c.groundDOC,dt*c.groundDOC*.00020);mineralise("ground",groundwater,.5);
 const flux=Math.min(c.soilDIC,dt*c.soilDIC*.014*(1-c.moisture*.8));c.soilDIC-=flux;carbon.giveAir(flux);
 const meth=oxygen(Math.min(c.soilCH4,dt*c.soilCH4*.022*ox),"methane",1000*64/12);c.soilCH4-=meth;c.soilDIC+=meth;
 const escape=Math.min(c.soilCH4,dt*c.soilCH4*.001*C(1-c.moisture));c.soilCH4-=escape;carbon.emitMethane(escape);
 if(c.surfaceV<1e-8){c.soilCarbon+=c.surfacePOC;c.nMass+=c.surfacePON;c.surfacePOC=c.surfacePON=0;}
}
