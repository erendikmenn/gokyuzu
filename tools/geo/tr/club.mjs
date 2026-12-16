// Optional art for the fictional İzmir flight club. Uses the existing
// building origins, light atlas and material batches. No runtime behaviours.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { addAirportDetail, Part } from '../airport-detail.mjs';
import { hangarLayer } from './hangars/build.mjs';
import { bays, canopy, frontage, ribbon, roof, sky } from './terminal/kit.mjs';
import { letters } from './terminal/letters.mjs';

function exhibition(add) {
  const part = new Part('exhibition');
  const front = frontage(part, [-76,29], [76,29], 1);
  const rear = frontage(part, [76,-29], [-76,-29], 1);
  for (const side of [front, rear]) {
    bays(side, { top: 12.54, spacing: 8, sill: 5.36, depth: 1.32 });
    ribbon(side, 11.2, .51, 2.22, 'red');
    canopy(side, 49, 103, 4.7, 5.4, 6);
    for (const off of [0, 1]) {
      const edge = off ? 152 : 0;
      const inset = off ? -1 : 1;
      const left = off ? 130 : 3;
      side.plane('navy', left, left+19, .3, 4.3, .52);
      for (let j=0; j<7; j++) side.block('metal', edge+inset*(4+2.8*j), 2.42, .75, .23, 4.2, 1.53);
    }
    letters(side, 'İZMİR ÇİĞLİ', 7.5, 2.34, { out: 2.61, span: 40 });
    // A splayed frame projects over the doors, independent of the sign.
    for (const s of [-1,1]) for (const step of [0,1]) {
      const root = side.point(76+s*(19+step*22), -.42, 2.55);
      part.beam('white',root,side.point(76+s*(24+step*22), 11.4, 2.19),.67,.76);
    }
  }
  // Slim clerestories over each wing. The upper volume is a separate root.
  for (const dir of [-1,1]) for (let i=0; i<4; i++) {
    const x = dir*59, z = -22+13*i;
    const near = [[x-11,12.8,z],[x+11,12.8,z],[x+11,12.8,z+5],[x-11,12.8,z+5]];
    const top = near.map(([u,,v])=>[u,13.82,v]);
    for (let j=0; j<4; j++) {
      const k=(j+1)%4;
      part.quad('metal',near[j],near[k],top[k],top[j]);
    }
    sky(part,...top,i%2===1);
    for(let j=0;j<=4;j++) part.box('white',[x-11+j*5.5,13.86,z+2.5],[.23,.16,5.38],0,'xXY');
  }
  add('terminal_b12',part);
}

function gallery(add) {
  const p=new Part('gallery');
  for (const dir of [-1,1]) {
    const w=frontage(p,[-43*dir,19*dir],[43*dir,19*dir],1);
    ribbon(w,17.84,.72,1.6,'white');
    ribbon(w,13.05,.3,1.1,'navy');
    w.plane('fac_terminal',0,86,13.4,17.8,.17,[[0,.54],[9,.54],[9,.2],[0,.2]]);
    for(let i=0;i<=20;i++) w.block('white',86*i/20,15.56,.63,.24,4.85,1.28,'xXZ');
  }
  // Three gently arched galleries. Narrow ribs silhouette against the bay.
  const n=10;
  for (const cx of [-28,0,28]) {
    const point=(j,z)=>[cx+27*(j/n-.5),18.5+2.93*Math.sin(Math.PI*j/n),z];
    for(let j=0;j<n;j++) {
      const a=point(j,-20), b=point(j+1,-20), c=point(j+1,20), d=point(j,20);
      roof(p,j===4 || j===5?'glass':'roof_membrane',a,b,c,d);
      for(const z of [-20,20]) {
        const u=point(j,z),v=point(j+1,z);
        p.tri('navy',[cx,18.3,z],u,v);
        p.beam('ivory',u,v,.37,.31,'xXyYzZ');
      }
    }
  }
  add('pier_b13',p);
}

function tower(add) {
  const p=new Part('lookout');
  // Follow the taper of tower_generic in blender/airports/structures.py.
  const n=12;
  const ring=(i,y,r)=>[r*Math.sin(2*Math.PI*i/n),y,r*Math.cos(2*Math.PI*i/n)];
  for(let i=0;i<n;i++) {
    for(const [y, r, colour] of [[22.34,3.92,'red'],[24.1,4.94,'navy'],[32.21,5.9,'metal']])
      p.beam(colour,ring(i,y,r),ring(i+1,y,r),.51,.55,'yYzZ');
    p.beam('metal',ring(i,24.1,4.78),ring(i,32.1,5.23),.24,.24,'yYzZ');
  }
  add('tower_generic',p);
}

export function club({meta,gltf,add}) {
  if (!meta.fictional || meta.icao!=='LTBL') throw new Error('Expected the fictional club layout');
  for (const [name,rgb] of [['steel_dark',[.027,.084,.116]],['paint_red',[.71,.094,.046]]]) {
    if (!gltf.materials.some(m=>m.name===name)) gltf.materials.push({
      name, doubleSided:true,
      pbrMetallicRoughness:{baseColorFactor:[...rgb,1],metallicFactor:.26,roughnessFactor:.48},
    });
  }
  function place(anchor, part, transform) {
    for (const face of part.faces) if (face.material==='ivory') face.material='white';
    add(anchor, part, transform);
  }
  hangarLayer({meta,gltf,add:place});
  exhibition(place);
  gallery(place);
  tower(place);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { root: {type:'string'}, check: {type:'boolean'} } });
  if (!values.root) throw new Error('Pass --root <game checkout>');
  const result=await addAirportDetail({root:resolve(values.root),icao:'ltbl',layer:'club',dryRun:values.check},club);
  if (values.check && result.changed) process.exitCode=1;
  console.log(JSON.stringify(result));
}
