import test from "node:test";
import assert from "node:assert/strict";
import {MIN_VIEW_ZOOM,MAX_VIEW_ZOOM,clampViewZoom,wheelViewZoom,viewProjection} from "../js/island-camera.js";
const near=(a,b)=>assert(Math.abs(a-b)<1e-10);
test("wheel direction, normalized units, inverse small deltas and bounded zoom",()=>{
  assert(wheelViewZoom(1,-120)>1);assert(wheelViewZoom(1,120)<1);
  near(wheelViewZoom(1,-3,1),wheelViewZoom(1,-48,0));near(wheelViewZoom(1,.1,2,800),wheelViewZoom(1,80));
  near(wheelViewZoom(wheelViewZoom(1,-90),90),1);
  let a=1,b=1;for(let i=0;i<100;i++){a=wheelViewZoom(a,-120);b=wheelViewZoom(b,120);}assert.equal(a,MAX_VIEW_ZOOM);assert.equal(b,MIN_VIEW_ZOOM);
  assert.equal(wheelViewZoom(1,0),1);assert.equal(wheelViewZoom(1,NaN),1);assert.equal(clampViewZoom(Infinity),1);
});
test("zoom preserves initial projection, aspect ratio and fit across resize",()=>{
  for(const [w,h] of [[1440,900],[480,780],[1024,600]]){
    const envelope=[9,5,4],home=viewProjection(w,h,envelope),zoom=viewProjection(w,h,envelope,2),out=viewProjection(w,h,envelope,MIN_VIEW_ZOOM);
    assert.equal(home.scale,Math.min(w/18.25,h/10.25,w/2/(9+.20),h*(w<600?.43:.51)/(5+.20),(h-h*(w<600?.43:.51))/(4+.20)));
    near(zoom.scale,home.scale*2);near(zoom.right,home.right/2);near(zoom.top,home.top/2);near(zoom.bottom,home.bottom/2);
    near((zoom.right-zoom.left)/(zoom.top-zoom.bottom),w/h);assert(out.right>home.right);assert(home.left<0&&home.top>0&&home.bottom<0);
    assert.deepEqual(viewProjection(w,h,envelope,1),home);
  }
});
