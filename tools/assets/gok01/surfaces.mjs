import { lerp, loft, signs, W } from './shell.mjs';

// Sections of the swept wing and tailplane, from inside the fuselage to the tip.
// The last few stations turn together to form the curved orange end plates.
const wing = [
  [1.32,-.972,-7.52,5.34,1.023], [2.41,-1.049,-6.95,6.06,1.021],
  [3.56,-1.095,-6.253,6.32,.941], [4.89,-1.086,-5.54,6.24,.875],
  [6.06,-1.031,-4.92,6.13,.792], [7.46,-.942,-4.165,6.035,.717],
  [8.67,-.838,-3.51,5.969,.668], [10.9,-.655,-2.267,5.87,.554],
  [12.03,-.544,-1.586,5.904,.47], [14.2,-.303,-.33,6.18,.397],
  [16.82,.014,1.248,6.509,.338], [19.58,.412,2.94,6.987,.251],
  [21.74,.813,4.37,7.41,.175], [22.808,1.103,5.21,7.682,.153],
  [23.42,1.416,5.82,7.887,.123], [23.795,1.819,6.15,8.019,.102],
  [24.02,2.29,6.495,8.187,.088], [24.498,3.471,7.41,8.534,.056],
  [24.673,3.742,7.674,8.624,.031], [24.7,3.791,7.784,8.56,.021],
];
const tail = [
  [.3,1.54,14.31,20.72,.487], [1.6,1.607,14.902,20.97,.415],
  [3.4,1.821,15.871,21.381,.356], [6.3,2.218,17.646,22.12,.241],
  [8.26,2.529,18.964,22.61,.158], [9.14,2.718,19.582,22.842,.116],
  [9.61,2.853,19.989,22.933,.081], [9.76,2.939,20.226,22.891,.046],
];
const fin = [
  [1.59,10.52,21.738,.682], [2.28,10.898,21.98,.626],
  [2.757,11.531,22.041,.558], [3.058,12.648,22.066,.521],
  [3.379,13.602,22.103,.493], [3.818,14.385,22.157,.462],
  [4.27,14.902,22.202,.441], [5.986,16.35,22.418,.384],
  [8.714,18.865,22.736,.275], [9.746,19.859,22.817,.221],
  [10.257,20.471,22.812,.153], [10.368,20.693,22.73,.075],
];
const foil = [
  [0,0], [.004,.221], [.013,.406], [.029,.592], [.06,.758],
  [.1,.875], [.155,.951], [.24,1], [.33,.988], [.435,.923],
  [.56,.777], [.665,.624], [.762,.48], [.81,.397], [.88,.277],
  [.947,.155], [.991,.068], [1,.035], [1,-.035], [.985,-.071],
  [.898,-.148], [.792,-.265], [.648,-.427], [.478,-.565],
  [.291,-.656], [.185,-.652], [.097,-.536], [.048,-.388], [.014,-.209],
];
const reduced = [[0,0],[.032,.65],[.24,1],[.58,.76],[.91,.217],[1,.086],[1,-.086],[.94,-.121],[.56,-.46],[.23,-.66],[.054,-.42]];
const sparse = (rows, keys) => keys.map(k => rows[k]);

