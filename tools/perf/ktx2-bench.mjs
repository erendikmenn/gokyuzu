#!/usr/bin/env node
// ?tex=ktx2 evaluation (docs/perf/ktx2-inventory.md): GPU memory, load time and texture bytes, baseline vs KTX2, per
// device profile, with A/A rounds in alternating order. Needs the KTX2 copies (tools/textures/encode_ktx2.py) and a
// dev server that serves them (tools/serve.mjs).
//
//   node tools/perf/ktx2-bench.mjs [--base http://localhost:5181/] [--profiles desktop-high,phone-cpu4] [--rounds 2]
//        [--poses sfo-ground,free-downtown] [--page index.html] [--out .cache/perf-ktx2] [--tag name]
//
// Per run: GPU busy % before it (ioreg, appended to <out>/busy.log), the effective CPU throttle (a fixed JS loop timed
// in the page against an unthrottled calibration; a throttled profile whose ratio stays below 60 % of the requested
// rate fails the run instead of silently measuring an unthrottled page), time to the first playable frame, bytes of the
// atlas / ground textures, then per pose: settle on the draw count, GC, the game's GPU meter (src/core/gpu-meter.js on
// WebGL, three's counters on WebGPU), renderer.info, JS heap and the transcoded formats.
import { launch, openGame, attach, setPose, settle, sleep, arg } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PROFILES = {
  'desktop-high': { width: 1920, height: 1080, dpr: 1, quality: 'high', cpu: 1, extra: '' },
  'phone-cpu4': { width: 844, height: 390, dpr: 3, quality: 'auto', cpu: 4, extra: '&device=phone&touch=1', touch: true, mobile: true },
};
const base = arg('--base', 'http://localhost:5181/');
const profiles = arg('--profiles', 'desktop-high,phone-cpu4').split(',');
const rounds = Number(arg('--rounds', 2));
const poses = arg('--poses', 'sfo-ground,free-downtown').split(',');
const pageName = arg('--page', 'index.html');
const out = path.resolve(REPO, arg('--out', '.cache/perf-ktx2'));
const tag = arg('--tag', `ktx2-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}`);
fs.mkdirSync(out, { recursive: true });

function gpuBusy() {
  try { const m = /"Device Utilization %"=(\d+)/.exec(execSync(`ioreg -r -d 1 -c IOAccelerator | grep -o '"Device Utilization %"=[0-9]*'`, { encoding: 'utf8' })); return m ? Number(m[1]) : null; } catch { return null; }
}
const LOOP = () => { const t0 = performance.now(); let x = 0; for (let i = 0; i < 2e7; i++) x = (x + i * 7) % 1000003; return { ms: performance.now() - t0, x }; };
async function loopMs(page) { const r = []; for (let k = 0; k < 3; k++) r.push((await page.evaluate(LOOP)).ms); return r.sort((a, b) => a - b)[1]; }

async function calibrate() {
  const { browser, page } = await launch({ width: 400, height: 300 });
  try { await page.goto(`${base}build.json`); return await loopMs(page); } finally { await browser.close(); }
}

