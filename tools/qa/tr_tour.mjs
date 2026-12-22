#!/usr/bin/env node
// Photo tour of the Türkiye map: named places over the whole country and Northern Cyprus from fixed cameras.
//
//   node tools/qa/tr_tour.mjs [--places a,b] [--out DIR] [--base http://localhost:5195/] [--night] [--device phone] [--size 1600x900] [--preset high] [--agl 250]
//
// One browser, one page. Prints the ground under the camera, the height above it and what the readout calls the place.
import fs from 'node:fs';
import path from 'node:path';
import { launch, openGame, setPose, frozenShot, arg, flag, POSES } from '../perf/lib.mjs';
import { createUtm } from '../../src/maps/utm.js';

// id: [name, lon, lat, metres above ground, heading, pitch]
export const PLACES = {
  edirne: ['Edirne, Selimiye', 26.559, 41.655, 700, 0, -14], canakkale: ['Çanakkale Boğazı', 26.36, 40.09, 900, 25, -10], gokceada: ['Gökçeada', 26.02, 40.14, 1500, 280, -12],
  bursa: ['Bursa ve Uludağ', 29.05, 40.28, 1300, 160, -4], pamukkale: ['Pamukkale', 29.11, 37.895, 700, 20, -12], bodrum: ['Bodrum', 27.43, 37.0, 700, 0, -12],
  fethiye: ['Fethiye, Ölüdeniz', 29.10, 36.51, 900, 10, -12], antalya: ['Antalya ve Beydağları', 30.76, 36.86, 900, 255, -6], alanya: ['Alanya', 31.99, 36.50, 700, 20, -10],
  eskisehir: ['Eskişehir', 30.52, 39.70, 1200, 10, -14], tuzgolu: ['Tuz Gölü', 33.25, 38.72, 1600, 70, -12], konya: ['Konya', 32.49, 37.80, 1200, 0, -14],
  kapadokya: ['Kapadokya, Göreme', 34.83, 38.60, 700, 0, -14], erciyes: ['Erciyes', 35.47, 38.66, 1500, 185, 2], samsun: ['Samsun', 36.36, 41.33, 900, 210, -10],
  adana: ['Adana, Seyhan', 35.33, 36.95, 900, 0, -12], girne: ['Girne ve Beşparmaklar', 33.32, 35.37, 800, 180, -6], lefkosa: ['Lefkoşa', 33.36, 35.15, 900, 10, -12],
  karpaz: ['Karpaz', 34.36, 35.60, 1200, 60, -10], trabzon: ['Trabzon', 39.73, 41.03, 900, 180, -4], kackar: ['Kaçkar Dağları', 41.13, 40.90, 700, 160, 0],
  ataturk: ['Atatürk Barajı', 38.32, 37.45, 1400, 20, -12], urfa: ['Şanlıurfa', 38.79, 37.12, 900, 0, -14], diyarbakir: ['Diyarbakır, Dicle', 40.24, 37.87, 900, 0, -12],
  mardin: ['Mardin', 40.74, 37.28, 600, 0, -10], nemrut: ['Nemrut Kalderası', 42.24, 38.55, 1200, 0, -14], van: ['Van Gölü ve Süphan', 43.0, 38.62, 1500, 330, -6],
  hakkari: ['Hakkâri, Cilo', 43.75, 37.62, 900, 140, -2], agri: ['Ağrı Dağı', 44.24, 39.87, 1500, 165, 4], kars: ['Kars', 43.09, 40.57, 1000, 0, -14],
  erzurum: ['Erzurum ve Palandöken', 41.27, 39.95, 1100, 180, -6], sivas: ['Sivas', 37.01, 39.72, 1100, 0, -14],
};
const list = arg('--places', '') ? arg('--places').split(',') : Object.keys(PLACES);
const out = path.resolve(arg('--out', 'renders/tr-tour')), [w, h] = arg('--size', '1600x900').split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const utm = createUtm('EPSG:32635'), { browser, page } = await launch({ width: w, height: h, gl: 'off', clock: 'virtual' });
const problems = [];
page.on('pageerror', e => problems.push(e.message));
page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
page.on('response', r => { if (r.status() >= 400) problems.push(r.status() + ' ' + new URL(r.url()).pathname); });
const extra = '&map=tr' + (flag('--night') ? '&night=1' : '&look=cinema') + (arg('--device', '') ? '&device=' + arg('--device') : '') + arg('--qs', '');
console.log('loaded in', await openGame(page, { spawn: arg('--spawn', 'TR-AIR-ANK'), extra, quality: arg('--preset', 'high'), base: arg('--base', 'http://localhost:5195/') }), 's');
await page.addStyleTag({ content: '#hud, .gk-hud, .hud, .gkt, .gk-touch, [class^="gk-map"], .gk-cam { visibility: hidden !important }' }).catch(() => {});
for (const id of list) {
  const [name, lon, lat, high, hdg, pitch] = PLACES[id], agl = +arg('--agl', high), [e, n] = utm.fwd(lon, lat), x = e - 665970.929, z = 4543471.274 - n;
  POSES['tr-' + id] = { map: 'tr', ac: { x: x - 9000 * Math.sin(hdg * Math.PI / 180), z: z + 9000 * Math.cos(hdg * Math.PI / 180), alt: 7000, hdg }, free: { pos: [x, agl, z], hdg, pitch, fov: 55, agl: true } };
  await page.evaluate(() => window.__perf?.freeze?.(false)).catch(() => {});
  await setPose(page, 'tr-' + id);
  await page.waitForTimeout(2500);
  await setPose(page, 'tr-' + id);                       // (the ground is known better now: the camera stands at the right height)
  const r = await frozenShot(page, path.join(out, id + '.png'), { minMs: 3500, maxMs: +arg('--max', 25000), quietMs: 1500 });
  const rings = await page.evaluate(() => { const n = window.__gkNightGround?.rings; return n && { busy: n.busy, at: n.rings.map(r => [r.at, r.slot]) }; });
  if (rings) console.log('lights', JSON.stringify(rings));
  const label = await page.evaluate(async ([x, z]) => { const g = window.__game, m = (await import('/src/maps/index.js')).activeMap(); return m.regionName ? m.regionName(x, z, g.world.isWater?.(x, z)) : ''; }, [x, z]).catch(e => e.message);
  console.log(id.padEnd(11), name.padEnd(26), 'ground', r.cam.groundY, 'agl', r.cam.agl, r.settled ? 'settled' : 'still loading', r.ms + ' ms', '·', label);
}
if (problems.length) console.log('PROBLEMS\n' + [...new Set(problems)].slice(0, 20).join('\n'));
await browser.close();
