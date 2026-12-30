#!/usr/bin/env node
// The ground under the airfields: which even ground they need, and whether the baked terrain gives it.
//   node tools/geo/tr/airfields-ground.mjs --pads [ltai …]    planes for the outlines of airfields_build.py -> data/tr/airfield_pads.json
//   node tools/geo/tr/airfields-ground.mjs --fit [ltai …]     smaller pavement triangles where the ground bends -> assets/tr/airports/<icao>.{json,bin}
//   node tools/geo/tr/airfields-ground.mjs --fence [ltai …]   only the fence of finished fields: posts where the ground bends (--fit does it too)
//   node tools/geo/tr/airfields-ground.mjs --check [ltai …]   ground above pavement, slopes; exit code 1 when a field fails
//   node tools/geo/tr/airfields-ground.mjs --steep [ltai …]   car parks on a hillside -> data/tr/steep_lots.json, which the next build leaves out
//     [--terrain <root of a checkout whose terrain to read>] [--dry: --fit and --check as if the pads were already in the terrain]
// An apron is a plane with a slope of at most 1.5 %, fitted to the land it lies on; a taxiway follows the ground between
// runway and apron with its bumps smoothed out. The terrain bake (rasters.py, grade_airport) joins runways, planes, lines
// and land; what is left between two pavement vertices shows up in --check.
import { readFileSync, writeFileSync, existsSync, renameSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bendLine, refine } from './airfields-refine.mjs';
import { LAYERS } from '../../../src/world-sf/airports_ground.js';

const args = process.argv.slice(2), has = f => args.includes(f);
const root = resolve(has('--terrain') ? args[args.indexOf('--terrain')+1] : '.');
const only = args.filter((a, i) => !a.startsWith('--') && args[i-1] !== '--terrain').map(a => a.toUpperCase());
const { loadRegionalTerrain } = await import(pathToFileURL(root+'/tests/tr-data.mjs'));
const { fly } = loadRegionalTerrain();
const PADS = 'data/tr/airfield_pads.json', DIR = 'assets/tr/airports/';
const read = f => JSON.parse(readFileSync(f, 'utf8'));
const pads = existsSync(PADS) ? read(PADS) : { fields: {} };
const fields = read('data/tr/runways.json').airports.filter(a => !only.length || only.includes(a.icao));
const MAX_SLOPE = .015, OVER = .005;

function inside(poly, x, z) {
  let odd = false;
  for (let i = 0, j = poly.length-1; i < poly.length; j = i++) {
    const [a, b] = poly[i], [c, d] = poly[j];
    if (b > z !== d > z && x < (c-a)*(z-b)/(d-b)+a) odd = !odd;
  }
  return odd;
}
function edgeDistance(poly, x, z) {
  let best = Infinity;
  for (let i = 0, j = poly.length-1; i < poly.length; j = i++) {
    const [a, b] = poly[j], u = poly[i][0]-a, v = poly[i][1]-b;
    const t = Math.max(0, Math.min(1, ((x-a)*u+(z-b)*v)/(u*u+v*v || 1)));
    best = Math.min(best, Math.hypot(x-a-t*u, z-b-t*v));
  }
  return best;
}
const bounds = poly => [0, 1].flatMap(k => [Math.min(...poly.map(p => p[k])), Math.max(...poly.map(p => p[k]))]);

