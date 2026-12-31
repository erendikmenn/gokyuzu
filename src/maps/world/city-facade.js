import { named as M } from './city-styles.js';

// A bay is a quarter tile on curtain walls, a half on paired masonry
// openings, and a full tile on asymmetric balconies. Never split a balcony.
function bays(cell) {
  if(cell.width!==6)return 1;
  return cell===M.grid_precast||cell===M.deco_stone||cell===M.office_stone||
    cell===M.office_granite?2:4;
}
function fit(cell,width) {
  const n=bays(cell);
  return Math.max(1,Math.round(width*n/cell.width))/n;
}
const scale=(v,k)=>Math.min(255,Math.round(v*k));
const tone=(rgb,k)=>[scale(rgb[0],k),scale(rgb[1],k),scale(rgb[2],k)];
const residential=new Set([M.highrise_res,M.glass_res,M.modern_midrise,M.apartment_stucco,M.apartment_brick]);
const curtain=new Set([M.glass_dark,M.glass_blue,M.glass_sky,M.glass_green]);
const stone=new Set([M.deco_stone,M.office_stone,M.office_granite,M.apartment_brick]);

function finishes(style,seed) {
  const wall=style.wall,home=residential.has(wall)||!!style.tower?.home,glass=curtain.has(wall);
  const dark=wall===M.glass_dark||wall===M.office_granite;
  const pier=wall===M.piers_light?M.ribbon_light:M.piers_light;
  let reveal=dark?M.glass_blue:M.glass_dark,upper,podium;
  if(home) {
    upper=wall===M.glass_res?M.highrise_res:wall.regional?wall:M.glass_res;
    podium=seed&16?M.office_concrete:M.grid_precast;
  } else if(glass) {
    upper=seed&16?pier:wall===M.glass_blue?M.glass_sky:M.glass_blue;
    podium=seed&2?M.grid_precast:M.ribbon_light;
  } else if(stone.has(wall)) {
    // Keep paired openings and vertical terminations on masonry. A
    // glazed reveal need not turn the cornice and base into glazing too.
    upper=wall===M.office_stone?M.deco_stone:pier;
    podium=seed&16?M.grid_precast:M.glass_dark;
  } else {
    upper=seed&8?M.glass_blue:pier;
    podium=seed&16?M.office_stone:M.glass_dark;
    if(seed&32)reveal=M.glass_blue;
  }
  // Smoked metal mullions on curtain walls, stone returns on masonry.
  const trim=style.tower?.trim||(glass||home?dark?[100,109,115]:[70,84,92]:tone(style.tint,.72));
  return {home,glass,upper,podium,reveal,trim};
}

function floorCount(b,datum,top,wall) {
  const levels=Number(b.tags?.['building:levels']);
  const first=datum===5&&!b.base?1:Number(b.tags?.['building:min_level'])||0;
  const count=levels-first,step=(top-datum)/count;
  // Some surveys include a parking deck or a spire in the height. Do not
  // stretch the occupied floors out to fit an implausible level count.
  if(Number.isInteger(count)&&step>=2.65&&step<=5)return count;
  return Math.max(1,Math.round((top-datum)*wall.floors/wall.height));
}

