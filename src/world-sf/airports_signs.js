// W4 airports: airfield guidance signs (mandatory red/white, location black/yellow, direction yellow/black, distance
// remaining black/white). Legends are drawn once into a canvas atlas; all signs of an airport form one merged mesh.
import * as THREE from 'three';
import { uploadContext } from '../core/canvas-upload.js';

const STYLE = {
  mand: { bg: '#c41420', fg: '#ffffff', border: '#111111' },
  loc: { bg: '#141414', fg: '#f2c318', border: '#f2c318' },
  dir: { bg: '#f2c318', fg: '#111111', border: '#111111' },
  drm: { bg: '#141414', fg: '#ffffff', border: '#141414' },
  info: { bg: '#f2c318', fg: '#111111', border: '#111111' },
  boundary: { bg: '#f2c318', fg: '#111111', border: '#111111' },
};

// A mandatory runway legend faces the approaching aircraft only. On
// departure from the strip show the runway boundary (black on yellow).
// A straight-ahead taxi reference needs all three witnesses: the adjacent
// surveyed location panel, paired guards, and a continuing green centreline.
const boundary = { s: 'boundary', t: '' };

function straightExit(green, pos, cx, cz, c, d) {
  let first = Infinity, last = -Infinity, far = -Infinity, startSide, farSide;
  for (const j of green) {
    const x = pos[j] - cx, z = pos[j+1] - cz;
    const along = x*d - z*c, side = x*c + z*d;
    if (along <= 1 || along >= 78 || Math.abs(side) >= 4) continue;
    if (along > far) { far = along; farSide = side; }
    if (Math.abs(side) >= 1.8) continue;
    if (along < first) { first = along; startSide = side; }
    last = Math.max(last, along);
  }
  if (first > 35) return false;
  if (last - first >= 20) return true;

  // A sign can be slightly skewed to a straight exit (LTFJ J, 2.13°).
  // Require three distinct lights on a line through the guard midpoint.
  // Simply widening the corridor would also admit a turn or a crossing.
  if (far - first < 45) return false;
  const slope = (farSide - startSide) / (far - first);
  const offset = startSide - slope*first;
  if (Math.abs(slope) > .05 || Math.abs(offset) > .6) return false;
  for (const j of green) {
    const x = pos[j] - cx, z = pos[j+1] - cz;
    const along = x*d - z*c, side = x*c + z*d;
    if (along - first > 18 && far - along > 18 && Math.abs(side - offset - slope*along) < .3) return true;
  }
  return false;
}

function reverseFaces(signs, A) {
  const backs = new Map();
  const type = A?.['lights.type'], pos = A?.['lights.pos'];
  const guards = [], green = [];
  if (type && pos) for (let i = 0; i < type.length; i++) {
    if (type[i] === 13) guards.push(3*i);
    if (type[i] === 12) green.push(3*i);
  }
  for (const [i, s] of signs.entries()) {
    if (s.s !== 'mand') continue;
    backs.set(s, boundary);
    const loc = signs[i + 1];
    if (loc?.s !== 'loc' || loc.h !== s.h || !/^[A-Z0-9]{1,4}$/.test(loc.t)) continue;
    const h = s.h * Math.PI/180, c = Math.cos(h), d = Math.sin(h);
    if (Math.hypot(loc.x - s.x - 3.2*c, loc.z - s.z - 3.2*d) > .1) continue;
    let left, right;
    for (const j of guards) {
      const x = pos[j] - s.x, z = pos[j+1] - s.z;
      if (Math.abs(x*d - z*c - 2) > .35) continue;
      const side = x*c + z*d;
      if (Math.abs(side + 3) < .35) left = j;
      if (side < -17 && side > -48) right = j;
    }
    if (left == null || right == null) continue;
    const cx = .5*(pos[left]+pos[right]), cz = .5*(pos[left+1]+pos[right+1]);
    if (!straightExit(green, pos, cx, cz, c, d)) continue;
    backs.set(s, { s: 'dir', t: loc.t + ' ↑' });
    backs.set(loc, boundary);
  }
  return backs;
}