/** Plane through the land inside an outline. Roofs and trees of the surface model stand above it: they count less. */
function plane(poly, { x: cx, z: cz }) {
  const [x0, x1, z0, z1] = bounds(poly), step = Math.max(6, Math.sqrt((x1-x0)*(z1-z0))/90), pts = [];
  for (let x = x0; x <= x1; x += step) for (let z = z0; z <= z1; z += step) if (inside(poly, x, z)) pts.push([x, z, fly(x+cx, z+cz)]);
  if (pts.length < 6) for (const [x, z] of poly) pts.push([x, z, fly(x+cx, z+cz)]);
  const mx = pts.reduce((s, p) => s+p[0], 0)/pts.length, mz = pts.reduce((s, p) => s+p[1], 0)/pts.length;
  let h = 0, gx = 0, gz = 0, w = pts.map(() => 1);
  for (let pass = 0; pass < 12; pass++) {
    const S = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    pts.forEach(([x, z, y], i) => { const u = x-mx, v = z-mz, k = w[i]; S[0] += k; S[1] += k*u; S[2] += k*v; S[3] += k*u*u; S[4] += k*u*v; S[5] += k*v*v; S[6] += k*y; S[7] += k*u*y; S[8] += k*v*y; });
    const A = [[S[0], S[1], S[2], S[6]], [S[1], S[3]+1, S[4], S[7]], [S[2], S[4], S[5]+1, S[8]]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) { const f = A[j][i]/A[i][i]; for (let k = i; k < 4; k++) A[j][k] -= f*A[i][k]; }
    [h, gx, gz] = A.map((r, i) => r[3]/r[i]);
    const g = Math.hypot(gx, gz);
    if (g > MAX_SLOPE) { gx *= MAX_SLOPE/g; gz *= MAX_SLOPE/g; const res = pts.map(([x, z, y]) => y-gx*(x-mx)-gz*(z-mz)).sort((a, b) => a-b); h = res[res.length >> 1]; }
    w = pts.map(([x, z, y]) => { const e = y-h-gx*(x-mx)-gz*(z-mz); return 1/(1+(e/(e > 0 ? .35 : .9))**2); });
  }
  const off = pts.map(([x, z, y]) => Math.abs(y-h-gx*(x-mx)-gz*(z-mz))).sort((a, b) => a-b);
  return { poly, level: +(h-gx*mx-gz*mz).toFixed(2), slope: [+gx.toFixed(5), +gz.toFixed(5)], off: off[Math.floor(off.length*.95)], area: pts.length*step*step };
}

/** Heights along a taxiway: the ground at both ends as it is, bumps of a few hundred metres taken out between them. */
function profile(line, { x: cx, z: cz }, ground) {
  const raw = line.pts.map(([x, z]) => ground(x+cx, z+cz));
  let h = raw.slice();
  for (let pass = 0; pass < 40; pass++) h = h.map((y, i) => i === 0 || i === h.length-1 ? y : (h[i-1]+2*y+h[i+1])/4);
  return { w: line.w, pts: line.pts.map(([x, z], i) => [x, z, +h[i].toFixed(2)]) };
}

