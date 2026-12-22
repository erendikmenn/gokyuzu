#!/usr/bin/env node
// Frame time of two versions of the city side by side: both pages in one browser, one parked while the other runs, windows
// in random order, so that the load of other programs hits both alike (the method of tools/perf/ab-parked.mjs for poses
// given in lon / lat). Prints the medians and the median of the per-round ratios new / old.
//   ../../ortak/sira.sh perf node tools/geo/tr/towns/shots/pace.mjs poses.json --only a,b --old http://…/ --new http://…/
//     [--rounds 7] [--ms 2500] [--phone] [--night]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = process.env.W || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const use = (f) => import(pathToFileURL(path.join(root, f)).href);
const { POSES, launch, openGame, attach, setPose, settle, measure, sleep, gpuBusy } = await use('tools/perf/lib.mjs');
const { newSilentPage } = await use('tools/qa/silent-page.mjs');
const { utm } = await use('src/maps/utm.js').then((m) => (m.utm ? m : use('src/maps/ist.js')));
const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const poses = JSON.parse(fs.readFileSync(argv[0], 'utf8')), phone = argv.includes('--phone'), night = argv.includes('--night');
const keys = opt('--only').split(','), rounds = Number(opt('--rounds', 7)), ms = Number(opt('--ms', 2500));
const median = (a) => { const s = a.filter((v) => v != null).sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null; };
const [e0, n0] = utm.fwd(28.974167, 41.025556);
const size = phone ? { width: 844, height: 390 } : { width: 1920, height: 1080 };
const { browser } = await launch({ ...size, gl: 'off' });
const probe = fs.readFileSync(path.join(root, 'tools/perf/probe.js'), 'utf8');
const pages = [];
try {
  for (const name of ['old', 'new']) {
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone });
    const page = await newSilentPage(ctx);
    await page.addInitScript(({ probe }) => { window.__PERF_CFG = { gl: 'off', clock: 'real' }; try { localStorage.setItem('gokyuzu.settings', JSON.stringify({ tutorial: false, muted: true, radio: 'off' })); } catch {} (0, eval)(probe); }, { probe });
    page.on('pageerror', (e) => console.log('ERR', name, e.message));
    for (const p of pages) await p.page.evaluate(() => window.__perf.hold(true));
    const t = Date.now();
    await openGame(page, { base: opt('--' + name), spawn: poses[keys[0]].lon > 30 ? 'TR-AIR-ANK' : 'TR-AIR-IZM', quality: phone ? 'medium' : 'high', extra: `&map=tr&look=cinema&sim=main&telemetry=0&device=${phone ? 'phone' : 'desktop'}&night=${Number(night)}` });
    await attach(page, { gpu: true, subs: true });
    pages.push({ name, page }); console.log(name, 'open in', Date.now() - t, 'ms');
  }
  const only = async (page) => { for (const p of pages) await p.page.evaluate((on) => window.__perf.hold(on), p.page !== page); };
  for (const key of keys) {
    const p = poses[key], [e, nn] = utm.fwd(p.lon, p.lat), x = e - e0, z = n0 - nn, r = p.az * Math.PI / 180;
    for (const { name, page } of pages) {
      await only(page);
      const ground = () => page.evaluate(([x, z]) => window.__game.world.getGroundHeight(x, z), [x, z]);
      for (let i = 0; i < 2; i++) {
        const g = Math.max(0, await ground() || 0);
        POSES[key] = { map: 'tr', ac: { x: x + 9000, z: z + 9000, alt: g + 2300, hdg: 0 }, free: { pos: [x + Math.sin(r) * p.d, g + p.up, z - Math.cos(r) * p.d], look: [x, g + (p.h || 0), z], fov: p.fov || 50 } };
        const t = Date.now(); await setPose(page, key); const s = await settle(page, { minMs: 1500, maxMs: 25000, quietMs: 900 });
        if (!i) console.log(key, name, 'streamed in', Date.now() - t, 'ms', s.idle ? '' : 'NOT IDLE');
      }
    }
    const rows = { old: [], new: [] }, busy = [];
    for (let i = 0; i < rounds; i++) {
      for (const q of pages) await q.page.evaluate(() => window.__perf.hold(true));
      await sleep(250); busy.push(gpuBusy());
      for (const { name, page } of Math.random() < .5 ? pages : [...pages].reverse()) {
        await only(page); await sleep(350); const m = await measure(page, ms);
        rows[name].push({ gpu: m.gpuMs?.mean, cpu: m.cpuMs.mean, render: m.subMean.render, p95: m.frameMs.p95, calls: m.info.calls, tris: m.info.triangles ?? m.info.tris });
      }
    }
    const line = {};
    for (const f of ['gpu', 'cpu', 'render', 'p95', 'calls', 'tris']) {
      const a = rows.old.map((v) => v[f]), b = rows.new.map((v) => v[f]), q = b.map((v, i) => v / a[i]);
      line[f] = `${median(a)?.toFixed(2)} → ${median(b)?.toFixed(2)} (x${median(q)?.toFixed(3)})`;
    }
    console.log(key, phone ? 'phone' : 'desktop', night ? 'night' : 'day', JSON.stringify(line), 'others on the GPU', busy.join(' '));
  }
} finally { await browser.close(); }