export function buildSigns(meta, ctx, A) {
  const signs = meta.signs || [];
  if (!signs.length) return null;
  const backs = reverseFaces(signs, A);
  const [ox, oz] = meta.origin;
  // --- atlas
  // Runway fields have additional exit legends. Keep them in the original
  // atlas budget. The World taxi-only pack reserves 96 px per row.
  const H = backs.size ? 72 : 96, pad = 6, AW = 2048;
  const cv = document.createElement('canvas');
  const g0 = uploadContext(cv);
  g0.font = `bold ${Math.round(H * 0.72)}px "Helvetica Neue", "Arial Narrow", Arial, sans-serif`;
  const entries = new Map();
  let x = 16, y = 0;
  for (const s of [...signs, ...backs.values()]) {
    const key = s.s + '|' + s.t;
    if (entries.has(key)) continue;
    const tw = s === boundary ? H * 1.6 : g0.measureText(s.t).width;
    const w = Math.ceil(tw + H * 0.7);
    if (x + w + pad > AW) { x = 16; y += H + pad; }
    entries.set(key, { x, y, w, h: H, s });
    x += w + pad;
  }
  cv.width = AW;
  cv.height = y + H + pad;
  const g = uploadContext(cv);
  g.fillStyle = '#3a3b3d';
  g.fillRect(0, 0, 12, 12);
  for (const e of entries.values()) {
    const st = STYLE[e.s.s] || STYLE.loc;
    g.fillStyle = st.border; g.fillRect(e.x, e.y, e.w, e.h);
    g.fillStyle = st.bg; g.fillRect(e.x + 4, e.y + 4, e.w - 8, e.h - 8);
    g.fillStyle = st.fg;
    if (e.s === boundary) {
      // The broken lines are on the runway side, closest to this reader.
      const k = H / 96, w = e.w - 24*k;
      for (let j = 0; j < 2; j++) {
        g.fillRect(e.x + 12*k, e.y + (18 + 17*j)*k, w, 10*k);
        for (let i = 0; i < 5; i++) g.fillRect(e.x + 12*k + i*w/4.6, e.y + (52 + 17*j)*k, .6*w/4.6, 10*k);
      }
      continue;
    }
    g.font = `bold ${Math.round(H * .9)}px "Helvetica Neue", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const metrics = g.measureText(e.s.t);
    const cap = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) || H * .625;
    g.fillText(e.s.t, e.x + e.w / 2, e.y + (e.h + cap) / 2, e.w - H * .23);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const AH = cv.height;
  // --- geometry: box body + legend quads front and back
  const pos = [], uv = [], nor = [], idx = [];
  const grey = [6 / AW, 1 - 6 / AH];
  const quad = (p0, p1, p2, p3, n, uvs) => {
    const b = pos.length / 3;
    for (const p of [p0, p1, p2, p3]) pos.push(...p);
    for (let k = 0; k < 4; k++) nor.push(...n);
    for (const t of uvs) uv.push(...t);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const G = [grey, grey, grey, grey];
  function face(s) {
    if (!s) return G;
    const e = entries.get(s.s + '|' + s.t);
    const u0 = e.x / AW, u1 = (e.x + e.w) / AW, v0 = 1 - (e.y + e.h) / AH, v1 = 1 - e.y / AH;
    return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  }
  const anchors = [];
  for (const s of signs) {
    const e = entries.get(s.s + '|' + s.t);
    const guidance = s.s === 'mand' || s.s === 'loc' || s.s === 'dir';
    const ph = guidance ? 1.08 : s.s === 'drm' ? 1.3 : .95;
    // Paired masts are 3.2 m apart. Leave a gap even with a wide font.
    const pw = Math.min(ph * e.w / e.h, s.s === 'mand' ? 4.05 : s.s === 'loc' ? 2.2 : Infinity);
    const depth = 0.3;
    const h = s.h * Math.PI / 180;
    const f = [Math.sin(h), 0, -Math.cos(h)];            // face normal (toward the reader)
    const r = [Math.cos(h), 0, Math.sin(h)];             // right as seen by... (reader faces -f; reader's right = -r)
    const cx = s.x, cz = s.z;
    const gy = ctx.terrain.getHeight(cx + ox, cz + oz);
    anchors.push([cx + ox, cz + oz, gy, pos.length / 3]);
    const y0 = gy + (guidance ? .27 : .35), y1 = y0 + ph;
    const P = (a, b, yy) => [cx + r[0] * a + f[0] * b, yy, cz + r[2] * a + f[2] * b];
    const hw = pw / 2, hd = depth / 2;
    // front (facing +f): reader looks along -f, so reader's right is -r
    quad(P(hw, hd, y0), P(-hw, hd, y0), P(-hw, hd, y1), P(hw, hd, y1), f, face(s));
    // back
    const nb = [-f[0], 0, -f[2]];
    const back = backs.get(s) || (s.s === 'loc' ? s : null);
    quad(P(-hw, -hd, y0), P(hw, -hd, y0), P(hw, -hd, y1), P(-hw, -hd, y1), nb, face(back));
    // top, sides (grey)
    quad(P(-hw, hd, y1), P(-hw, -hd, y1), P(hw, -hd, y1), P(hw, hd, y1), [0, 1, 0], G);
    quad(P(hw, hd, y0), P(hw, hd, y1), P(hw, -hd, y1), P(hw, -hd, y0), r, G);
    quad(P(-hw, -hd, y0), P(-hw, -hd, y1), P(-hw, hd, y1), P(-hw, hd, y0), [-r[0], 0, -r[2]], G);
    // legs
    for (const a of [-hw * 0.7, hw * 0.7]) {
      const lw = 0.05;
      quad(P(a + lw, 0.02, gy), P(a - lw, 0.02, gy), P(a - lw, 0.02, y0), P(a + lw, 0.02, y0), f, G);
      quad(P(a - lw, -0.02, gy), P(a + lw, -0.02, gy), P(a + lw, -0.02, y0), P(a - lw, -0.02, y0), nb, G);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mat = airportSignMaterial(tex, ctx.renderer);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `apt-signs-${meta.icao}`;
  mesh.position.set(ox, 0, oz);
  mesh.castShadow = true;
  mesh.userData.nightEmissive = mat;
  mesh.userData.drapeGroups = anchors.map(([ax, az, g, start], k) => ({
    ax, az, g, ranges: [[geo, start, (k + 1 < anchors.length ? anchors[k + 1][3] : pos.length / 3) - start]],
  }));
  return mesh;
}

// Reuse the exact panel program during World approach warmup without drawing an atlas.
export function airportSignMaterial(tex, renderer) {
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.6, side: THREE.FrontSide });
  mat.name = 'apt-signs';
  if (!renderer?.isWebGPURenderer) {
    // One atlas read for both the diffuse and internally lit legend. The
    // grey casing texel and the supports are only lit by the scene.
    mat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_fragment>', `
          vec4 panel = textureGrad(map, vMapUv, dFdx(vMapUv)*.72, dFdy(vMapUv)*.72);
          diffuseColor *= panel;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= panel.rgb * step(.007, vMapUv.x);');
    };
  }
  return mat;
}