const smooth = t => { t = Math.max(0, Math.min(1, t)); return t*t*(3-2*t); };
/** The rule of rasters.py for runways, with the pads as further even ground. */
export function graded(field, { planes = [], lines = [] } = {}, height) {
  const { x: cx, z: cz } = field.center, boxes = planes.map(p => bounds(p.poly)), rows = lines.map(l => bounds(l.pts)), cell = 8, seen = new Map();
  const end = e => e.endElevation ?? e.elevation;       // (a displaced threshold: `elevation` is the threshold's)
  const node = (i, j) => {
    const key = i*1e6+j;
    let y = seen.get(key);
    if (y !== undefined) return y;
    const x = i*cell, z = j*cell, land = height(x, z);
    let target = 0, weights = 0, most = 0;
    const add = (level, d, reach, own) => { const w = (1+d/11)**-4*(own ? smooth(1-d/reach) : 1); target += level*w; weights += w; most = Math.max(most, smooth(1-d/reach)); };
    for (const r of field.runways) {
      const [p, q] = r.ends, dx = (q.x-p.x)/r.length, dz = (q.z-p.z)/r.length, f = dx*(x-p.x)+dz*(z-p.z), lat = Math.abs(dz*(x-p.x)-dx*(z-p.z));
      add(end(p)+(end(q)-end(p))*Math.max(0, Math.min(1, f/r.length)), Math.hypot(Math.max(0, lat-r.width/2-42), Math.max(0, -f-115, f-r.length-115)), 455);
    }
    planes.forEach((p, k) => {
      const u = x-cx, v = z-cz, b = boxes[k];
      if (u < b[0]-160 || u > b[1]+160 || v < b[2]-160 || v > b[3]+160) return;
      const d = inside(p.poly, u, v) ? 0 : edgeDistance(p.poly, u, v);
      if (d < 160) add(p.level+p.slope[0]*u+p.slope[1]*v, d, 160, true);
    });
    lines.forEach((l, k) => {
      const u = x-cx, v = z-cz, b = rows[k];
      if (u < b[0]-110 || u > b[1]+110 || v < b[2]-110 || v > b[3]+110) return;
      let d = Infinity, level;
      for (let i = 1; i < l.pts.length; i++) {
        const [p, q, r] = l.pts[i-1], e = l.pts[i][0]-p, f = l.pts[i][1]-q, t = Math.max(0, Math.min(1, ((u-p)*e+(v-q)*f)/(e*e+f*f)));
        const o = Math.hypot(u-p-t*e, v-q-t*f);
        if (o < d) { d = o; level = r+(l.pts[i][2]-r)*t; }
      }
      d = Math.max(0, d-l.w/2-8);
      if (d < 90) add(level, d, 90, true);
    });
    y = weights ? land+(target/weights-land)*most : land;
    seen.set(key, y);
    return y;
  };
  return (x, z) => {
    const i = Math.floor(x/cell), j = Math.floor(z/cell), u = x/cell-i, v = z/cell-j;
    return (node(i, j)*(1-u)+node(i+1, j)*u)*(1-v)+(node(i, j+1)*(1-u)+node(i+1, j+1)*u)*v;
  };
}

if (has('--pads')) {
  for (const a of fields) {
    const report = `${DIR}_cache/${a.icao.toLowerCase()}.report.json`;
    const outlines = existsSync(report) && read(report).pads;
    if (!outlines?.planes) continue;
    const rows = outlines.planes.map(p => plane(p, a.center));
    const rough = rows.filter(r => r.off > 1.5);
    if (rough.length) console.log(a.icao, a.name, rough.map(r => `${Math.round(r.area)} m2: arazi düzlemden ${r.off.toFixed(1)} m ayrılıyor`).join('; '));
    const planes = rows.map(({ poly, level, slope }) => ({ poly, level, slope })), ground = graded(a, { planes }, fly);
    pads.fields[a.icao] = { planes, lines: outlines.lines.map(l => profile(l, a.center, ground)) };
  }
  const text = `{"note":${JSON.stringify('Even ground of the airfields for the terrain bake: planes with their outline from the field\'s centre (m), height = level + slope · (x, z); lines with width w and points x, z, height. Generated by tools/geo/tr/airfields-ground.mjs. Outlines © OpenStreetMap contributors, ODbL 1.0.')},"fields":{\n`
    + Object.keys(pads.fields).sort().map(k => `"${k}":{"planes":[\n${pads.fields[k].planes.map(p => JSON.stringify(p)).join(',\n')}],"lines":[\n${pads.fields[k].lines.map(p => JSON.stringify(p)).join(',\n')}]}`).join(',\n')+'\n}}\n';
  writeFileSync(PADS+'.new', text); renameSync(PADS+'.new', PADS);
  console.log(Object.keys(pads.fields).length, 'meydan,', Object.values(pads.fields).flatMap(f => f.planes).length, 'düzlem,', Object.values(pads.fields).flatMap(f => f.lines).length, 'taksi yolu parçası,', (text.length/1024).toFixed(0), 'KB');
}

const T = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array };
const typeOf = a => Object.keys(T).find(k => a instanceof T[k]);
function layout(base) {
  const meta = read(base+'.json'), b = readFileSync(base+'.bin'), buf = b.buffer.slice(b.byteOffset, b.byteOffset+b.length);
  return { meta, arrays: Object.fromEntries(Object.entries(meta.arrays).map(([k, [o, n, t]]) => [k, new T[t](buf, o, n)])) };
}

