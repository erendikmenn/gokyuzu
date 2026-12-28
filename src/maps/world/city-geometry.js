// Build in the paint worker, in metres about the tile centre. Share the same
// compressed source and cancellation lifetime as the visible streets.
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { placement } from './building-layout.js';
import { Earcut } from 'three/src/extras/Earcut.js';

export function cityGeometry(bytes, { lat, size, night, x=0 }) {
  const layer = new VectorTile(new PbfReader(bytes)).layers.building;
  if (!layer) return null;
  const extent = layer.extent, span = 40030228.88 * Math.cos(lat * Math.PI / 180) / 16384;
  const scale = span / extent, dense = size > 512;
  const candidates = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 3 || f.properties.hide_3d === true) continue;
    // OpenMapTiles groups thousands of unrelated footprints by height.
    // Culling, ground sample and triangle budget all belong to a single polygon.
    for (const rings of classifyRings(f.loadGeometry())) {
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for (const {x,y} of rings[0]) {
        x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y);
      }
      const cx=(x0+x1)/2, cy=(y0+y1)/2;
      const area = (x1-x0)*(y1-y0)*scale*scale;
      if (cx<0 || cy<0 || cx>=extent || cy>=extent || area<25) continue;
      const key = Math.imul(((f.id ?? i)+x0*251+y0*73)|0, 1597334677) >>> 0;
      const height = Math.min(950, Number(f.properties.render_height || f.properties.height)
        || 3 * Number(f.properties['building:levels']) || (6 + 3 * (key % 4)));
      const base = Math.max(0, +f.properties.render_min_height || 0);
      if (height <= base) continue;
      candidates.push({ rings, key, cx, cy, height, base, score: height*Math.sqrt(area) });
    }
  }
  candidates.sort((a,b)=>b.score-a.score);
  const houses=[], pos=[], rgb=[], uv=[], faces=[], anchors=[];
  const maxVertices = dense ? 54000 : 18000;
  const vertex=(x,y,z,col,u,v)=>{
    pos.push(x,y,z); rgb.push(...col); uv.push(u,v);
  };
  for (const { rings, key, cx, cy, height, base } of candidates) {
    const budget=dense?2000:600;
    if (anchors.length/3+houses.length/8>=budget) break;
    const house=!base && placement(rings,scale,extent,height,key,lat,(x+.5)*360/16384-180);
    if(house) {houses.push(...house);continue;}
    if(pos.length/3>=maxVertices || anchors.length>=(dense?1550:500)*3) continue;
    const begin = pos.length/3;
    const shade = .74 + (key%27)*.01, glass = height>40 && key%3!==1;
    const roof = night ? [4,5,7] : (height<21 && key%5<2 ? [134,74,48] : [153,148,136]).map(c=>c*shade);
    const paint = glass ? [66,94,116] : key%4===1 ? [158,127,103] : [178,166,144];
    {
      const flat=[], holes=[];
      for (const ring of rings) {
        if (ring.length<4) continue;
        if (flat.length) holes.push(flat.length/2);
        for (let j=0;j<ring.length-1;j++) flat.push((ring[j].x-extent/2)*scale,(ring[j].y-extent/2)*scale);
      }
      if (!flat.length || flat.length>1800 || pos.length/3+flat.length*2.5>maxVertices) continue;
      const triangles = Earcut.triangulate(flat,holes);
      if (!triangles.length) continue;
      const first=pos.length/3;
      for (let j=0;j<flat.length;j+=2) vertex(flat[j],height,flat[j+1],roof,-1,-1);
      for (const k of triangles) faces.push(first+k);
      // Wall ends always land on whole window columns. The unused fraction
      // carries one shared daylight treatment around the footprint, including
      // courtyard walls. Decode in the vertex shader before interpolation.
      const seed=key%117+(night?0:((key>>>8)&31)/32);
      let from=0;
      for (const end of [...holes,flat.length/2]) {
        for (let j=from;j<end;j++) {
          const k=(j+1===end?from:j+1)*2;
          const x=flat[2*j], z=flat[2*j+1], X=flat[k], Z=flat[k+1];
          const length=Math.hypot(X-x,Z-z);
          if (length<.05) continue;
          const light=shade*(.57+.36*Math.max(-.64,(.88*(Z-z)+.47*(X-x))/length));
          const col=night ? [3,4,7] : paint.map(c=>c*light);
          const a=pos.length/3, bottom=base || -6, w=Math.max(1,Math.round(length/3.15));
          vertex(x,bottom,z,col,seed,bottom/3.2); vertex(X,bottom,Z,col,seed+w,bottom/3.2);
          vertex(X,height,Z,col,seed+w,height/3.2); vertex(x,height,z,col,seed,height/3.2);
          faces.push(a,a+1,a+2,a,a+2,a+3);
        }
        from=end;
      }
    }
    if (pos.length/3>begin) anchors.push((cx-extent/2)*scale,(cy-extent/2)*scale,pos.length/3);
  }
  if (!pos.length && !houses.length) return null;
  return { houses:new Float32Array(houses), pos:new Float32Array(pos), rgb:new Uint8Array(rgb), uv:new Float32Array(uv),
    faces:new Uint16Array(faces), anchors:new Float32Array(anchors) };
}