// One vertical programme per envelope. Every edge sees the same absolute
// floor breaks. Keep a continuous V for lit floors and the street bounce.
// A setback clips the programme, it doesn't receive another lobby or cap.
export function facadePlan(b,front,style,flat,count,axis,spare,distant) {
  const group=front?.group||b,seed=group.key>>>24;
  const {wall,tint}=style,{home,glass,upper,podium,reveal,trim}=finishes(style,seed);
  const span=b.height-b.base,datum=group.base||5;
  const detailed=!distant&&spare>=4&&span>=48&&b.area>=100&&count<=(span>=160?64:48);
  const atTop=b.height===group.height;
  // Reserve complete rings, never stop a course part-way around a tower.
  function afford(cost=4*count) {
    if(spare<cost)return false;
    spare-=cost;
    return true;
  }
  const crown=atTop&&span>=(distant?90:42)&&b.area>=90&&afford();
  const plinth=detailed&&!b.base&&afford();
  const coping=group.height-group.base>=70&&seed%3!==1?1.1:0;
  const lip=coping&&detailed&&crown&&afford()?coping:0;
  const top=group.height-lip;
  const roof=group.height-coping;
  const primary=group.finish?.wall||wall;
  const floors=floorCount(group,datum,roof,primary),step=(roof-datum)/floors;
  const offset=group.base?Math.round(group.base/step):1;
  const level=y=>y===0?0:offset+Math.round((y-datum)/step);
  // A single narrow stripe at the top of a distant skyscraper flickers
  // on approach. Keep the same two or three storeys in both meshes.
  const cap=crown?(span>=90?2:1)+((seed>>3)&1):0;
  const high=cap?datum+(floors-cap)*step:top;
  const bands=[];
  let start=b.base;
  const shade=y=>tone(tint,.72+.32*(y-group.base)/(group.height-group.base));
  function band(end,cell,role,paint) {
    end=Math.min(b.height,end);
    if(end<=start)return;
    const lo=level(start),hi=Math.max(lo+1,level(end));
    bands.push({start,end,cell,role,lo,hi,low:paint||shade(start),high:paint||shade(end)});
    start=end;
  }
  if(plinth)band(datum+(1+(seed>>1)%3)*step,podium,'podium',tone(tint,.78));
  // Offices divide into lift zones. Keep residential stacks longer
  // and use an upper arcade instead of a vent belt on stone towers.
  // The primary use sets these floors across contrasting wings too.
  const housing=residential.has(primary)||!!(group.finish||style).tower?.home,arcade=!housing&&stone.has(primary);
  const skyLobby=arcade?floors>=28:seed%5===2&&floors>=38;
  const service=detailed&&spare>=8*count&&floors>=(housing?36:23)&&(skyLobby||!arcade&&seed%5!==2);
  const stops=!skyLobby&&floors>=(housing?70:51)?2:1;
  if(service)for(let i=1;i<=stops;i++) {
    const zone=arcade ? .67 : housing ? .59 : seed&8 ? .56 : .39;
    const floor=stops===1?Math.min(floors-9,Math.round(floors*(zone+.025*((seed>>4)%5)))):
      Math.round(floors*i/3)+((seed>>(i*2))%5-2);
    const y=datum+floor*step;
    if(y<start+5*step||y+5*step>Math.min(b.height,high)||!afford(8*count))continue;
    band(y,wall,'shaft');
    if(skyLobby)band(datum+(floor+2)*step,upper,'transfer',trim);
    else band(datum+(floor+1)*step,M.hvac,'service',trim);
  }
  band(high,wall,'shaft');
  const shaft=bands.at(-1);
  if(crown)band(top,upper,'crown',style.tower?.trim||tint);
  if(lip)band(b.height,M.blank_stucco,'coping',trim);

  // On broad elevations either return the corner piers or interrupt
  // the long run with one glazed central bay. All cuts stay in-plane.
  const split=glass||home?seed%3:seed%2;
  const width=split===0?1.15+(seed%4)*.22:split===1?4.5:3;
  const threshold=split===1?35:25,longest=axis.length;
  // Piers run past the service grilles. A central glass reveal stops
  // at each grille. Use the roof bearing's longest side to reject the
  // common case without walking every edge again.
  let divided=false;
  if(detailed&&span>=65&&spare>=8&&longest>=threshold) {
    let broad=0;
    for(let i=0,j=2*count-2;i<count*2;j=i,i+=2) {
      if(Math.hypot(flat[i]-flat[j],flat[i+1]-flat[j+1])>=threshold)broad++;
    }
    const sections=split===1?bands.filter(band=>band.role==='shaft').length:1;
    divided=broad>0&&afford(broad*sections*8);
  }
  const footing=detailed&&!b.base&&afford();
  const party=front?.party&&afford();
  const minimum=wall.width*Math.min(.55,.8/bays(wall));
  return {wall,trim,reveal,tint,datum,step,level,bands,shaft,split,width,threshold,flat,count,
    divided,footing,party,u:0,axis,returnWidth:Math.min(longest*.62,threshold),
    minimum,circuit:circuit(flat,count,longest)};
}

// On a fully rounded outline, close each atlas layer at an integer
// repeat. Individual facets can be wider or narrower than one window.
function circuit(flat,count,longest) {
  if(count<9||longest>14)return 0;
  let dx=flat[0]-flat[2*count-2],dz=flat[1]-flat[2*count-1];
  let length=Math.hypot(dx,dz),total=0;
  for(let i=0;i<2*count;i+=2) {
    const j=i+2===2*count?0:i+2;
    const x=flat[j]-flat[i],z=flat[j+1]-flat[i+1],d=Math.hypot(x,z);
    if(d<.6||dx*x+dz*z<=.7*length*d)return 0;
    dx=x;dz=z;length=d;total+=d;
  }
  return total;
}

// A short return at a sharp corner is solid. A sequence of shallow
// turns, e.g. a round curtain wall, carries one window grid around it.
function smooth({flat,count},i,x,z,X,Z,length) {
  if(count<8||length<.6)return false;
  const p=(i?i-1:count-1)*2,q=((i+2)%count)*2;
  const dx=(X-x)/length,dz=(Z-z)/length;
  const ax=x-flat[p],az=z-flat[p+1],bx=flat[q]-X,bz=flat[q+1]-Z;
  return dx*ax+dz*az>.7*Math.hypot(ax,az)&&dx*bx+dz*bz>.7*Math.hypot(bx,bz);
}

// An opaque setback may be only a few decimetres tall at 400+ metres.
// Drop whole repeats to keep its V interval distinct in the half-float
// buffer. Stay well above street bounce and leave occupied UVs alone.
export function opaquePanel(panel,x,z,X,Z,nx,nz,length,start,end,paint) {
  const v=start/6-Math.max(0,Math.floor(start/6)-12);
  panel(x,z,X,Z,nx,nz,start,end,0,length/8,v,v+Math.max(1/128,(end-start)/6),
    M.blank_stucco,paint,paint);
}