const TEX_RE = /city\/atlas\/|city\/packs\/atlas_|airports\/tex\/|airport-ground-1024\/|ktx2-manifest|\.ktx2/;
async function run(profile, mode, cal) {
  const P = PROFILES[profile];
  const busy = gpuBusy();
  fs.appendFileSync(path.join(out, 'busy.log'), `${new Date().toISOString()} ${tag} ${profile} ${mode} gpuBusy=${busy}\n`);
  const { browser, page, cdp, log } = await launch({ width: P.width, height: P.height, dpr: P.dpr, hasTouch: P.touch, isMobile: P.mobile, cpuThrottle: P.cpu, extraArgs: ['--js-flags=--expose-gc'] });
  const res = { profile, mode, gpuBusyBefore: busy, poses: {} };
  page.on('crash', () => { res.crashed = true; });
  // (the default resource timing buffer holds 250 entries: the texture requests of a long session fell out of it)
  await page.addInitScript(() => { try { performance.setResourceTimingBufferSize(100000); } catch { /* ignore */ } });
  try {
    // effective throttle, measured on the game page before it loads anything heavy
    await page.goto(`${base}build.json`);
    if (P.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });   // (again: per document in some Chromium builds)
    res.throttle = +((await loopMs(page)) / cal).toFixed(2);
    if (P.cpu > 1 && res.throttle < 0.6 * P.cpu) throw new Error(`CPU throttle not in effect: ${res.throttle}× measured, ${P.cpu}× requested`);
    const extra = `${P.extra}&telemetry=0${mode === 'ktx2' ? '&tex=ktx2' : ''}`;
    res.openS = await openGame(page, { quality: P.quality, pr: 1, extra, base, pageName, timeout: 300000 });
    res.readyMs = await page.evaluate(() => Math.round(window.__game.readyAt));
    await attach(page);   // per-frame draw counts for settle()
    res.throttleAfter = +((await loopMs(page)) / cal).toFixed(2);
    if (P.cpu > 1 && res.throttleAfter < 0.6 * P.cpu) throw new Error(`CPU throttle lost after navigation: ${res.throttleAfter}×`);
    for (const pose of poses) {
      await setPose(page, pose);
      const st = await settle(page, { minMs: 5000, maxMs: 60000, quietMs: 2500, drawsMs: 2000 });
      await page.evaluate(() => window.gc && window.gc());
      await sleep(500);
      res.poses[pose] = {
        settled: st.idle, settleMs: st.ms, draws: st.stats && st.stats.draws && st.stats.draws.median, gpuBusy: gpuBusy(),
        ...(await page.evaluate(() => {
          const g = window.__game, m = g.gpu && g.gpu.memory ? g.gpu.memory() : {};
          const fmts = {};
          g.scene.traverse((o) => { for (const mat of [].concat(o.material || [])) for (const t of [mat.map, mat.normalMap, ...Object.values((mat.userData && mat.userData.uniforms) || {}).map((u) => u && u.value)]) if (t && t.userData && t.userData.ktx2) fmts[t.userData.ktx2.url.split('/').slice(-2).join('/')] = { format: t.format, transcodeMs: t.userData.ktx2.transcodeMs }; });
          return { gpuMB: m.gpu, texMB: m.tex, bufMB: m.buf, heapMB: m.heap, info: g.renderer.info.memory.textures, ktx2: fmts };
        })),
      };
    }
    res.texBytes = await page.evaluate((re) => performance.getEntriesByType('resource').filter((e) => new RegExp(re).test(e.name)).reduce((s, e) => s + (e.encodedBodySize || e.transferSize || 0), 0), TEX_RE.source);
    res.errors = log.errors.slice(0, 10);
    res.warnings = log.warnings.filter((w) => /ktx2|KTX2|texture|Texture/.test(w)).slice(0, 10);
  } catch (e) {
    res.failed = e.message;
    res.consoleTail = log.console.slice(-15);
  } finally {
    await browser.close();
  }
  return res;
}

const cal = await calibrate();
console.log(`calibration loop ${cal.toFixed(1)} ms; base ${base}; page ${pageName}`);
const all = { tag, base, pageName, cal, date: new Date().toISOString(), runs: [] };
for (let r = 0; r < rounds; r++) {
  for (const profile of profiles) {
    const order = r % 2 ? ['ktx2', 'base'] : ['base', 'ktx2'];   // alternate to spread drift
    for (const mode of order) {
      const res = await run(profile, mode, cal);
      res.round = r;
      all.runs.push(res);
      const p = Object.entries(res.poses).map(([k, v]) => `${k}: gpu ${v.gpuMB} tex ${v.texMB} heap ${v.heapMB} draws ${v.draws} busy ${v.gpuBusy}%`).join(' | ');
      console.log(`r${r} ${profile} ${mode}: ${res.failed ? 'FAILED ' + res.failed : `throttle ${res.throttle}/${res.throttleAfter}x ready ${res.readyMs} ms tex ${(res.texBytes / 1048576).toFixed(2)} MB busy ${res.gpuBusyBefore}% | ${p}`}`);
      fs.writeFileSync(path.join(out, `${tag}.json`), JSON.stringify(all, null, 1));
    }
  }
}
console.log('written', path.relative(REPO, path.join(out, `${tag}.json`)));
