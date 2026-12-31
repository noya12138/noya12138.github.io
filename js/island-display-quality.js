// Render real subpixel vegetation at the display's native density, with
// additional spatial coverage on narrow screens. Never thin vegetation or
// substitute a less detailed mesh to fit a pixel budget.
export function displayPixelRatio(width,height,dpr,samples,limits){
 const w=Math.max(1,width),h=Math.max(1,height),native=Math.max(1,Number.isFinite(dpr)?dpr:1);
 // Multisampling already resolves polygon edges; where it is unavailable,
 // increase spatial supersampling rather than reducing vegetation coverage.
 const desired=w<600?Math.max(2,native*(samples>0?1.25:1.75)):native;
 const [maxW,maxH]=limits;
 return Math.min(desired,maxW/w,maxH/h);
}
