// Regional resident clothing: exposure index (not an additional water stock).
// The effective thermal conductance ratio is dimensionless; all temperature
// and rain inputs use actual SI solver temperature and mm/h precipitation.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function initialResidentApparel(){
 return {coat:false,shortSleeves:false,hat:false,scarf:false,umbrellaPacked:false,umbrella:false,lantern:false,wetness:0};
}
export function stepResidentApparel(previous,dt,{airTemp=15,rainMMH=0,snowMMH=0,windSpeed=0,exposed=false,solarAltitude=30}={}){
 if(!Number.isFinite(dt)||dt<0||![airTemp,rainMMH,snowMMH,windSpeed,solarAltitude].every(Number.isFinite))throw Error("Invalid clothing environment");
 const p={...initialResidentApparel(),...previous},rain=Math.max(0,rainMMH),snow=Math.max(0,snowMMH),wind=Math.max(0,windSpeed);
 // Equipment changes at home, with hysteresis. Carrying does not create a
 // new pantry or material inventory; it is a bounded clothing configuration.
 if(!exposed||!previous){
  p.coat=airTemp<(p.coat?15:13)||snow>.2||rain>2&&wind>5;
  p.shortSleeves=!p.coat&&airTemp>(p.shortSleeves?21:23)&&rain<.7;
  p.hat=airTemp<(p.hat?10:8)||airTemp>26||snow>.2;
  p.scarf=airTemp<(p.scarf?7:5);
  p.umbrellaPacked=rain>(p.umbrellaPacked?.25:.5)||snow>.7;
 }
 p.umbrella=!!(p.umbrellaPacked&&exposed&&rain>(p.umbrella?.2:.4)&&wind<(p.umbrella?10:8)&&snow<1.5);
 p.lantern=!!(exposed&&solarAltitude<(p.lantern?-2:-5));
 // Exposure index accumulates from water-equivalent precipitation and dries
 // exponentially. No water mass is added here; rainfall is already conserved.
 const load=exposed?(rain+snow*.35)/3600*(p.umbrella?.15:p.coat?.38:1):0,dry=(1/7200)*(1+Math.max(0,airTemp)/18)*(exposed?1+wind/5:2);
 const wet=clamp(p.wetness),rate=load+dry;
 p.wetness=clamp(rate?load/rate+(wet-load/rate)*Math.exp(-rate*dt):wet);
 return p;
}
export function apparelConductance(apparel,{windSpeed=0,exposed=false}={}){
 const p=apparel??initialResidentApparel(),wet=clamp(p.wetness??0),wind=exposed?Math.max(0,windSpeed):0;
 // Clothing insulation in m² K/W, reduced by dampness. Convective surface
 // resistance changes with exposure/wind. Ratio relative to ordinary clothes.
 const Rskin=.09/(1+.12*wind),Rclothes=(p.coat?.18:p.shortSleeves?.045:.09)+(p.scarf?.012:0)+(p.hat?.009:0);
 return clamp(.18/(Rskin+Rclothes*(1-.48*wet)),.45,2.5);
}
export function validResidentApparel(p){return !!p&&["coat","shortSleeves","hat","scarf","umbrellaPacked","umbrella","lantern"].every(k=>typeof p[k]==="boolean")&&Number.isFinite(p.wetness)&&p.wetness>=0&&p.wetness<=1;}
