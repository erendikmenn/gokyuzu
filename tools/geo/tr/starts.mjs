#!/usr/bin/env node
// Start points of every airfield of the Türkiye map → src/maps/tr-starts.js.
//
//   TR_RUNWAYS=… node tools/geo/tr/starts.mjs [airports.csv of OurAirports, public domain: the three-letter codes; without it they stay]
//
// Measured on the finished ground (assets/tr/terrain): the end with the clearest climb, the end with a clear 3° approach
// from 9 km, a place about 8 km from the field with the field ahead and nothing in the way, the sights with their height.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { loadRegionalTerrain } from '../../../tests/tr-data.mjs';
import { createUtm } from '../../../src/maps/utm.js';

const table = JSON.parse(readFileSync(process.env.TR_RUNWAYS || new URL('../../../data/tr/runways.json', import.meta.url))).airports;
const { fly } = loadRegionalTerrain(), utm = createUtm('EPSG:32635'), [E, N] = utm.fwd(28.974167, 41.025556);
const at = (lon, lat) => { const [e, n] = utm.fwd(lon, lat); return [Math.round(e - E), Math.round(N - n)]; };
const rad = d => d * Math.PI / 180;

/** Least height above the ground of a straight path, `wide` metres to either side as well. */
function clearance(x, z, deg, from, to, height, wide) {
  const s = Math.sin(rad(deg)), c = -Math.cos(rad(deg));
  let least = Infinity;
  for (let d = from; d <= to; d += 150) for (const w of [-1, 0, 1]) {
    const k = w * wide * Math.min(1, d / 4000);
    least = Math.min(least, height(d) - fly(x + s * d - c * k, z + c * d + s * k));
  }
  return least;
}

// id, name, looking at lon lat, from km away on this bearing, metres above the highest ground on the way (from 13 km on: of
// the first half, so that a summit stands ahead and not below)
const SIGHTS = [
  ['CANAKKALE', 'Çanakkale Boğazı ve 1915 Köprüsü', 26.637, 40.340, 9, 215, 700], ['ULUDAG', 'Uludağ', 29.222, 40.070, 13, 325, 500], ['PAMUKKALE', 'Pamukkale', 29.123, 37.924, 6, 200, 550],
  ['BODRUM', 'Bodrum Kalesi', 27.429, 37.032, 6, 190, 450], ['OLUDENIZ', 'Ölüdeniz ve Babadağ', 29.117, 36.549, 8, 215, 700], ['DUDEN', 'Antalya falezleri', 30.756, 36.852, 7, 225, 450],
  ['ALANYA', 'Alanya Kalesi', 31.990, 36.533, 6, 160, 500], ['TUZGOLU', 'Tuz Gölü', 33.35, 38.75, 14, 260, 900], ['KAPADOKYA', 'Kapadokya, Göreme', 34.829, 38.643, 7, 210, 450],
  ['ERCIYES', 'Erciyes Dağı', 35.447, 38.531, 15, 20, 300], ['SUMELA', 'Sümela ve Altındere Vadisi', 39.658, 40.690, 11, 5, 500], ['KACKAR', 'Kaçkar Dağları', 41.161, 40.835, 14, 340, 300],
  ['ATATURK', 'Atatürk Barajı', 38.318, 37.482, 9, 170, 700], ['NEMRUTHEYKEL', 'Nemrut Dağı heykelleri', 38.741, 37.981, 9, 200, 400], ['HASANKEYF', 'Dicle ve Hasankeyf', 41.413, 37.714, 8, 280, 600],
  ['MARDIN', 'Mardin Kalesi', 40.735, 37.316, 7, 170, 450], ['NEMRUTGOL', 'Nemrut Krater Gölü', 42.235, 38.622, 11, 130, 450], ['AKDAMAR', 'Van Gölü ve Akdamar', 43.037, 38.341, 10, 330, 600],
  ['CILO', 'Cilo Dağları', 44.005, 37.495, 14, 330, 300], ['AGRIDAGI', 'Ağrı Dağı', 44.299, 39.702, 19, 330, 300], ['ANI', 'Ani Harabeleri', 43.573, 40.508, 7, 225, 500],
  ['PALANDOKEN', 'Palandöken', 41.276, 39.843, 10, 10, 400], ['SAFRANBOLU', 'Safranbolu', 32.690, 41.246, 7, 200, 500], ['AMASRA', 'Amasra', 32.386, 41.749, 6, 330, 450],
  ['GIRNE', 'Girne Kalesi ve Beşparmaklar', 33.322, 35.341, 7, 345, 500], ['KARPAZ', 'Karpaz Yarımadası', 34.45, 35.62, 14, 240, 600], ['MAGUSA', 'Gazimağusa', 33.944, 35.125, 7, 70, 450],
  ['SELIMIYE', 'Edirne, Selimiye Camii', 26.559, 41.678, 6, 190, 450], ['SALDA', 'Salda Gölü', 29.68, 37.55, 9, 140, 600], ['PATARA', 'Patara Kumsalı', 29.312, 36.262, 8, 150, 450],
];

