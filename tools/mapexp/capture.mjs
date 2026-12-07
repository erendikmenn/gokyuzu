#!/usr/bin/env node
// İstanbul map comparison: fixed poses per test region (300 / 1000 / 3000 m outside camera + cockpit), the same frozen
// time / sun for every variant, screenshots + per-pose cost (tools/perf probe: CPU / GPU timer query / draw calls / GPU
// memory) + bytes downloaded before the first frame and during the pose tour.
//
// usage: PERF_BASE=http://localhost:5197/ node tools/mapexp/capture.mjs --variant a|b|c|d|e [--profile desktop|phone]
//          [--regions sultanahmet,galata,ortakoy,ltfm] [--shots 150,300,1000,3000,cockpit] (150: low-altitude view, G3 runs) [--out .cache/mapexp/run]
//          [--ms 3000] [--no-measure]
import { launch, openGame, attach, setPose, settle, measure, sleep, arg, flag, POSES } from '../perf/lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

const variant = arg('--variant', 'a');
const profile = arg('--profile', 'desktop');
const regions = arg('--regions', 'sultanahmet,galata,ortakoy,ltfm').split(',');
const shots = arg('--shots', '300,1000,3000,cockpit').split(',');
const out = path.resolve(arg('--out', '.cache/mapexp/run'), profile, arg('--tag', variant));   // --tag a2: a repeat (noise floor)
const ms = Number(arg('--ms', 3000));
fs.mkdirSync(out, { recursive: true });

// target point (local m), view direction FROM the target toward the camera (unit-ish), ground height at the target
export const REGIONS = {
  sultanahmet: { t: [420, 2050], from: [0.45, 0.89], h: 35, label: 'Tarihi Yarımada / Sultanahmet' },
  galata: { t: [80, 480], from: [0.25, 0.97], h: 20, label: 'Galata – Karaköy – Haliç ağzı' },
  ortakoy: { t: [4650, -2380], from: [-0.62, 0.78], h: 5, label: 'Ortaköy / 15 Temmuz Köprüsü' },
  ltfm: { t: [-21450, -25795], from: [0.0, 1.0], h: 99, label: 'LTFM 35L son yaklaşma' },
};
const DIST = { 150: [150, 350, 55], 300: [300, 650, 55], 1000: [1000, 1800, 55], 3000: [3000, 4800, 55] };   // alt above target, horizontal dist, fov
function poseFor(r, s) {
  const R = REGIONS[r];
  const [tx, tz] = R.t, [fx, fz] = R.from;
  const n = Math.hypot(fx, fz), ux = fx / n, uz = fz / n;
  if (s === 'cockpit') {
    // aircraft 2 km out (LTFM: 2.5 km on a 3° final), flying toward the target, level
    // the target ~4° below the horizon: visible over the A320 glareshield (8° hid it)
    const d = r === 'ltfm' ? 2500 : 2000, alt = r === 'ltfm' ? 99 + 2500 * Math.tan(3 * Math.PI / 180) + 4 : R.h + 150;
    const x = tx + ux * d, z = tz + uz * d;
    const hdg = (Math.atan2(-ux, uz) * 180 / Math.PI + 360) % 360;   // heading toward the target: dir (sin h, -cos h) = -u
    return { map: 'ist', ac: { x, z, alt, hdg }, cam: 'cockpit', label: `${R.label}, kokpit` };
  }
  const [alt, dist, fov] = DIST[s];
  return {
    map: 'ist', ac: { x: 30000, z: 20000, alt: 3000, hdg: 0 },
    free: { pos: [tx + ux * dist, R.h + alt, tz + uz * dist], look: [tx, R.h, tz], fov }, label: `${R.label}, ${s} m`,
  };
}

