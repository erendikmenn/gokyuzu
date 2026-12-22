#!/usr/bin/env node
// The world from the air: the same twenty places on the three maps, from the ground to 12 km, at four hours and four quality levels.
// Each place is a fixed free camera (one chase view and one cockpit among them), time stands still, so two captures differ only by
// the code between them.
//
//   node tools/visual/places.mjs --out <dir> [--base http://localhost:5197/] [--classes high,medium,low,phone] [--places a,b]
//                                [--hours home|all|morning,noon,…] [--maps sf,ist,tr] [--extra '&x=1'] [--page gpu.html]
//   --hours home (default): every place at its own hour (PLACES[..].hour); all: every place at every hour
// One browser per map × hour × class. File: <place>-<hour>-<class>.jpg, plus capture-<map>-<class>.json (camera height, errors, settle time).
// tools/visual/sheet.py makes before / after pages of two such folders.
import { launch, openGame, setPose, frozenShot, arg, POSES } from '../perf/lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

/** Sun of each hour (degrees, azimuth clockwise from north). day = what the game shows by itself. */
export const HOURS = {
  day: '&look=cinema', morning: '&look=cinema&sunEl=11&sunAz=102', noon: '&look=cinema&sunEl=58&sunAz=190',
  evening: '&look=cinema&sunEl=5&sunAz=287', night: '&night=1',
};
export const CLASSES = {
  high: { width: 1600, height: 900, dpr: 1, quality: 'high' }, medium: { width: 1600, height: 900, dpr: 1, quality: 'medium' },
  low: { width: 1600, height: 900, dpr: 1, quality: 'low' },
  phone: { width: 844, height: 390, dpr: 3, quality: 'auto', extra: '&device=phone&touch=1', touch: true, mobile: true },
};
const SPAWN = { sf: 'KSFO-28R', ist: 'LTFM-35L', tr: 'TR-LTAC-03R' };
// (free cameras: the aircraft waits behind the camera; y = m above the ground with agl, else above the sea)
const free = (map, hour, x, y, z, hdg, pitch, o = {}) => ({ map, hour, ac: { x: x - Math.sin(hdg / 57.2958) * 3000, z: z + Math.cos(hdg / 57.2958) * 3000, alt: Math.max(y, 0) + 1500, hdg }, free: { pos: [x, y, z], hdg, pitch, fov: 60, agl: !!o.agl }, label: o.label });
export const PLACES = {
  'sf-ground': free('sf', 'morning', 300, 2.5, 260, 300, 2, { agl: 1, label: 'SFO, standing beside the runway' }),
  'ist-ground': free('ist', 'evening', -20700, 3, -25900, 60, 2, { agl: 1, label: 'LTFM apron' }),
  'tr-ground': { map: 'tr', hour: 'day', ac: { spawn: 'TR-LTAC-03R' }, cam: 'chase', label: 'Esenboğa 03R, chase view' },
  'sf-150': free('sf', 'evening', -12600, 150, -23400, 70, -3, { label: 'Golden Gate from the sea' }),
  'ist-150': free('ist', 'morning', 3300, 150, -900, 45, -4, { label: 'Boğaz' }),
  'tr-150': free('tr', 'day', -161500, 150, 338200, 48, -5, { label: 'Özdere coast' }),
  'sf-500': free('sf', 'noon', -900, 500, -15600, 338, -8, { label: 'Downtown San Francisco' }),
  'ist-500': free('ist', 'day', -1500, 500, 4200, 40, -9, { label: 'Historic peninsula and the Boğaz' }),
  'tr-500': free('tr', 'morning', 331300, 500, 109500, 35, -10, { agl: 1, label: 'Ankara' }),
  'sf-2k': free('sf', 'day', 5000, 2000, -6000, 318, -10, { label: 'The bay' }),
  'ist-2k': free('ist', 'noon', -3000, 2000, -9000, 350, -12, { label: 'Belgrad forest, reservoirs, Black Sea' }),
  'tr-2k': free('tr', 'day', 276426, 2000, 149641, 60, -12, { agl: 1, label: 'Fields of Polatlı' }),
  'sf-6k': free('sf', 'evening', 6000, 6000, -3000, 285, -9, { label: 'Peninsula and the Pacific' }),
  'ist-6k': free('ist', 'morning', -8000, 6000, 12000, 60, -14, { label: 'İstanbul between two seas' }),
  'tr-6k': free('tr', 'day', 17000, 6000, 84000, 160, -11, { label: 'Uludağ' }),
  'tr-12k': free('tr', 'noon', 200000, 12000, 180000, 70, -9, { label: 'Central Anatolia' }),
  'tr-12k-coast': free('tr', 'evening', -120000, 12000, 300000, 255, -8, { label: 'İzmir gulf and the Aegean' }),
  'ist-12k': free('ist', 'day', 12000, 12000, 26000, 335, -16, { label: 'İstanbul from cruise' }),
  'ist-night': free('ist', 'night', 1200, 650, 4600, 27, -9, { label: 'The Boğaz at night' }),
  'ist-cockpit': { map: 'ist', hour: 'day', ac: { x: -847, z: 2899, alt: 300, hdg: 45 }, cam: 'cockpit', label: 'F-16 cockpit off Kumkapı' },
};
Object.assign(POSES, PLACES);

