// Camera-only controls: no change to geometry, world time or saves.
export const MIN_VIEW_ZOOM=.65,MAX_VIEW_ZOOM=2.5;
export function clampViewZoom(value){return Math.max(MIN_VIEW_ZOOM,Math.min(MAX_VIEW_ZOOM,Number.isFinite(value)?value:1));}
export function wheelViewZoom(current,deltaY,deltaMode=0,viewportHeight=1){
  // Normalize pixel, line and page wheel events, and bound extreme deltas.
  const zoom=clampViewZoom(current);
  if(!Number.isFinite(deltaY)||deltaY===0)return zoom;
  const pixels=deltaY*(deltaMode===1?16:deltaMode===2?Math.max(1,viewportHeight):1);
  return clampViewZoom(zoom*Math.exp(-Math.max(-500,Math.min(500,pixels))*.0018));
}
export function viewProjection(w,h,envelope,zoom=1){
  const oy=h*(w<600?.43:.51),margin=.20;
  const fit=Math.min(w/18.25,h/10.25,w/2/(envelope[0]+margin),oy/(envelope[1]+margin),(h-oy)/(envelope[2]+margin)),scale=fit*clampViewZoom(zoom);
  return {scale,left:-w/(2*scale),right:w/(2*scale),top:oy/scale,bottom:-(h-oy)/scale};
}
