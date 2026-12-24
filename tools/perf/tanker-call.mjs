#!/usr/bin/env node
// What calling the tanker (F2) costs in the air: late frames in the first five seconds and up to the first contact, against
// the seconds before the call in the same flight, and what the browser did in each late frame (first-minute.mjs explain).
//   node tools/perf/tanker-call.mjs [--map ist] [--spawn IST-AIR-BOGAZ] [--aircraft f16] [--preset low] [--secs 100]
//        [--night] [--extra '&x=y'] [--base url] [--tag name]
import { launch, openGame, sleep, arg, flag, save, BASE } from './lib.mjs';
import { readEvents, explain } from './first-minute.mjs';

const map = arg('--map', 'ist'), spawn = arg('--spawn', { ist: 'IST-AIR-BOGAZ', sf: 'AIR-GGB', tr: 'TR-AIR-ANK' }[map]), aircraft = arg('--aircraft', 'f16'), preset = arg('--preset', 'low');
const secs = Number(arg('--secs', 100)), BEFORE = 10, FIRST = 5, tag = arg('--tag', `tanker-${map}-${aircraft}-${preset}`);
const CATS = ['toplevel', 'gpu', 'gpu.angle', 'viz', 'skia', 'skia.gpu', 'blink.user_timing', 'devtools.timeline', 'v8'];

const { browser, page, log } = await launch({ width: 1920, height: 1080, gl: 'light' });
try {
  const load = await openGame(page, { aircraft, spawn, quality: preset, extra: `&map=${map}&telemetry=0${flag('--night') ? '&night=1' : ''}${arg('--extra', '')}`, base: arg('--base', BASE) });
  await page.waitForFunction(() => { const g = window.__game; return g.refuel && !g.standIn && !g.simHost.resetting; }, null, { timeout: 90000 });
  await sleep(12000);                                   // (what the first seconds of a flight bring is not the tanker's)
  const cdp = await browser.newBrowserCDPSession(), done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: CATS, excludedCategories: ['*'] } });
  await page.evaluate(() => { const now = performance.now(); performance.mark('first-minute', { startTime: now }); });
  await sleep(BEFORE * 1000);
  await page.evaluate(() => {
    const g = window.__game, T = (window.__tanker = { asked: null, there: null, warm: null, near: null, contact: null });
    addEventListener('keydown', (e) => { if (e.code === 'F2') T.asked ??= performance.now(); }, true);
    const look = () => {
      const t = g.refuel?.trip, r = t?.unit.rig, now = performance.now();
      if (t) { T.there ??= now; if (r?.near?.visible || r?.far?.visible) T.warm ??= now; if (t.range < 660) T.near ??= now; if (t.contacts) T.contact ??= now; }
      requestAnimationFrame(look);
    }; look();
  });
  await page.keyboard.press('F2');
  for (const end = Date.now() + secs * 1000; Date.now() < end; await sleep(500)) if (await page.evaluate(() => window.__tanker.contact && performance.now() - window.__tanker.contact > 6000)) break;
  const r = await page.evaluate((B) => { const T = window.__tanker; return { ...T, frames: window.__perf.frames.filter((f) => f.dt > 0 && f.t > T.asked - B * 1000).map((f) => ({ t: f.t, dt: +f.dt.toFixed(1), cpu: +f.cpu.toFixed(1), up: f.upBytes, links: f.linkCount })) }; }, BEFORE);
  await cdp.send('Tracing.end'); const { stream } = await done, events = [];
  await readEvents(async () => { const x = await cdp.send('IO.read', { handle: stream, size: 8 << 20 }); return x.eof && !x.data ? null : (x.base64Encoded ? Buffer.from(x.data, 'base64').toString('utf8') : x.data) || (x.eof ? null : ''); }, (e) => events.push(e));
  await cdp.send('IO.close', { handle: stream }).catch(() => {});
  const part = (a, b) => { const F = r.frames.filter((f) => f.t >= r.asked + a * 1000 && f.t < r.asked + b * 1000), n = (ms) => F.filter((f) => f.dt > ms).length; return { frames: F.length, over25: n(25), over34: n(34), over50: n(50), longest: Math.max(0, ...F.map((f) => f.dt)), links: F.reduce((s, f) => s + (f.links || 0), 0), sent: +(F.reduce((s, f) => s + (f.up || 0), 0) / 1048576).toFixed(1) }; };
  const x = explain(events, r.frames, { late: 25, start: r.asked }), at = (t) => (t === null ? null : Math.round(t - r.asked));
  const out = { load: +load.toFixed(1), at: { there: at(r.there), warm: at(r.warm), near: at(r.near), contact: at(r.contact) }, before: part(-BEFORE, 0), first: part(0, FIRST), rest: part(FIRST, 1e6), late: x.late.map((l) => ({ ...l, t: at(l.t) })), early: x.early, times: r.frames.filter((f) => f.dt > 16).map((f) => [at(f.t), f.dt, f.cpu, f.links]) };
  save(`${tag}.json`, out);
  console.log(`${tag}: tanker @${out.at.there}, göründü @${out.at.warm}, 660 m @${out.at.near}, temas @${out.at.contact} ms`);
  for (const [k, p] of [['önceki 10 sn', out.before], ['ilk 5 sn', out.first], ['sonrası', out.rest]]) console.log(`  ${k}: ${p.frames} kare, >25 ${p.over25}, >34 ${p.over34}, >50 ${p.over50}, en uzun ${p.longest}, program ${p.links}, karta ${p.sent} MB`);
  for (const l of out.late.filter((l) => l.t > 0).sort((a, b) => b.dt - a.dt).slice(0, 12)) { console.log(`  @${l.t} ms ${l.dt} (oyun ${l.cpu}, program ${l.links || 0}, ${((l.up || 0) / 1048576).toFixed(1)} MB)`); for (const w of l.who.slice(0, 3)) console.log(`      ${String(w.busy).padStart(6)}  ${w.thread}: ${w.what.slice(0, 3).join(' | ')}`); }
  if (log.errors.length) console.log('HATA', log.errors.slice(0, 5));
} finally { await browser.close(); }
