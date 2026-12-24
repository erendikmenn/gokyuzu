#!/usr/bin/env node
// The first look into the cockpit after a flight from outside: every long frame of the whole flight, not only of the change itself.
//   node tools/perf/first-cockpit.mjs --arms "live=5405,new=5419|&first=0" --aircraft f16,uh60,a320neo,f22 --rounds 3 --before 60 (seconds outside) --after 10
//        --quality medium --salt 1 --trace f16 [--first 0] [--spawn IST-AIR-BOGAZ] [--extra '&device=integrated'] [--tag name] [--then 300:KeyC,700:KeyT] (keys pressed that many ms after it) [--states] (what the driver sees for the first time, by frame)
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
// --states: what the graphics driver sees for the first time, by frame. A driver makes a pipeline (Metal, Vulkan, Direct3D 12) or a shader for a layout (Direct3D 11)
// at the first draw of a program with these vertices into this kind of target with this blending: here every draw is looked at, and a combination that was not there
// before is written down with the program's name and what was new about it. Costs the page a few microseconds a draw: not for the times of a comparison.
const states = () => {
  const P = WebGL2RenderingContext.prototype, all = window.__states = { list: [], draws: 0 }, info = new WeakMap(), names = new WeakMap(), kinds = new WeakMap(), rows = new WeakMap(), formats = new WeakMap(), G = new WeakMap();
  const of = (gl) => { let s = G.get(gl); if (!s) G.set(gl, s = { prog: null, vao: null, own: new Map(), fb: null, rb: null, view: 0, unit: 0, tex: new Map(), blend: false, a2c: false, bf: '', be: '', mask: 15, seen: new Map(), n: 0, base: { at: new Map(), key: null } }); return s; };
  const hook = (name, f) => { const own = P[name]; P[name] = function (...a) { const r = own.apply(this, a); f(of(this), a, r, this); return r; }; };
  hook('shaderSource', (s, [shader, text]) => { names.set(shader, text.match(/#define SHADER_NAME (\S+)/)?.[1] ?? ''); kinds.set(shader, /pc_fragColor|out .*vec4/.test(text) ? 'f' : 'v'); });
  hook('attachShader', (s, [p, shader]) => { const n = names.get(shader); if (n || !info.has(p)) info.set(p, { id: info.get(p)?.id ?? ++s.n, name: n || info.get(p)?.name || '?' }); });
  hook('useProgram', (s, [p]) => { s.prog = p; });
  const row = (s) => { if (!s.vao) return s.base; let r = rows.get(s.vao); if (!r) rows.set(s.vao, r = { at: new Map(), key: null }); return r; }, at = (s, i) => { const r = row(s); r.key = null; let a = r.at.get(i); if (!a) r.at.set(i, a = { on: false, p: '', d: 0 }); return a; };
  hook('bindVertexArray', (s, [v]) => { s.vao = v; });
  hook('enableVertexAttribArray', (s, [i]) => { at(s, i).on = true; }); hook('disableVertexAttribArray', (s, [i]) => { at(s, i).on = false; });
  hook('vertexAttribPointer', (s, [i, size, type, norm, stride, offset]) => { at(s, i).p = `${size}/${type}/${+!!norm}/${stride}/${stride ? offset % stride : 0}`; });
  hook('vertexAttribIPointer', (s, [i, size, type, stride, offset]) => { at(s, i).p = `i${size}/${type}/${stride}/${stride ? offset % stride : 0}`; });
  hook('vertexAttribDivisor', (s, [i, d]) => { at(s, i).d = d; });
  hook('enable', (s, [c]) => { if (c === 3042) s.blend = true; else if (c === 0x809E) s.a2c = true; }); hook('disable', (s, [c]) => { if (c === 3042) s.blend = false; else if (c === 0x809E) s.a2c = false; });
  for (const n of ['blendFunc', 'blendFuncSeparate']) hook(n, (s, a) => { s.bf = a.join('.'); }); for (const n of ['blendEquation', 'blendEquationSeparate']) hook(n, (s, a) => { s.be = a.join('.'); });
  hook('viewport', (s, [, , w]) => { s.view = w; });
  hook('colorMask', (s, a) => { s.mask = a.reduce((m, x, i) => m | (x ? 1 << i : 0), 0); });
  // targets: the formats and the samples of what hangs on the framebuffer
  hook('bindFramebuffer', (s, [t, fb]) => { if (t !== 0x8CA8) s.fb = fb; });
  hook('bindRenderbuffer', (s, [, rb]) => { s.rb = rb; }); hook('renderbufferStorage', (s, [, f]) => { if (s.rb) formats.set(s.rb, `${f}`); }); hook('renderbufferStorageMultisample', (s, [, n, f]) => { if (s.rb) formats.set(s.rb, `${f}x${n}`); });
  hook('activeTexture', (s, [u]) => { s.unit = u; }); hook('bindTexture', (s, [t, x]) => { s.tex.set(`${s.unit}.${t}`, x); });
  const face = (t) => (t >= 0x8515 && t <= 0x851A ? 0x8513 : t), form = (s, t, f) => { const x = s.tex.get(`${s.unit}.${face(t)}`); if (x) formats.set(x, `${f}`); };
  for (const n of ['texStorage2D', 'texStorage3D']) hook(n, (s, [t, , f]) => form(s, t, f)); for (const n of ['texImage2D', 'texImage3D']) hook(n, (s, [t, level, f]) => { if (!level) form(s, t, f); });
  const hang = (s, where, x) => { if (!s.fb) return; let m = info.get(s.fb); if (!m) info.set(s.fb, m = new Map()); if (x) m.set(where, x); else m.delete(where); };
  hook('framebufferRenderbuffer', (s, [, w, , rb]) => hang(s, w, rb)); hook('framebufferTexture2D', (s, [, w, , x]) => hang(s, w, x)); hook('framebufferTextureLayer', (s, [, w, x]) => hang(s, w, x));
  const target = (s) => (s.fb ? [...(info.get(s.fb) ?? [])].sort((a, b) => a[0] - b[0]).map(([w, x]) => `${w}:${formats.get(x) ?? '?'}`).join('+') || 'empty' : 'canvas');
  const draw = (gl, mode) => {
    const s = of(gl); all.draws++; if (!s.prog) return;
    const r = row(s); if (r.key === null) r.key = [...r.at].filter(([, a]) => a.on).sort((a, b) => a[0] - b[0]).map(([i, a]) => `${i}=${a.p}${a.d ? 'd' : ''}`).join(' ');
    const p = info.get(s.prog), parts = { target: target(s), layout: r.key, blend: s.blend ? `${s.bf}|${s.be}` : '', mask: `${s.mask}${s.a2c ? 'a' : ''}`, shape: mode > 3 ? 't' : mode ? 'l' : 'p' }, key = Object.values(parts).join('\n');
    let had = s.seen.get(p.id); if (!had) s.seen.set(p.id, had = { keys: new Set(), parts: Object.fromEntries(Object.keys(parts).map((k) => [k, new Set()])) });
    if (had.keys.has(key)) return;
    const what = had.keys.size ? Object.keys(parts).filter((k) => !had.parts[k].has(parts[k])).join('+') || 'mixed' : 'program'; had.keys.add(key); for (const k in parts) had.parts[k].add(parts[k]);
    if (all.list.length < 5000) all.list.push({ t: performance.now(), name: p.name, id: p.id, what, target: parts.target, view: s.view });
  };
  for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) { const own = P[n]; P[n] = function (...a) { draw(this, a[0]); return own.apply(this, a); }; }
  const ext = P.getExtension; P.getExtension = function (name) {
    const e = ext.call(this, name); if (e && /multi_draw/i.test(name) && !e.__seen) { e.__seen = true; const gl = this; for (const n of ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL']) { const own = e[n]; if (own) e[n] = function (...a) { draw(gl, a[0]); return own.apply(e, a); }; } }
    return e;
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
    if (process.argv.includes('--states')) await page.addInitScript(states);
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
    const r = await page.evaluate(() => ({ frames: window.__perf.frames.filter((f) => f.dt > 0).map((f) => ({ t: f.t, dt: +f.dt.toFixed(1), cpu: +f.cpu.toFixed(1), up: f.upBytes, links: f.linkCount })), links: (window.__perf.links || []).map((l) => ({ t: Math.round(l.t), name: l.name })), ready: window.__game.readyAt, swap: window.__game.swapInfo || null, gl: window.__game.renderer.getContext().getParameter(37446), salt: window.__salt || null, first: window.__game.firstDraw?.stats || null, states: window.__states || null }));
    let late = [];
    if (trace) {
      await cdp.send('Tracing.end'); const { stream } = await done, events = [];
      await readEvents(async () => { const x = await cdp.send('IO.read', { handle: stream, size: 8 << 20 }); return x.eof && !x.data ? null : (x.base64Encoded ? Buffer.from(x.data, 'base64').toString('utf8') : x.data) || (x.eof ? null : ''); }, (e) => events.push(e));
      late = explain(events, r.frames.filter((f) => f.t >= at.t), { late: 30, start: at.t }).late;
    }
    const part = (from, to) => { const F = r.frames.filter((f) => f.t > from && f.t - f.dt < to), top = F.slice().sort((x, y) => y.dt - x.dt).slice(0, 6); return { frames: F.length, longest: top[0]?.dt ?? null, cpu: top[0]?.cpu ?? null, over33: F.filter((f) => f.dt > 33.4).length, over50: F.filter((f) => f.dt > 50).length, over100: F.filter((f) => f.dt > 100).length, lost: Math.round(F.reduce((s, f) => s + Math.max(0, f.dt - 33.4), 0)), top: top.map((f) => [Math.round(f.t - from), Math.round(f.dt), Math.round(f.cpu), +((f.up || 0) / 1048576).toFixed(1), f.links || 0]), links: r.links.filter((l) => l.t >= from && l.t < to).length }; };
    const row = { n, u, arm: a.name, load: +load.toFixed(2), gl: r.gl, salt: r.salt, quality: at.quality, lazy: at.lazy, press: at, end, arrived: there ? Math.round(there.t - at.t) : null, seen: seen?.ms ?? null, blank: seen?.blank ?? null, swap: r.swap ? +((r.swap.swap - r.ready) / 1000).toFixed(1) : null, early: part(r.ready, r.ready + 3000), outside: part(r.ready + 3000, at.t), change: part(at.t, end.t), late, drawn: r.first, states: r.states?.list.filter((e) => e.t >= at.t),  errors: log.errors.slice(0, 3) };
    out.push(row);
    const say = (p) => `${p.longest} (page ${p.cpu}) >33:${p.over33} >50:${p.over50} >100:${p.over100}`;
    console.log(n, u.padEnd(8), a.name.padEnd(8), `first 3 s ${say(row.early)} | outside ${say(row.outside)} | change ${say(row.change)} cockpit there after ${row.arrived} ms, seen after ${row.seen}${row.blank ? ` with ${row.blank} BLANK displays` : ''} p${row.change.links} d${end.tex - at.tex}/g${end.geo - at.geo}`, row.change.top.map((x) => `+${x[0]}:${x[1]}/${x[2]}/${x[3]}MB/p${x[4]}`).join(' '), log.errors.length ? `ERROR ${log.errors[0].slice(0, 160)}` : '');
    const unseen = (r.first?.log || []).filter((e) => e.t >= at.t), whole = unseen.reduce((m, e) => m + e.ms + (e.wait || 0), 0);
    if (r.first) console.log(`    unseen ${unseen.length} pictures, ${unseen.filter((e) => e.first).length} first uses, ${Math.round(whole)} ms:`, unseen.slice().sort((x, y) => y.ms + (y.wait || 0) - x.ms - (x.wait || 0)).slice(0, 6).map((e) => `+${Math.round(e.t - at.t)}:${e.ms.toFixed(1)}/${e.wait === null ? '-' : Math.round(e.wait)}${e.first ? '*' : ''} ${e.name.slice(0, 28)}`).join(' | '));
    if (r.states) {   // (one line a frame: those it drew unseen in four pixels, and the ones a player waits for)
      const groups = []; for (const e of row.states) { const g = groups.at(-1); if (g && e.t - g.t < 6 && (g.view > 4) === (e.view > 4)) g.list.push(e); else groups.push({ t: e.t, view: e.view, list: [e] }); }
      const seenNow = groups.filter((g) => g.view > 4), n = (L) => L.reduce((m, g) => m + g.list.length, 0); console.log(`    new to the driver: ${n(groups.filter((g) => g.view <= 4))} unseen, ${n(seenNow)} in ${seenNow.length} pictures of the game:`);
      for (const g of seenNow.sort((x, y) => y.list.length - x.list.length).slice(0, 8)) { const f = r.frames.find((x) => x.t >= g.t); console.log(`      +${Math.round(g.t - at.t)} in a frame of ${f?.dt ?? '?'} ms, ${g.list.length}: ${g.list.slice(0, 14).map((e) => `${e.name} (${e.what}) ${e.target}`).join(' | ').slice(0, 900)}`); }
    }
    if (trace) for (const l of late.slice().sort((x, y) => y.dt - x.dt).slice(0, 5)) { console.log('    trace', Math.round(l.t - at.t), Math.round(l.dt)); for (const w of (l.who || []).slice(0, 4)) console.log('       ', w.busy, w.thread, w.what.slice(0, 6).join(' | ').slice(0, 420)); }
  } catch (e) { console.log(n, u, a.name, 'ERROR', e.message.slice(0, 200)); out.push({ n, u, arm: a.name, errors: [e.message.slice(0, 200)] }); }
  await browser.close(); save(`${tag}.json`, out);
}
console.log('\n' + (out.find((o) => o.gl)?.gl || ''));
process.exit(0);