if (has('--fit')) {
  let from = 0, to = 0, count = 0;
  for (const a of fields) {
    const id = a.icao.toLowerCase(), base = DIR+id, raw = `${DIR}_cache/${id}.raw`;
    if (!existsSync(base+'.json') || !existsSync(`${DIR}_cache/${id}.report.json`)) continue;     // (fields with their own recipe)
    if (!read(base+'.json').fitted) for (const e of ['.json', '.bin']) copyFileSync(base+e, raw+e);
    const { meta, arrays } = layout(raw), [ox, oz] = meta.origin;
    const ground = has('--dry') ? graded(a, pads.fields[a.icao], fly) : fly, height = (x, z) => ground(x+ox, z+oz);
    for (const name of Object.keys(arrays).filter(k => k.endsWith('.p'))) {
      const key = name.slice(0, -2), attrs = {};
      for (const [k, n, step] of [['e', 4], ['e16', 4], ['c', 1, true]]) if (arrays[`${key}.${k}`]) attrs[k] = { a: arrays[`${key}.${k}`], n, step };
      const m = refine({ p: arrays[name], i: arrays[key+'.i'], attrs }, height, { tolerance: (key === 'marks' ? LAYERS.taxiway.near : LAYERS[key.slice(5)].near)-.006, shortest: 1.5 });
      from += arrays[key+'.i'].length/3; to += m.i.length/3;
      arrays[name] = m.p;
      arrays[key+'.i'] = m.p.length/2 > 65535 ? m.i : Uint16Array.from(m.i);
      for (const k in m.attrs) arrays[`${key}.${k}`] = m.attrs[k].a;
    }
    let size = 0;
    for (const k in arrays) { size = Math.ceil(size/4)*4; meta.arrays[k] = [size, arrays[k].length, typeOf(arrays[k])]; size += arrays[k].byteLength; }
    const bin = Buffer.alloc(size);
    for (const k in arrays) Buffer.from(arrays[k].buffer, arrays[k].byteOffset, arrays[k].byteLength).copy(bin, meta.arrays[k][0]);
    meta.fitted = true;
    if (meta.fence) meta.fence = meta.fence.map(line => bendLine(line, height));
    writeFileSync(base+'.bin.new', bin); writeFileSync(base+'.json.new', JSON.stringify(meta));
    renameSync(base+'.bin.new', base+'.bin'); renameSync(base+'.json.new', base+'.json');
    count++;
  }
  console.log(count, 'meydan zemine uyduruldu,', from, '→', to, 'üçgen');
}

if (has('--fence')) {
  for (const { icao } of fields) {
    const file = DIR+icao.toLowerCase()+'.json'; if (!existsSync(file)) continue;
    const meta = read(file); if (!meta.fence) continue;
    const [ox, oz] = meta.origin, bent = meta.fence.map(line => bendLine(line, (x, z) => fly(x+ox, z+oz))), more = bent.flat().length-meta.fence.flat().length;
    if (!more) continue;
    writeFileSync(file+'.new', JSON.stringify({ ...meta, fence: bent })); renameSync(file+'.new', file);
    console.log(icao, 'çit:', more, 'direk daha');
  }
}