const phone = profile === 'phone';
// phones fly in landscape (portrait shows the 'turn the phone' gate and pauses the game)
const size = phone ? [915, 412] : [1920, 1080];
const { browser, page, log, cdp } = await launch({ width: size[0], height: size[1], dpr: phone ? 2 : 1, gl: 'mem', clock: 'virtual', hasTouch: phone, isMobile: phone });
// bytes on the wire (CDP: every response incl. range requests and workers' fetches)
const net = { bytes: 0, exp: 0, google: 0, slice: 0, sliceN: 0, url: new Map() };   // slice: map v2 L8 slice tiles (g0s/g2s)
await cdp.send('Network.enable');
cdp.on('Network.responseReceived', (e) => net.url.set(e.requestId, e.response.url));
cdp.on('Network.loadingFinished', (e) => { net.bytes += e.encodedDataLength; const u = net.url.get(e.requestId) || ''; if (/\/_exp\//.test(u)) net.exp += e.encodedDataLength; if (/googleapis\.com\//.test(u)) net.google += e.encodedDataLength; if (/\/v2\/l8\/g\d\/\d+_\d+\./.test(u)) { net.slice += e.encodedDataLength; net.sliceN++; } net.url.delete(e.requestId); });
// the default resource-timing buffer (250 entries) fills before the first frame: byte counts need every entry
await page.addInitScript(() => performance.setResourceTimingBufferSize(100000));
// G3 (Google Photorealistic 3D Tiles): the API key comes from $GOOGLE_MAPS_KEY or the gitignored .local/google-maps-key.txt
// and goes straight into the page; it is never printed, and every logged line is redacted (redactSecrets) before it is
// written to result.json
const redactSecrets = (x) => String(x).replace(/([?&](key|session)=)[^&\s"']+/gi, '$1…');
if (variant === 'g3') {
  let key = process.env.GOOGLE_MAPS_KEY || '';
  if (!key && fs.existsSync('.local/google-maps-key.txt')) key = fs.readFileSync('.local/google-maps-key.txt', 'utf8').trim();
  if (key) await page.addInitScript((k) => { window.__G3_KEY = k; }, key);
  else console.log('g3: no API key ($GOOGLE_MAPS_KEY or .local/google-maps-key.txt): the run shows an empty world');
}
const extra = `&map=ist&telemetry=0${variant !== 'a' ? `&mapexp=${variant}` : ''}${phone ? '&device=phone&touch=1' : ''}${arg('--qs', '')}`;   // --qs '&slicefmt=etc1s'
const t0 = Date.now();
const loadS = await openGame(page, { aircraft: 'a320neo', spawn: 'IST-AIR-HALIC', quality: phone ? 'low' : 'high', extra });
// overlays load in the background (terrain.js): wait for them so every shot shows the variant (Fable review)
if (variant === 'g3') await page.waitForFunction(() => window.__g3 && window.__g3.rootLoaded, null, { timeout: 90000, polling: 200 }).catch(() => console.log('g3 root tileset not loaded'));
else if (variant !== 'a') await page.waitForFunction((g) => window.__mapexpReady && (!g || window.__mapexpV2), /^g\d/.test(variant),  { timeout: 90000, polling: 200 }).catch(() => console.log('mapexp overlays not ready'));
const startBytes = { mb: +(net.bytes / 1e6).toFixed(2), expMb: +(net.exp / 1e6).toFixed(2), googleMb: +(net.google / 1e6).toFixed(2) };   // until the first playable frame (+ ≤ 100 ms polling)
await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
await attach(page, { gpu: true, subs: true });
const res = { variant, profile, size, loadS, startBytes, poses: {}, errors: [] };
const tourStart = { bytes: net.bytes, t: Date.now() };
for (const r of regions) for (const s of shots) {
  const name = `${r}-${s}`;
  POSES[name] = poseFor(r, s);
  await page.evaluate(() => window.__perf.freeze(false));
  await setPose(page, name);
  const g0 = net.google;
  const st = await settle(page, { minMs: 5000, maxMs: 45000, quietMs: 2500 });
  // G3 streams after the frame settles: wait until the tiles renderer has nothing queued (or 60 s)
  const g3 = variant === 'g3' ? await page.waitForFunction(() => window.__g3 && window.__g3.idle(), null, { timeout: 60000, polling: 250 }).then(() => true, () => false) : null;
  let m = null;
  if (!flag('--no-measure')) {
    await sleep(400);
    m = await measure(page, ms);
  }
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 30 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  await page.evaluate(() => {
    window.__perf.freeze(true);
    const w = window.__game.world, T = 1000;
    if (w.terrain && w.terrain.shared && w.terrain.shared.uTime) w.terrain.shared.uTime.value = T;
    const e = w.environment;
    if (e && e.skyUniforms && e.skyUniforms.uTime) e.update(T - e.skyUniforms.uTime.value, window.__game.camera);
  });
  await sleep(1000);
  await page.screenshot({ path: `${out}/${name}.png` });
  const q = await page.evaluate(() => ({ quality: window.__game.quality && window.__game.quality.id, gpuMB: window.__perf.gpuBytes ? Math.round((window.__perf.gpuBytes().tex + window.__perf.gpuBytes().buf) / 1048576) : null, texMB: window.__perf.gpuBytes ? Math.round(window.__perf.gpuBytes().tex / 1048576) : null }));
  res.poses[name] = {
    settled: st.idle, settleMs: st.ms, ...q, ...(variant === 'g3' ? { g3Idle: g3, googleMb: +((net.google - g0) / 1e6).toFixed(2), g3: await page.evaluate(() => window.__g3 && { ...window.__g3.stats }) } : {}),
    ...(m ? { cpuMs: m.cpuMs.mean, cpuP95: m.cpuMs.p95, gpuMs: m.gpuMs && m.gpuMs.mean, gpuP10: m.gpuMs && m.gpuMs.p10, renderMs: m.subMean.render, calls: m.info.calls, tris: m.info.triangles, programs: m.info.programs, fps: m.fps } : {}),
  };
  console.log(`${profile}/${variant} ${name}: settled ${st.idle} ${st.ms} ms | cpu ${m?.cpuMs.mean} gpu ${m?.gpuMs?.mean} calls ${m?.info.calls} | gpu mem ${q.gpuMB} MB`);
}
const tour = { mb: +((net.bytes - tourStart.bytes) / 1e6).toFixed(2), s: Math.round((Date.now() - tourStart.t) / 1000) };
res.tour = { ...tour, mbPerMin: +(tour.mb / (tour.s / 60)).toFixed(2) };
res.expTotalMb = +(net.exp / 1e6).toFixed(2);
res.googleTotalMb = +(net.google / 1e6).toFixed(2);
res.errors = log.errors.slice(0, 20).map(redactSecrets);
res.mapexpLog = log.console.filter((l) => /mapexp/.test(l)).slice(0, 10).map(redactSecrets);
if (net.sliceN) res.slice = { n: net.sliceN, mb: +(net.slice / 1e6).toFixed(2) };
fs.writeFileSync(`${out}/result.json`, JSON.stringify(res, null, 1));
console.log(`slice ${net.sliceN} files ${(net.slice / 1e6).toFixed(2)} MB`);
console.log(`start ${startBytes.mb} MB (exp ${startBytes.expMb}) | tour ${tour.mb} MB / ${tour.s} s | errors ${log.errors.length}`);
if (log.errors.length) console.log(log.errors.slice(0, 5).map(redactSecrets).join('\n'));
await browser.close();
console.log('saved', out, ((Date.now() - t0) / 1000).toFixed(0), 's');