function sweep(a, far, side, small) {
  const base = small ? tail : wing;
  const rows = far ? sparse(base,small ? [0,2,5,7] : [0,2,7,10,13,15,17,19]) : base;
  const profile = far ? reduced : foil;
  const n = profile.length;
  const points = rows.map(([x,y,front,back,d],j) => {
    const [x0,y0] = rows[Math.max(0,j-1)], [x1,y1] = rows[Math.min(rows.length-1,j+1)];
    const h = Math.hypot(x1-x0,y1-y0);
    return profile.map(([u,v])=>[
      side*(x-d*v*(y1-y0)/h), y+d*v*(x1-x0)/h, lerp(front,back,u),
    ]);
  });
  const tint = (_,k) => {
    const [,v] = profile[(k%(n+1))%n];
    return v >= 0 ? W : '#bbcddb';
  };
  const uv = (i,j) => {
    const t = (rows[j][0]-rows[0][0])/(rows.at(-1)[0]-rows[0][0]);
    return [(8+1002*t)/1024,(5+475*profile[i%n][0])/1024];
  };
  a.grid(null,'aero',tint,n,rows.length-1,(u,v,i,j)=>points[j][i%n],
    { reverse:side<0, wrapU:true, uv:(u,v,i,j)=>uv(i,j) });
  a.face(null,'solid','#ff952a',points.at(-1),{reverse:side<0});
  if (far) return;

  // The glassy tip lights and the leading-edge trim follow the local droop.
  for (let j=0; j<rows.length-2; j++) {
    const p = points[j][0], q = points[j+1][0];
    const r = k => rows[k][4]*.095;
    a.rod(null,'metal',j<rows.length-5?'#bfced8':'#bad5e1',p,q,r(j),
      {sides:6,endRadius:r(j+1),open:true});
  }
  const [x,y,z] = points.at(-1)[2];
  if (small) {
    for (let j=rows.length-4; j<rows.length-1; j++) {
      a.rod(null,'gold','#fb932c',points[j][17],points[j+1][17],.052,
        {endRadius:j===rows.length-2 ? .033 : .052,sides:6,open:true});
    }
  } else {
    a.ellipsoid(null,'metal','#91a6b0',[side*4.89,-1.08,-5.528],[.391,.167,.186],{sides:14,rings:7});
    a.ellipsoid(null,'glass','#142338',[side*4.89,-1.08,-5.571],[.346,.14,.178],{sides:12,rings:6});
    for (const k of signs) {
      a.ellipsoid(null,'lamp',W,[side*(4.89+k*.11),-1.08,-5.713],[.078,.076,.071],{sides:9,rings:5});
    }
    a.ellipsoid(null,side<0?'beacon':'mint',side<0?'#ff3c18':'#34e7bb',[x,y,z+.038],
      [.096,.113,.186],{sides:10,rings:6});
    const end = rows.at(-1);
    a.ellipsoid(null,'lamp',W,[side*end[0],end[1]-.126,end[3]-.048],
      [.061,.101,.076],{sides:8,rings:5});
    for (const [lx,ly,lz,length,width] of [[5.52,-1.27,5.36,2.54,.31],[10.32,-.882,5.36,2.161,.259],
      [15.44,-.292,5.984,1.756,.193],[19.58,.343,6.732,1.255,.134]]) {
      const skin = [[-1,-.29,.15],[-.69,-.5,.73],[-.235,-.366,1],[.23,-.1,.856],[.61,.036,.548],[1,.241,.078]];
      const hull = skin.map(([u,v,t])=>[lz+u*length,ly+v*width,t*width,.88*t*width]);
      loft(a,'solid','#a2b4c1',hull,10,{x:side*lx,caps:true});
      const centre = [side*lx,ly+width*.13,lz-.111*length];
      a.ellipsoid(null,'solid','#8ba6b7',centre,[width*.616,width*1.177,length*.532],{sides:10,rings:6});
      a.ellipsoid(null,'solid','#e88a2d',[side*lx,ly+.198*width,lz+.924*length],
        [width*.211,width*.194,length*.089],{sides:8,rings:4});
    }
  }
}

function vertical(a, far, rows, x, isFin) {
  const profile = far ? reduced : foil;
  const n = profile.length;
  const point = (i,j)=>{
    const [y,front,back,d] = rows[j], [t,h] = profile[i%n];
    return [x+h*d*(h<0?1.44:1),y,lerp(front,back,t)];
  };
  const uv = isFin ? (u,v,i,j) => {
    const [,y,z] = point(i,j);
    return [(600+31.5*(z-10.4))/1024,(1006-52*(y-1.64))/1024];
  } : undefined;
  const shade = ([,y,z])=>mixPaint(Math.min(1,Math.max(0,(y+2.55)*.749+.037*z)));
  a.grid(null,isFin?'aero':'solid',isFin?W:shade,n,rows.length-1,(u,v,i,j)=>point(i,j),
    {wrapU:true,reverse:true,uv});
  if (isFin) {
    a.face(null,'solid','#ff9f2d',profile.map((r,i)=>point(i,rows.length-1)),{reverse:true});
    if (!far) {
      a.ellipsoid(null,'lamp',W,[0,10.328,22.699],[.089,.066,.132],{sides:10,rings:5});
      for (let j=8; j<rows.length-1; ++j)
        a.rod(null,'gold','#ff9826',point(17,j),point(17,j+1),.064,{sides:6,open:true});
    }
  }
}

const mixPaint = t=>[.078+t*.56,.124+t*.59,.165+t*.63];

export function surfaces(a, far) {
  for (const side of signs) {
    sweep(a,far,side,false);
    sweep(a,far,side,true);
    const pylon = [
      [-2.76,-4.816,-.953,.237],[-2.22,-5.134,-.139,.295],[-1.871,-5.086,.501,.321],
      [-1.505,-4.636,1.421,.272],[-1.293,-4.023,2.078,.229],[-.783,-2.909,2.731,.213],
    ];
    vertical(a,far,far ? sparse(pylon,[0,2,3,5]) : pylon,side*8.67,false);
  }
  vertical(a,far,far ? sparse(fin,[0,2,5,7,10,11]) : fin,0,true);
}
