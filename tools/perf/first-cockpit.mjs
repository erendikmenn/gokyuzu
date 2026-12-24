#!/usr/bin/env node
// The first look into the cockpit after a flight from outside: every long frame of the whole flight, not only of the change itself.
//   node tools/perf/first-cockpit.mjs --arms "live=5405,new=5419|&first=0" --aircraft f16,uh60,a320neo,f22 --rounds 3 --before 60 (seconds outside) --after 10
//        --quality medium --salt 1 --trace f16 [--first 0] [--spawn IST-AIR-BOGAZ] [--extra '&device=integrated'] [--tag name] [--then 300:KeyC,700:KeyT] (keys pressed that many ms after it)
// An arm is name=port or name=address, and what its address ends in. On a Mac PERF_CHROME=1 flies in the installed Chrome with a window (lib.mjs).
// Each flight in a fresh browser; the arms change order every round. --salt: every flight's shader texts carry a number of their own (two thousandths of
// brightness at most), so that neither the browser nor the graphics driver knows them from a flight before: what a player's first visit pays. 0: as they are.
// `unseen`: the pictures the game drew ahead of the one that shows it (src/core/first-draw.js), longest first: +ms after the key : on the page / until the card was through, * first use of a program, the part.
import { launch, openGame, sleep, arg, save } from './lib.mjs';
import { readEvents, explain } from './first-minute.mjs';
const arms = arg('--arms', '').split(',').map((s) => { const i = s.indexOf('='), [port, extra = ''] = s.slice(i + 1).split('|'); return { name: s.slice(0, i), base: /^\d+$/.test(port) ? `http://localhost:${port}/` : port, extra }; });
const planes = arg('--aircraft', 'f16,uh60,a320neo,f22').split(','), N = Number(arg('--rounds', '1')), first = Number(arg('--first', '0')), BEFORE = Number(arg('--before', '60')), AFTER = Number(arg('--after', '10')), SALT = arg('--salt', '1') !== '0', TRACE = arg('--trace', '').split(','), tag = arg('--tag', 'first-cockpit'), THEN = arg('--then', '').split(',').filter(Boolean).map((x) => x.split(':')), out = [];
const CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'gpu', 'disabled-by-default-gpu.service', 'disabled-by-default-gpu.angle', 'viz', 'blink.user_timing', 'v8', 'blink', '__metadata'];
const salt = (n) => {
  const s = (1 + n / 1048576).toFixed(12), P = WebGL2RenderingContext.prototype, own = P.shaderSource, make = P.createShader, kind = new WeakMap(); window.__salt = { n, s, texts: 0 };
  P.createShader = function (type) { const x = make.call(this, type); if (x) kind.set(x, type); return x; };   // (asking the shader itself what it is makes the page wait for the graphics process)
  P.shaderSource = function (shader, text) {
    const i = text.lastIndexOf('}'), vertex = kind.get(shader) === this.VERTEX_SHADER;
    if (i > 0 && (vertex ? /gl_Position/ : /pc_fragColor/).test(text)) { text = `${text.slice(0, i)}\n${vertex ? 'gl_Position' : 'pc_fragColor.rgb'} *= ${s};\n${text.slice(i)}`; window.__salt.texts++; }
    return own.call(this, shader, text);
  };
};
const state = (page) => page.evaluate(() => { const g = window.__game, i = g.renderer.info; return { t: performance.now(), mode: g.cameraRig?.mode ?? null, tex: i.memory.textures, geo: i.memory.geometries, prog: i.programs?.length ?? 0, stand: !!g.standIn, up: !!g.upgrade, deck: !!g.rig?.cockpitReady, lazy: !!g.quality?.lazyCockpit, agl: Math.round(g.view?.agl ?? -1), paused: !!g.paused, quality: g.quality?.id || g.quality?.name }; });
// in the page, from the key on: when the first picture with the cockpit in it has gone out (the frame after the one that drew it), and how many of its displays were still blank in it
const watch = () => {
  const from = performance.now(), root = () => { let o = window.__game.rig?.cockpitReady ? window.__game.rig.object.getObjectByName('interior') : null; if (!o) return false; for (; o; o = o.parent) if (!o.visible) return false; return window.__game.cameraRig.view === 'cockpit'; };
  let blank = null; window.__seen = null;
  const look = () => {
    if (blank !== null) { window.__seen = { ms: Math.round(performance.now() - from), blank }; return; }
    if (root()) blank = (window.__game.displays || []).filter((d) => !d.display.draws || d.display.enabled === false).length;
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
let no = Math.floor(Date.now() / 1000) % 1500;
for (let n = first; n < first + N; n++) for (const u of planes) for (const a of n % 2 ? [...arms].reverse() : arms) {
  const { browser, page, log } = await launch({ width: 1366, height: 768, gl: 'light', settings: { assist: true, assistChosen: true } }), trace = TRACE.includes(u) && n === first;
  try {
    if (SALT) await page.addInitScript(salt, no = (no % 1900) + 1);
    const load = await openGame(page, { aircraft: u, spawn: arg('--spawn', 'IST-AIR-BOGAZ'), quality: arg('--quality', 'medium'), base: a.base, extra: `&map=ist&telemetry=0${arg('--extra', '')}${a.extra}` });
    await sleep(BEFORE * 1000);
    let cdp, done;
    if (trace) {
      cdp = await browser.newBrowserCDPSession(); done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
      await cdp.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: CATS, excludedCategories: ['*'] } });
      await page.evaluate(() => { performance.mark('first-minute', { startTime: performance.now() }); }); await sleep(1500);
    }
    const at = await state(page);
    await page.evaluate(watch); await page.keyboard.press('KeyT'); const pressed = Date.now();
    for (const [ms, key] of THEN) { await sleep(Math.max(0, ms - (Date.now() - pressed))); await page.keyboard.press(key); }
    const there = await page.waitForFunction(() => window.__game.rig?.cockpitReady && window.__game.cameraRig.view === 'cockpit', null, { timeout: 20000 }).then(() => state(page), () => null);
    await sleep(AFTER * 1000);
    const end = await state(page), seen = await page.evaluate(() => window.__seen);
    const r = await page.evaluate(() => ({ frames: window.__perf.frames.filter((f) => f.dt > 0).map((f) => ({ t: f.t, dt: +f.dt.toFixed(1), cpu: +f.cpu.toFixed(1), up: f.upBytes, links: f.linkCount })), links: (window.__perf.links || []).map((l) => ({ t: Math.round(l.t), name: l.name })), ready: window.__game.readyAt, swap: window.__game.swapInfo || null, gl: window.__game.renderer.getContext().getParameter(37446), salt: window.__salt || null, first: window.__game.firstDraw?.stats || null }));
    let late = [];
    if (trace) {
      await cdp.send('Tracing.end'); const { stream } = await done, events = [];
      await readEvents(async () => { const x = await cdp.send('IO.read', { handle: stream, size: 8 << 20 }); return x.eof && !x.data ? null : (x.base64Encoded ? Buffer.from(x.data, 'base64').toString('utf8') : x.data) || (x.eof ? null : ''); }, (e) => events.push(e));
      late = explain(events, r.frames.filter((f) => f.t >= at.t), { late: 30, start: at.t }).late;
    }
    const part = (from, to) => { const F = r.frames.filter((f) => f.t > from && f.t - f.dt < to), top = F.slice().sort((x, y) => y.dt - x.dt).slice(0, 6); return { frames: F.length, longest: top[0]?.dt ?? null, cpu: top[0]?.cpu ?? null, over33: F.filter((f) => f.dt > 33.4).length, over50: F.filter((f) => f.dt > 50).length, over100: F.filter((f) => f.dt > 100).length, lost: Math.round(F.reduce((s, f) => s + Math.max(0, f.dt - 33.4), 0)), top: top.map((f) => [Math.round(f.t - from), Math.round(f.dt), Math.round(f.cpu), +((f.up || 0) / 1048576).toFixed(1), f.links || 0]), links: r.links.filter((l) => l.t >= from && l.t < to).length }; };
    const row = { n, u, arm: a.name, load: +load.toFixed(2), gl: r.gl, salt: r.salt, quality: at.quality, lazy: at.lazy, press: at, end, arrived: there ? Math.round(there.t - at.t) : null, seen: seen?.ms ?? null, blank: seen?.blank ?? null, swap: r.swap ? +((r.swap.swap - r.ready) / 1000).toFixed(1) : null, early: part(r.ready, r.ready + 3000), outside: part(r.ready + 3000, at.t), change: part(at.t, end.t), late, drawn: r.first,  errors: log.errors.slice(0, 3) };
    out.push(row);
    const say = (p) => `${p.longest} (page ${p.cpu}) >33:${p.over33} >50:${p.over50} >100:${p.over100}`;
    console.log(n, u.padEnd(8), a.name.padEnd(8), `first 3 s ${say(row.early)} | outside ${say(row.outside)} | change ${say(row.change)} cockpit there after ${row.arrived} ms, seen after ${row.seen}${row.blank ? ` with ${row.blank} BLANK displays` : ''} p${row.change.links} d${end.tex - at.tex}/g${end.geo - at.geo}`, row.change.top.map((x) => `+${x[0]}:${x[1]}/${x[2]}/${x[3]}MB/p${x[4]}`).join(' '), log.errors.length ? `ERROR ${log.errors[0].slice(0, 160)}` : '');
    const unseen = (r.first?.log || []).filter((e) => e.t >= at.t), whole = unseen.reduce((m, e) => m + e.ms + (e.wait || 0), 0);
    if (r.first) console.log(`    unseen ${unseen.length} pictures, ${unseen.filter((e) => e.first).length} first uses, ${Math.round(whole)} ms:`, unseen.slice().sort((x, y) => y.ms + (y.wait || 0) - x.ms - (x.wait || 0)).slice(0, 6).map((e) => `+${Math.round(e.t - at.t)}:${e.ms.toFixed(1)}/${e.wait === null ? '-' : Math.round(e.wait)}${e.first ? '*' : ''} ${e.name.slice(0, 28)}`).join(' | '));
    if (trace) for (const l of late.slice().sort((x, y) => y.dt - x.dt).slice(0, 5)) { console.log('    trace', Math.round(l.t - at.t), Math.round(l.dt)); for (const w of (l.who || []).slice(0, 4)) console.log('       ', w.busy, w.thread, w.what.slice(0, 6).join(' | ').slice(0, 420)); }
  } catch (e) { console.log(n, u, a.name, 'ERROR', e.message.slice(0, 200)); out.push({ n, u, arm: a.name, errors: [e.message.slice(0, 200)] }); }
  await browser.close(); save(`${tag}.json`, out);
}
console.log('\n' + (out.find((o) => o.gl)?.gl || ''));
process.exit(0);