export async function capture({ out, base, classes, places, hours, maps, extra = '', page: pageName }) {
  fs.mkdirSync(out, { recursive: true });
  // (one record per map and class: captures of several maps run at the same time into one folder)
  const add = (file, m) => fs.writeFileSync(file, JSON.stringify({ ...(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}), ...m }, null, 1));
  for (const cls of classes) for (const map of maps) for (const hour of Object.keys(HOURS)) {
    const list = places.filter((p) => PLACES[p].map === map && (hours === 'home' ? PLACES[p].hour === hour : hours.includes(hour)));
    if (!list.length) continue;
    const c = CLASSES[cls], record = path.join(out, `capture-${map}-${cls}.json`);
    const { browser, page, log } = await launch({ width: c.width, height: c.height, dpr: c.dpr, gl: 'off', clock: 'virtual', hasTouch: c.touch, isMobile: c.mobile });
    // (a shader that does not compile draws nothing and is no page error: three reports it on the console)
    page.on('console', (m) => { if (/Shader Error|THREE\.WebGLProgram/.test(m.text())) log.errors.push(m.text().slice(0, 300)); });
    try {
      await openGame(page, { spawn: SPAWN[map], quality: c.quality, pr: 1, base, pageName, extra: `&map=${map}&ground=1&telemetry=0${HOURS[hour]}${c.extra || ''}${extra}` });
      await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
      for (const p of list) {
        await page.evaluate(() => window.__perf.freeze(false));
        await setPose(page, p);
        const name = `${p}-${hour}-${cls}.jpg`;
        const s = await frozenShot(page, path.join(out, name), { minMs: 4000, maxMs: 40000, quietMs: 2000, shot: { type: 'jpeg', quality: 92, scale: 'css' } });
        add(record, { [name]: { place: p, map, hour, cls, settled: s.settled, ms: s.ms, quality: s.quality, agl: s.cam.agl, y: s.cam.pos[1], errors: log.errors.slice(0, 5) } });
        console.log(`${name}: ${s.settled ? 'settled' : 'NOT settled'} ${s.ms} ms, ${s.quality}, camera ${s.cam.pos[1]} m (${s.cam.agl} above ground)${log.errors.length ? ` ERRORS ${log.errors.slice(0, 2).join(' | ')}` : ''}`);
      }
    } catch (e) { console.log(`FAILED ${map} ${hour} ${cls}: ${e.message}`); } finally { await browser.close(); }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const list = (n, d) => arg(n, d).split(',').filter(Boolean), h = arg('--hours', 'home');
  await capture({
    out: path.resolve(arg('--out', '.cache/places')), base: arg('--base', 'http://localhost:5197/'), classes: list('--classes', 'high'), maps: list('--maps', 'sf,ist,tr'),
    places: list('--places', Object.keys(PLACES).join(',')), hours: h === 'home' ? h : h === 'all' ? Object.keys(HOURS) : h.split(','), extra: arg('--extra', ''), page: arg('--page', 'index.html'),
  });
}