export function facadeWall(f,panel,i,x,z,X,Z,nx,nz,length,bottom,base,top,lobby,party) {
  const {wall,trim,datum,step}=f;
  const narrow=length<.55*wall.width;
  const arc=!!f.circuit||narrow&&smooth(f,i,x,z,X,Z,length);
  // Keep half-float resolution on complex outlines. REPEAT is periodic.
  const phase=arc?f.u:Math.ceil(f.u*bays(wall))/bays(wall);
  const uLength=arc?length/wall.width:fit(wall,length);
  f.u=f.circuit?phase+uLength:(phase+uLength)%48;
  let start=bottom;
  function solid(y,paint) {
    opaquePanel(panel,x,z,X,Z,nx,nz,length,start,y,paint);
    start=y;
  }
  if(party>=top||length<f.minimum&&!arc) {
    if(lobby)solid(lobby.height,trim);
    solid(top,trim);
    return;
  }
  if(party>base&&(f.party||lobby)) {
    const cut=datum+Math.ceil((party-datum)/step)*step;
    const end=top-cut<2.6?top:cut;
    if(lobby&&end===top)solid(lobby.height,trim);
    solid(end,trim);
  } else {
    if(f.footing)solid(0,trim);
    if(lobby) {
      panel(x,z,X,Z,nx,nz,start,lobby.height,Math.floor(phase),Math.floor(phase)+
        Math.max(1,Math.round(length/lobby.width)),start/lobby.height,1,lobby,f.tint,f.tint,true);
      start=lobby.height;
    }
  }
  const divided=f.divided&&length>=f.threshold;
  const centre=f.split===1,w=centre?(length-f.width)/2:f.width;
  const dx=(X-x)*w/length,dz=(Z-z)*w/length;
  let piers=false;
  for(const band of f.bands) {
    const {role,end,low,high}=band;
    // A party-wall cut and a service floor can coincide after packing.
    if(Math.fround(end)<=Math.fround(start))continue;
    const lo=start<=band.start?band.lo:f.level(start);
    let cell=band.cell;
    // Only the short return perpendicular to the long elevation gets
    // a contrast finish. Keep it independent of the near pier budget.
    if(role==='shaft'&&length>=9&&length<f.returnWidth&&
      Math.abs(nx*f.axis.ux+nz*f.axis.uz)>122)cell=f.reveal;
    let v0=lo/2,v1=Math.max(lo+1,band.hi)/2;
    if(role==='service'){v0=Math.floor(v0);v1=v0+1;}
    if(role==='coping'||end-start<2.6){solid(end,trim);continue;}
    v0-=(Math.max(start,base)-start)*(v1-v0)/(end-Math.max(start,base));
    const rate=f.circuit?wall.width*Math.max(1,Math.round(f.circuit/cell.width))/f.circuit:0;
    const u=rate?(phase*rate)%48:cell===wall?phase:arc?phase*wall.width/cell.width:Math.floor(phase);
    if(divided&&centre&&role==='shaft') {
      const du=fit(wall,w),a=Math.ceil(u+du),b=Math.ceil(a+fit(f.reveal,f.width));
      panel(x,z,x+dx,z+dz,nx,nz,start,end,u,u+du,v0,v1,wall,low,high);
      panel(x+dx,z+dz,X-dx,Z-dz,nx,nz,start,end,a,a+fit(f.reveal,f.width),v0,v1,f.reveal,low,high);
      panel(X-dx,Z-dz,X,Z,nx,nz,start,end,b,b+du,v0,v1,wall,low,high);
    } else if(divided&&!centre&&end<=f.shaft.end&&role!=='podium') {
      if(!piers) {
        const edge=f.split===0?M.blank_stucco:f.reveal;
        const solid=edge===M.blank_stucco;
        const du=solid?w/edge.width:fit(edge,w),a=solid?0:phase,b=solid?0:Math.ceil(f.u);
        const ev=solid?start/6:start<base?v0:lo/2,et=solid?f.shaft.end/6:f.shaft.hi/2;
        panel(x,z,x+dx,z+dz,nx,nz,start,f.shaft.end,a,a+du,ev,et,edge,trim,trim);
        panel(X-dx,Z-dz,X,Z,nx,nz,start,f.shaft.end,b,b+du,ev,et,edge,trim,trim);
        piers=true;
      }
      const a=Math.ceil(u+1);
      panel(x+dx,z+dz,X-dx,Z-dz,nx,nz,start,end,a,a+fit(cell,length-2*w),v0,v1,cell,low,high);
    } else {
      const du=rate?uLength*rate:cell===wall?uLength:arc?length/cell.width:fit(cell,length);
      panel(x,z,X,Z,nx,nz,start,end,u,u+du,v0,v1,cell,low,high);
    }
    start=end;
  }
}