if (has('--steep')) {
  // a car park whose ground is steeper than 12 % over a third of its area; the list only grows, so that a rebuild cannot bring one back
  const FILE = 'data/tr/steep_lots.json', list = existsSync(FILE) ? read(FILE) : {};
  let found = 0;
  for (const { icao } of fields) {
    const report = DIR+'_cache/'+icao.toLowerCase()+'.report.json';
    for (const poly of existsSync(report) ? read(report).lots || [] : []) {
      const [x0, x1, z0, z1] = bounds(poly), step = Math.max(5, Math.min(x1-x0, z1-z0)/8), pts = [];
      for (let x = x0+step/2; x < x1; x += step) for (let z = z0+step/2; z < z1; z += step) if (inside(poly, x, z)) pts.push([x, z, Math.hypot(fly(x+4, z)-fly(x-4, z), fly(x, z+4)-fly(x, z-4))/8]);
      if (pts.filter(p => p[2] > .12).length <= pts.length/3) continue;
      const [x, z] = pts.toSorted((a, b) => b[2]-a[2])[0].map(Math.round);
      if (list[icao]?.some(q => Math.hypot(q[0]-x, q[1]-z) < 60)) continue;
      (list[icao] ||= []).push([x, z]); found++;
      console.log(icao, 'dik otopark', x, z, `en çok %${Math.round(Math.max(...pts.map(p => p[2]))*100)}`);
    }
  }
  writeFileSync(FILE, '{\n'+Object.keys(list).sort().map(k => ` "${k}": ${JSON.stringify(list[k])}`).join(',\n')+'\n}\n');
  console.log(found, 'yeni dik otopark');
}

if (has('--check')) {
  const { marks, ...paved } = LAYERS, OFF = Object.fromEntries(Object.entries(paved).map(([k, l]) => [k, l.near]));      // (as drawn close to the camera)
  const total = {}, bad = [];
  for (const a of fields) {
    const base = DIR+a.icao.toLowerCase();
    if (!existsSync(base+'.json')) continue;
    const { meta: m, arrays } = layout(base), arr = k => arrays[k];
    const ground = has('--dry') ? graded(a, pads.fields[a.icao], fly) : fly, [ox, oz] = m.origin, row = {};
    for (const key in OFF) {
      const P = arr(`surf.${key}.p`), I = arr(`surf.${key}.i`);
      if (!P) continue;
      const H = Float32Array.from({ length: P.length/2 }, (_, i) => ground(P[2*i]+ox, P[2*i+1]+oz));
      let over = 0, all = 0, worst = 0, at;
      for (let t = 0; t < I.length; t += 3) {
        const [i, j, k] = [I[t], I[t+1], I[t+2]];
        const area = Math.abs((P[2*j]-P[2*i])*(P[2*k+1]-P[2*i+1])-(P[2*k]-P[2*i])*(P[2*j+1]-P[2*i+1]))/2, N = Math.max(1, Math.min(6, Math.ceil(Math.sqrt(area)/5)));
        for (let u = 0; u < N; u++) for (let v = 0; v < N-u; v++) {
          const p = (u+1/3)/N, q = (v+1/3)/N, r = 1-p-q, w = area/(N*(N+1)/2);
          const x = p*P[2*i]+q*P[2*j]+r*P[2*k], z = p*P[2*i+1]+q*P[2*j+1]+r*P[2*k+1], d = ground(x+ox, z+oz)-(p*H[i]+q*H[j]+r*H[k]+OFF[key]);
          all += w;
          if (d > OVER) over += w;
          if (d > worst) { worst = d; at = [Math.round(x), Math.round(z)]; }
        }
      }
      const t = total[key] ||= { over: 0, all: 0, worst: 0 };
      t.over += over; t.all += all; t.worst = Math.max(t.worst, worst);
      if (over > ({ road: 1000, shoulder: 150 }[key] || 60)) row[key] = `${Math.round(over)} m2 (en çok ${worst.toFixed(2)} m, ${at})`;
    }
    if (Object.keys(row).length) bad.push([a.icao, row]);
  }
  for (const [k, row] of bad) console.log(k, JSON.stringify(row));
  for (const k in total) console.log(k.padEnd(9), `${Math.round(total[k].over)} / ${Math.round(total[k].all)} m2 zemin altında, en çok ${total[k].worst.toFixed(2)} m`);
  console.log(bad.length, 'meydanda zemin kaplamanın üstüne çıkıyor');
  process.exitCode = bad.length ? 1 : 0;
}
