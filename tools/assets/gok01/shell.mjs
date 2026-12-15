// Airframe metres. The forward view faces negative Z and the fuselage axis passes through the origin.
import { mix } from '../lib/airframe.mjs';

export const TAU = 2*Math.PI;
export const signs = [-1, 1];
export const W = '#ffffff';
export const lerp = (a,b,t) => a+(b-a)*t;
const paintUV = (u,[z])=>[.0005+(z+24)*.999/48,u];

// Cross-sections use longitudinal position, vertical centre, half-width and half-height.
const body = [
  [-24,-.43,.062,.051], [-23.95,-.427,.365,.266], [-23.82,-.416,.633,.461],
  [-23.56,-.389,.937,.708], [-23.18,-.323,1.281,.948], [-22.76,-.258,1.536,1.156],
  [-22.23,-.169,1.821,1.389], [-21.68,-.12,2.024,1.537], [-21.24,-.105,2.177,1.605],
  [-20.97,-.058,2.254,1.714], [-20.53,.048,2.372,1.934], [-20.05,.13,2.493,2.212],
  [-19.64,.159,2.569,2.391], [-19.15,.142,2.645,2.549], [-18.52,.108,2.715,2.683],
  [-17.65,.061,2.801,2.817], [-16.21,.018,2.855,2.893], [-14.2,0,2.9,2.92],
  [-10,0,2.903,2.924], [-7,0,2.905,2.926], [-5,0,2.905,2.926], [-3,0,2.905,2.926],
  [-1,0,2.905,2.926], [1,0,2.905,2.926], [3,0,2.905,2.926], [5,0,2.905,2.926],
  [7,0,2.901,2.913], [9,.021,2.879,2.871], [11,.072,2.807,2.789],
  [12.6,.14,2.706,2.651], [14.3,.272,2.511,2.408], [15.65,.444,2.291,2.159],
  [16.81,.615,2.062,1.947], [17.74,.747,1.868,1.736], [18.97,.91,1.574,1.445],
  [20.21,1.049,1.242,1.093], [21.42,1.188,.91,.786], [22.48,1.291,.646,.536],
  [23.26,1.384,.456,.38], [23.72,1.43,.345,.282], [24,1.446,.3,.224],
];

function section(z) {
  const j = body.findIndex(r => r[0] >= z);
  if (j < 1) return body[j === 0 ? 0 : body.length-1];
  const a = body[j-1], b = body[j];
  return mix(a,b,(z-a[0])/(b[0]-a[0]));
}

export function oval(row, t, x=0) {
  return [x-row[2]*Math.sin(TAU*t), row[1]-row[3]*Math.cos(TAU*t), row[0]];
}

// Circular and elliptical shells stay indexed at their seams. A folded profile
// continues round an inlet and into its interior with the reverse-facing normals.
export function loft(a, mat, tint, rows, count, { x=0, uv, caps=false }={}) {
  a.grid(null,mat,tint,count,rows.length-1, (u,v,i,j)=>oval(rows[j],u,x),
    { wrapU:true, reverse:true, uv:uv && ((u,v,i,j)=>uv(u,rows[j])) });
  if (caps) {
    for (const [r,reverse] of [[rows[0],false],[rows.at(-1),true]]) {
      const rim = Array.from({length:count}, (_,k)=>oval(r,k/count,x));
      if (!uv) a.face(null,mat,tint,rim,{reverse});
      else {
        // Radial fans keep the tiny triangles at the nose cap well conditioned
        // after 16-bit position quantisation.
        for (let j=0; j<count; j++) {
          const p = [x,r[1],r[0]];
          a.face(null,mat,tint,[p,rim[j],rim[(j+1)%count]],
            {reverse,uv:[uv((j+.5)/count,r),uv(j/count,r),uv((j+1)/count,r)]});
        }
      }
    }
  }
}

function canopyPoint(side, p, d) {
  const [z,angle] = p;
  const [,y,rx,ry] = section(z);
  return [side*(rx+d)*Math.sin(angle), y+(ry+d)*Math.cos(angle), z];
}

// Four separate raised panes per side. Pigmented glass and a machined gasket
// keep the silhouette readable against daylight even without a reflection map.
function windshield(a, far, side) {
  const panels = [
    [[-21.34,.027],[-20.85,.63],[-19.57,.562],[-19.779,.025]],
    [[-20.85,.63],[-20.01,1.033],[-18.94,.796],[-19.57,.562]],
    [[-20.01,1.033],[-18.67,1.191],[-18.01,.851],[-18.94,.796]],
    [[-18.67,1.191],[-17.68,1.169],[-17.315,.911],[-18.01,.851]],
  ];
  for (const [k,[p,q,r,s]] of panels.entries()) {
    const layers = far ? [['solid',.069,0]] : [['metal',.022,0],['solid',.032,.021],['glass',.044,.056]];
    for (const [mat,d,pad] of layers) {
      const tone = mat === 'glass' ? ([,y,z],index) => {
        const v = Math.floor(index/(nu+1))/nv;
        const band = Math.exp(-Math.pow((v-.57-.075*Math.sin(z*4))/.133,2));
        return mix([.012,.029,.065],[.172,.367,.538], .3*v+.451*band+.06*y);
      } : mat === 'metal' ? '#96acb7' : far ? '#102844' : '#111e28';
      const nu = far ? (k===0?3:2) : k===0 ? 9 : 6;
      const nv = far ? 2 : 9;
      a.grid(null,mat,tone,nu,nv, (u,v) => {
        u = lerp(pad,1-pad,u);
        v = lerp(pad,1-pad,v);
        return canopyPoint(side,mix(mix(p,q,u),mix(s,r,u),v),d);
      },{reverse:side===1});
    }
  }
  if (far) return;
  const corner = canopyPoint(side,[-21.18,.568],.108);
  const hook = canopyPoint(side,[-21.144,.16],.126);
  a.rod(null,'solid','#223340',corner,hook,.026,{sides:5});
  a.rod(null,'solid','#203141',canopyPoint(side,[-21.284,.073],.093),
    canopyPoint(side,[-21.064,.391],.136),.03,{sides:5});
}

