/* Architectural finish for the compact letter buildings. The envelope and
 * structural Y transfer beams are unchanged. Detail geometry belongs to the
 * same transformed building group, not a second independent scene. */
export const buildingPalettes=Object.freeze([
 {wall:0xd4bd96,roof:0x536d72,joinery:0x49666b,trim:0xe5d7b9},
 {wall:0xb5c7ae,roof:0x526a60,joinery:0x45635a,trim:0xe1dcc3},
 {wall:0xd4a579,roof:0x966348,joinery:0x67584b,trim:0xe8d0ad},
 {wall:0xd5c7b3,roof:0x65717a,joinery:0x526772,trim:0xeee1cc}
].map(Object.freeze));
export function facadePlan(grid,index,{bw,bh,x0,z}){
 const occupied=(r,c)=>r>=0&&r<grid.length&&c>=0&&c<grid[r].length&&grid[r][c]==="1";
 const cells=[],roofs=[],windows=[],doors=[];
 for(let r=0;r<grid.length;r++){
  for(let c=0;c<grid[r].length;c++){
   if(!occupied(r,c))continue;
   const x=x0+(c+.5)*bw,y=(grid.length-r-.5)*bh+.09,door=r===grid.length-1&&(c+index)%4===0;
   const cell={r,c,x,y,z,door,left:!occupied(r,c-1),right:!occupied(r,c+1),top:!occupied(r-1,c),floor:!occupied(r+1,c)};
   cells.push(cell);
   if(door)doors.push(cell);
   else windows.push({...cell,side:"front"});
   windows.push({...cell,side:"back"});
   for(const side of ["left","right"])if(cell[side])windows.push({...cell,side});
  }
  for(let c=0;c<grid[r].length;){
   if(!occupied(r,c)||occupied(r-1,c)){c++;continue;}
   const start=c;while(c<grid[r].length&&occupied(r,c)&&!occupied(r-1,c))c++;
   roofs.push({r,start,end:c,x:x0+(start+c)*bw/2,width:(c-start)*bw,y:.09+(grid.length-r)*bh,z});
  }
 }
 return {cells,roofs,windows,doors,occupied};
}
const rnd=(n)=>{const x=Math.sin(n*78.233+3.72)*43758.5453;return x-Math.floor(x);};
// Keep cracks on masonry piers flanking openings, not on the glazing.
export function facadeCrack({x,y,z,bw,bh,seed}){
 const side=rnd(seed+111)<.5?-1:1,offset=bw*(.35+.04*rnd(seed+19)),zz=z+.524;
 return [[x+side*offset,y+bh*.41,zz],[x+side*(offset+bw*.035),y+bh*.12,zz],[x+side*(offset-bw*.03),y-bh*.05,zz],[x+side*(offset+bw*.045),y-bh*.40,zz]];
}
export function buildFacade(THREE,{group,box,materials,grid,index,bw,bh,x0,z}){
 const p=facadePlan(grid,index,{bw,bh,x0,z}),{wall,roof,frame,glass,door,plinth,trim,metal,brass,interior}=materials;
 const standard=(color,opts={})=>new THREE.MeshStandardMaterial({color,roughness:.8,...opts});
 const shadow=standard(0x3c423e),stone=standard(0xaaa692),gasket=standard(0x2c3432),curtain=standard(0xa8b1a0),wood=standard(0x725b43),step=standard(0x8d9084),copper=standard(0x7b8c85,{metalness:.32,roughness:.63});
 let elements=0;
 function b(mat,x,y,zz,w,h,d,parent=group,tint=null){const o=box(parent,mat,x,y,zz,w,h,d);if(tint!==null)o.userData.tint=tint;elements++;return o;}
 // Local facade frame: outward normal and horizontal tangent; notches and
 // trim stay on occupied faces, so the open letter counters stay empty.
 function face(cell,side){
  const f=side==="front",back=side==="back",along=f||back;
  return {x:cell.x+(side==="left"?-bw*.5:side==="right"?bw*.5:0),z:z+(f?.52:back?-.52:0),nx:side==="left"?-1:side==="right"?1:0,nz:f?1:back?-1:0,tx:along?(f?1:-1):0,tz:along?0:side==="right"?-1:1,along};
 }
 function piece(F,mat,u,y,v,w,h,d,tint=null){
  const o=b(mat,F.x+F.tx*u+F.nx*v,y,F.z+F.tz*u+F.nz*v,F.along?w:d,h,F.along?d:w,group,tint);return o;
 }
 // Face skins surround true shallow window pockets while the interior core
 // preserves the load-bearing solid and its coarse collision envelope.
 const ww=.276,hh=.258;
 function skin(cell,side,opening){
  const F=face(cell,side),y=cell.y,depth=.063,v=-depth/2;
  if(!opening){piece(F,wall,0,y,v,bw,bh,depth);return;}
  const w=(bw-ww)/2,h=(bh-hh)/2;
  piece(F,wall,-(ww+w)/2,y,v,w,bh,depth);piece(F,wall,(ww+w)/2,y,v,w,bh,depth);
  piece(F,wall,0,y-(hh+h)/2,v,ww,h,depth);piece(F,wall,0,y+(hh+h)/2,v,ww,h,depth);
 }
 function window(F,y,u=0,w=ww,h=hh,seed=0,recess=false){
  // Deep dark reveal furnished with split windowpanes, jamb, sill, drip
  // moulding and a tiny interior shade. Recessed glass stays behind casing.
  const inner=recess?-.040:.009,outer=recess?.009:.037;
  piece(F,shadow,u,y,inner,w,h,.018);
  piece(F,glass,u,y,inner+.012,w-.049,h-.049,.013);
  for(const sign of [-1,1]){
   piece(F,frame,u+sign*(w/2-.016),y,outer-.009,.026,h-.018,.030);
   piece(F,trim,u+sign*(w/2+.011),y,outer,.023,h+.057,.045);
   piece(F,frame,u,y+sign*(h/2-.014),outer-.009,w-.014,.027,.030);
  }
  // Window panes share optical state, frame is real geometry with cast shadow.
  piece(F,frame,u,y,outer-.006,.014,h-.028,.027);
  piece(F,frame,u,y+.034,outer-.005,w-.038,.013,.027);
  piece(F,trim,u,y+h/2+.024,outer+.006,w+.065,.038,.058);
  piece(F,stone,u,y-h/2-.023,outer+.020,w+.070,.035,.085);
  piece(F,trim,u,y-h/2-.007,outer+.024,w+.060,.018,.091);
  piece(F,gasket,u,y+h*.29,inner+.019,w-.065,.009,.012);
  if(rnd(seed)>.66){piece(F,curtain,u-w*.22,y-.018,inner+.022,.037,h*.56,.007);piece(F,curtain,u+w*.22,y-.018,inner+.022,.037,h*.56,.007);}
 }
 const doorLeaves=[];
 for(const cell of p.cells){
  const {r,c,x,y,door:isDoor}=cell;
  if(isDoor){
   // Door cavity and existing hinge stay at exactly the original location.
   b(wall,x,y,z-.065,bw,bh,.91);
   b(wall,x-bw*.375,y,z+.474,bw*.25,bh,.13);b(wall,x+bw*.375,y,z+.474,bw*.25,bh,.13);
   b(wall,x,.572,z+.474,bw*.50,.116,.13);b(interior,x,.29,z+.392,.225,.40,.014);
   const F=face(cell,"front");
   for(const s of [-1,1]){piece(F,trim,s*.145,.311,.018,.047,.432,.069);piece(F,frame,s*.114,.306,.040,.020,.393,.036);}
   piece(F,trim,0,.543,.030,.350,.063,.092);
   piece(F,stone,0,.501,.030,.270,.025,.060);
   piece(F,glass,0,.479,.031,.190,.049,.015);
   piece(F,frame,0,.479,.046,.013,.052,.014);
   const leaf=new THREE.Group();leaf.position.set(x-.105,.30,z+.581);group.add(leaf);
   b(door,.105,0,0,.21,.345,.021,leaf);
   for(const s of [-1,1]){b(frame,.105+s*.088,0,.017,.018,.32,.012,leaf);b(wood,.105+s*.045,-.062,.014,.068,.135,.008,leaf);b(glass,.105+s*.045,.067,.014,.062,.084,.009,leaf);}
   for(const yy of [-.154,-.003,.13])b(frame,.105,yy,.018,.19,.022,.011,leaf);
   b(brass,.181,-.008,.028,.025,.018,.026,leaf);b(brass,.182,-.035,.026,.012,.018,.012,leaf);
   for(const yy of [-.10,.10])b(metal,.008,yy,.017,.018,.035,.017,leaf);
   b(step,x,.091,z+.60,.34,.075,.18);b(stone,x,.047,z+.69,.38,.04,.15);
   // Small real wall-mounted lanterns, not dangling props or new obstacles.
   piece(F,metal,.188,.42,.031,.036,.045,.055);piece(F,glass,.188,.46,.061,.044,.059,.043);piece(F,metal,.188,.495,.06,.059,.017,.053);
   doorLeaves.push({c,leaf,angle:0,last:null});
   window(face(cell,"back"),y,0,.274,.25,index*100+r*11+c,false);
  }else{
   b(wall,x,y,z,bw,bh,.914);
   for(const side of ["front","back"]){skin(cell,side,true);window(face(cell,side),y,0,ww,hh,index*200+r*13+c+(side==="back"?70:0),true);}
  }
  for(const side of ["left","right"]){
   if(!cell[side])continue;
   const F=face(cell,side);
   for(const u of [-.246,.246])window(F,y,u,.215,.235,index*170+r*25+c*3+u*80,false);
   // Corner bond stonework and floor belt run only along exposed sides.
   for(const u of [-.473,.473])for(let k=0;k<3;k++)piece(F,stone,u,y-bh*.32+k*.18,.005,.068,.064,.021,(.88+.12*rnd(index*80+r*9+c*3+k)));
   if(!cell.top)piece(F,trim,0,y+bh*.48,.009,1.02,.024,.028);
  }
  // Continuous foundation course and modest floor belt (never bridges holes).
  for(const side of ["front","back"]){
   const F=face(cell,side);
   if(cell.floor&&!isDoor)piece(F,stone,0,y-bh*.475,.012,bw-.003,.040,.034);
   if(!cell.top)piece(F,trim,0,y+bh*.48,.012,bw-.002,.024,.033);
  }
 }
 // Low-slope roof with staggered courses follows each contiguous top run. Its
 // decorative thickness is bounded by the original .07 roof cap; tile
 // variation is deterministic, fixed to building space, not flickering.
 const eaves=[];
 for(const run of p.roofs){
  const {x,y,z,width,start,end}=run,w=width+.024;
  b(roof,x,y+.020,z,w,.040,1.095);
  const n=Math.max(3,Math.round(w/.105)),dx=w/n;
  for(let j=0;j<8;j++){
   const zz=z-.49+j*.14,y0=y+.050+(.017*(1-j/7)),rowOffset=j%2?dx/2:0;
   for(let k=-1;k<n;k++){
    const a=Math.max(-w/2,-w/2+k*dx+rowOffset),e=Math.min(w/2,-w/2+(k+1)*dx+rowOffset);if(e-a<.012)continue;
    b(roof,x+(a+e)/2,y0,zz,e-a-.003,.013,.138,group,.83+.20*rnd(index*910+start*31+j*49+k+run.r*11));
   }
  }
  // Fascia, actual gutter channel and brackets. Drain outlets run down
  // occupied edge cells only; eaves keep the existing runoff sampling.
  for(const s of [-1,1]){b(trim,x,y-.008,z+s*.546,w,.039,.035);b(metal,x,y+.013,z+s*.564,w,.024,.020);}
  b(metal,x,y+.003,z+.586,w,.016,.057);b(metal,x,y+.018,z+.611,w,.022,.014);
  for(let k=0;k<Math.ceil(w/.24);k++){const xx=x-w/2+.11+k*.24;if(xx>x+w/2-.03)break;b(copper,xx,y-.018,z+.585,.017,.027,.060);}
  for(const s of [-1,1])b(trim,x+s*(w/2-.006),y+.035,z,.027,.045,1.10);
  const col=end-1,px=x0+(col+.5)*bw+bw*.41;let bottom=run.r;
  while(p.occupied(bottom+1,col))bottom++;
  const outletY=.09+(grid.length-bottom-1)*bh+.085,pipeLength=y-outletY-.035;
  if(pipeLength>.06){
   b(metal,px,y-.026,z+.573,.024,.058,.044);
   b(metal,px,(y-.052+outletY)/2,z+.558,.032,pipeLength,.033);
   for(let yy=outletY+.12;yy<y-.08;yy+=.24)b(copper,px,yy,z+.558,.042,.014,.044);
   b(metal,px,outletY,z+.579,.035,.047,.073);
  }
  for(let c=start;c<end;c++)eaves.push({x:x0+(c+.5)*bw,y:y+.020,z:z+.615});
 }
 return {doorLeaves,eaves,stats:{cells:p.cells.length,windows:p.windows.reduce((n,w)=>n+(w.side==="left"||w.side==="right"?2:1),0),roofs:p.roofs.length,doors:p.doors.length,elements}};
}