const codes = {}, NO_CODE = ['LTFB'];   // (OurAirports gives Selçuk İzmir's old city code)
if (process.argv[2] && existsSync(process.argv[2])) for (const row of readFileSync(process.argv[2], 'utf8').split('\n')) {
  const c = row.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map(v => v.replace(/,$/, '').replace(/^"|"$/g, '')) || [];
  if (/^(LT|LC)/.test(c[1]) && /^[A-Z]{3}$/.test(c[13]) && !NO_CODE.includes(c[1])) codes[c[1]] = c[13];
}
else for (const [icao, s] of Object.entries((await import('../../../src/maps/tr-starts.js')).STARTS)) if (s.code) codes[icao] = s.code;   // (no list given: the codes stay)
const starts = {}, poor = [];
for (const f of table) {
  const ends = f.runways.flatMap(r => r.ends.map((e, k) => ({ ...e, length: r.length, width: r.width, other: r.ends[1 - k] })));
  const longest = Math.max(...ends.map(e => e.length));
  for (const e of ends) {
    e.up = clearance(e.other.x, e.other.z, e.headingTrue, 0, 15000, d => e.other.elevation + 12 + d * .055, 250);
    const g = Math.tan(rad(e.glideslope || 3));
    e.down = clearance(e.x, e.z, e.headingTrue + 180, 600, 9300, d => e.elevation + (d + 300) * g, 150);
  }
  const good = ends.filter(e => e.length > longest * .75), by = key => [...good].sort((a, b) => Math.min(b[key], 60) - Math.min(a[key], 60) || b.length - a.length)[0];
  const leave = by('up'), final = by('down');
  const { x, z } = f.center;
  let air = null, least = Infinity;
  for (let deg = 0; deg < 360; deg += 15) {
    const px = Math.round(x - Math.sin(rad(deg)) * 8000), pz = Math.round(z + Math.cos(rad(deg)) * 8000);
    const top = -clearance(px, pz, deg, 0, 16000, () => 0, 1500), alt = Math.ceil(Math.max(top + 450, f.elevation + 750) / 10) * 10;
    const off = Math.abs(((deg - final.headingTrue + 540) % 360) - 180), cost = alt + Math.abs(off - 25) * 1.5;   // (the field ahead, seen along its runway)
    if (cost < least) { least = cost; air = [px, pz, deg, alt]; }
  }
  const hill = ends.filter(e => e.down < 10 && e.landing !== false).map(e => e.ident);
  starts[f.icao] = { ...(codes[f.icao] && { code: codes[f.icao] }), leave: leave.ident, ...(final.down > 35 && { final: final.ident }), ...(hill.length && hill.length < ends.length && { hill }), air };
  if (leave.up < 0 || final.down <= 35) poor.push(`${f.icao} ${f.name}: climb ${leave.ident} ${leave.up.toFixed(0)} m, approach ${final.ident} ${final.down.toFixed(0)} m`);
}
const sights = [];
for (const [id, name, lon, lat, km, from, above] of SIGHTS) {
  const [sx, sz] = at(lon, lat), deg = (from + 180) % 360, x = Math.round(sx + Math.sin(rad(from)) * km * 1000), z = Math.round(sz - Math.cos(rad(from)) * km * 1000);
  const top = -clearance(x, z, deg, 0, km < 13 ? km * 1000 - 1500 : km * 500, () => 0, 400), near = [...table].sort((a, b) => Math.hypot(a.center.x - sx, a.center.z - sz) - Math.hypot(b.center.x - sx, b.center.z - sz))[0];
  sights.push([id, near.icao, name, x, z, deg, Math.ceil((Math.max(0, top) + above) / 10) * 10]);
}
const text = v => (Array.isArray(v) ? '[' + v.map(text).join(', ') + ']' : typeof v === 'object' ? '{ ' + Object.entries(v).map(([k, w]) => k + ': ' + text(w)).join(', ') + ' }' : typeof v === 'string' ? "'" + v + "'" : String(v));
writeFileSync(new URL('../../../src/maps/tr-starts.js', import.meta.url), `// Made by tools/geo/tr/starts.mjs from the ground of the map. Do not edit.
// per field: three-letter code · runway end with the clearest climb · end with a clear approach from 9 km (if any) · ends with a hill in the straight way down · in the air nearby [x, z, grid heading, altitude]
export const STARTS = {
${Object.entries(starts).map(([k, v]) => `  ${k}: ${text(v)},`).join('\n')}
};
// [id, nearest field, name, x, z, grid heading, altitude]
export const SIGHTS = [
${sights.map(s => '  ' + text(s) + ',').join('\n')}
];
`);
console.log(Object.keys(starts).length, 'fields,', sights.length, 'sights,', Object.keys(codes).length, 'codes\n' + poor.join('\n'));