function belly(a, far) {
  // A sculpted, shallow wing-to-body blend carries a turquoise chine. All
  // wheels are stowed. The doors are flush pigment details in the main atlas.
  const rows = [
    [-9.13,-1.82,.33,.41], [-7.32,-1.74,2.12,1.02], [-5.74,-1.604,2.7,1.461],
    [-4.4,-1.551,2.936,1.68], [-2.5,-1.528,3.16,1.825], [-.21,-1.502,3.32,1.921],
    [2.76,-1.534,3.38,1.94], [4.53,-1.616,3.289,1.827], [6.41,-1.688,2.491,1.52],
    [7.96,-1.83,1.69,1.121], [9.43,-1.96,.391,.57],
  ];
  const underside = (u,r)=>paintUV(u<.5?u*.66:1-(1-u)*.66,r);
  loft(a,'bodywork','#d9f3ff',far ? rows.filter((r,i)=>i%2===0) : rows,far ? 10 : 36,{uv:underside});
  if (far) return;
  for (const side of signs) {
    for (const a0 of [.078,.128]) {
      const line = rows.slice(2,10).map(([z,h,rx,ry])=>oval([z,h,rx+.016,ry+.014],side*a0));
      for (let i=1; i<line.length; ++i)
        a.rod(null,'solid',a0<.1?'#52889c':'#092738',line[i-1],line[i],.022,{sides:4,open:true});
    }
  }
}

// Two gold Vs curve around the rising tail. An ivory lip catches the sun
// on each side. These shapes are also drawn into the small distance texture.
function chevrons(a) {
  for (const side of signs) {
    for (const end of [16.828,19.713]) {
      const trace = (u,v) => {
        const [z,y,rx,ry] = section(end-1.36*u-1.79*u*u+v*.79);
        return oval([z,y,rx+.035,ry+.035],side*.119*u);
      };
      a.grid(null,'gold','#ffa431',16,5,trace,{reverse:side>0});
      a.grid(null,'solid','#edffff',16,1,(u,v)=>trace(u,1.18+.137*v),{reverse:side>0});
    }
    for (const z of [13.15,13.62,14.09]) {
      const p = canopyPoint(side,[z,2.625],.036);
      a.ellipsoid(null,'lamp','#f1f7fb',p,[.1,.086,.128],{sides:8,rings:5});
    }
  }
}

export function shell(a, far) {
  const rows = far ? [0,2,4,6,8,10,12,15,17,22,26,28,30,32,34,36,38,40].map(k=>body[k]) : body;
  loft(a,'bodywork',W,rows,far?16:64,{uv:paintUV,caps:true});
  belly(a,far);
  for (const side of signs) windshield(a,far,side);
  if (far) return;
  chevrons(a);

  // Dorsal fairing, low-profile fins and fluted metallic end of the raised tail cone.
  loft(a,'solid','#e1e8ea',[
    [-11.9,2.8,.124,.106],[-11.39,2.85,.569,.218],[-10.27,2.877,.782,.303],
    [-9.31,2.84,.769,.302],[-8.40,2.826,.545,.187],[-8.055,2.794,.22,.094],
  ],16);
  for (const [z,y,dir] of [[-13.01,2.875,1],[3.6,2.86,1],[9.2,-2.74,-1],[11.7,-2.653,-1]]) {
    const base = [0,y,z];
    a.rod(null,'solid','#bccad2',base,[0,y+dir*.52,z+.36],.13,{endRadius:.047,sides:6});
  }
  for (const z of [-4.56,8.8]) {
    a.ellipsoid(null,'solid','#b2c5d1',[0,2.911,z],[.167,.104,.199],{sides:10,rings:5});
    a.ellipsoid(null,'beacon','#ff4124',[0,2.974,z],[.113,.139,.129],{sides:10,rings:5});
  }
  const end = [0,1.446,23.992];
  a.ellipsoid(null,'metal','#657783',end,[.317,.248,.089],{sides:20,rings:8});
  a.ellipsoid(null,'solid','#15252f',[0,1.447,24.059],[.209,.164,.054],{sides:16,rings:6});
  a.ellipsoid(null,'lamp','#f7fafe',[0,1.457,24.107],[.091,.077,.062],{sides:12,rings:6});
}
