#!/usr/bin/env node
// What the player of a weak card gets over minutes: rate, resolution and the 30 fps lock second by second, as the game chooses them (no pinned
// resolution, no ?fps=). The aircraft flies rounds over the city, so that the scene gets heavier and lighter. Versions in turn, ABBA.
//   node tools/perf/pace-watch.mjs --bases a=http://localhost:5317/,b=http://localhost:5331/ [--presets medium,high] [--maps ist,sf] [--cams chase,cockpit]
//        [--rounds 2] [--secs 120] [--size 1920x1080] [--extra '&x=y'] [--aircraft f16]
//   node tools/perf/pace-watch.mjs --menu 1 --bases …: how often the browser calls back in the menu (the pacer learns the display's rate there)
// One line per flight and the table at the end; every second in <PERF_OUT>/pace-watch.jsonl.
import fs from 'node:fs';
import path from 'node:path';
import { launch, openGame, sleep, arg, OUT } from './lib.mjs';

const list = (n, d) => arg(n, d).split(','), bases = list('--bases', 'a=http://localhost:5195/').map((x) => x.split(/=(.*)/s)), secs = +arg('--secs', 120), rounds = +arg('--rounds', 2), [width, height] = arg('--size', '1920x1080').split('x').map(Number);
const AT = { ist: ['IST-AIR-BOGAZ', 975, 2817, 300], sf: ['AIR-CITY', -1800, -16500, 300] }, rows = [];
fs.mkdirSync(OUT, { recursive: true });
if (arg('--menu', '')) {
  for (const [name, base] of bases) for (const quality of list('--presets', 'low,medium,high')) {
    const { browser, page } = await launch({ width, height, gl: 'off' });
    try {
      await page.goto(`${base}index.html?telemetry=0&quality=${quality}`, { waitUntil: 'load' }); await sleep(4000);
      const r = await page.evaluate(() => new Promise((done) => { const a = []; let last = 0; const f = (t) => { if (last) a.push(t - last); last = t; a.length < 400 ? requestAnimationFrame(f) : (a.sort((x, y) => x - y), done({ p5: +a[20].toFixed(1), p25: +a[100].toFixed(1), p50: +a[200].toFixed(1), p95: +a[380].toFixed(1) })); }; requestAnimationFrame(f); }));
      const row = { menu: 1, name, quality, size: `${width}x${height}`, ...r }; console.log(JSON.stringify(row)); fs.appendFileSync(path.join(OUT, 'pace-watch.jsonl'), JSON.stringify(row) + '\n');
    } catch (e) { console.log(`menu ${name} ${quality}: ${e.message.split('\n')[0]}`); }
    await browser.close();
  }
  process.exit(0);
}
const share = (s, f) => Math.round(100 * s.filter(f).length / Math.max(1, s.length));
for (const map of list('--maps', 'ist,sf')) for (const preset of list('--presets', 'medium,high')) for (const cam of list('--cams', 'chase')) for (let r = 0; r < rounds; r++) for (const [name, base] of r % 2 ? [...bases].reverse() : bases) {
  const { browser, page, log } = await launch({ width, height, gl: 'off' });
  try {
    await openGame(page, { spawn: AT[map][0], quality: preset, pr: null, aircraft: arg('--aircraft', 'f16'), extra: `&map=${map}&telemetry=0${arg('--extra', '')}`, base });
    await page.evaluate(({ x, z, alt, cam }) => {
      const g = window.__game, f = g.flight, w = g.world, R = 2500; let s = 0;
      f.reset({ x: x + R, z, heading: 0, altitude: alt, speed: 130 }, w); g.cameraRig.setMode(cam); g.cameraRig.reset?.();
      const Q = f.quaternion.constructor, V = f.position.constructor, up = new V(0, 1, 0), ax = new V(0, 0, 1), q = new Q();
      f.step = (dt) => { s += 130 * dt; const a = s / R; f.position.set(x + R * Math.cos(a), alt, z - R * Math.sin(a)); f.quaternion.setFromAxisAngle(up, a).multiply(q.setFromAxisAngle(ax, 0.6)); f.velocity.set(-130 * Math.sin(a), 0, -130 * Math.cos(a)); };
      const S = window.__pace = []; let n = 0, from = performance.now(), last = from, long = 0, calls = g.renderer.info.render.frame;
      const look = () => { const t = performance.now(), fr = g.renderer.info.render.frame; if (fr !== calls) { calls = fr; n++; long = Math.max(long, t - last); last = t; }
        if (t - from >= 1000) { S.push([+(1000 * n / (t - from)).toFixed(1), +g.renderer.getPixelRatio().toFixed(2), g.pacing.locked30 ? 1 : 0, +(g.card ? g.card.ms : 0).toFixed(1), +long.toFixed(0), g.pacing.cap, g.lighter ? 1 : 0]); n = 0; from = t; long = 0; } requestAnimationFrame(look); };
      requestAnimationFrame(look);
    }, { x: AT[map][1], z: AT[map][2], alt: AT[map][3], cam });
    await sleep(secs * 1000);
    const S = await page.evaluate(() => window.__pace), s = S.slice(8);   // (the first seconds stream and compile: the game does not judge them either)
    const row = { map, preset, cam, name, round: r + 1, fps: +(s.reduce((a, x) => a + x[0], 0) / s.length).toFixed(1), over57: share(s, (x) => x[0] >= 57), over45: share(s, (x) => x[0] >= 45), under27: share(s, (x) => x[0] < 27), locked: share(s, (x) => x[2]), pr: +(s.reduce((a, x) => a + x[1], 0) / s.length).toFixed(2),
      changes: s.filter((x, i) => i && x[1] !== s[i - 1][1]).length, locks: s.filter((x, i) => i && x[2] && !s[i - 1][2]).length, lighter: share(s, (x) => x[6]), long: s.filter((x) => x[4] > 100).length, errors: log.errors.length };
    rows.push(row); console.log(JSON.stringify(row)); fs.appendFileSync(path.join(OUT, 'pace-watch.jsonl'), JSON.stringify({ ...row, S }) + '\n');
  } catch (e) { console.log(`${map} ${preset} ${cam} ${name}: ${e.message.split('\n')[0]}`); }
  await browser.close();
}
const keys = [...new Set(rows.map((r) => `${r.map} ${r.preset} ${r.cam}`))], mean = (a, k) => (a.length ? (a.reduce((s, r) => s + r[k], 0) / a.length).toFixed(k === 'pr' ? 2 : 0) : '-');
for (const k of keys) for (const [name] of bases) { const a = rows.filter((r) => `${r.map} ${r.preset} ${r.cam}` === k && r.name === name); console.log(`${k.padEnd(22)} ${name.padEnd(10)} n${a.length}  mean ${mean(a, 'fps')} fps  57+ ${mean(a, 'over57')} %  45+ ${mean(a, 'over45')} %  <27 ${mean(a, 'under27')} %  locked ${mean(a, 'locked')} %  resolution ${mean(a, 'pr')} (${mean(a, 'changes')} changes)  lighter ${mean(a, 'lighter')} %`); }
