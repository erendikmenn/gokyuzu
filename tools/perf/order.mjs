#!/usr/bin/env node
// How many pixels does the card work out for one frame, given the order the parts are drawn in? Every opaque part is drawn in the game's own
// order with its own vertex shader, depth tested and written, and adds 1 to the pixels it wins: with an early depth test (no gl_FragDepth)
// that is what the fragment shaders cost. No timing, so it may run on the processor alone (default: SwiftShader) while a card is measured elsewhere.
//   node tools/perf/order.mjs [--base http://localhost:5320/] [--places sf_merkez,ist_eminonu] [--cams chase,cockpit] [--quality low] [--size 960x540] [--gpu] [--list] [--inside] [--same [--shots <dir>] [--broken]]
// --same: the picture itself, before and after the change of order, compared pixel by pixel from one state of the game (--broken: with the ground
// painted over everything, to see that a difference is noticed).
// Orders: now = as the game draws; aircraft = the player's aircraft first; ground = also ground and sky after the other opaque parts (parts that
// write no depth stay behind them). floor = the pixels that can be seen at the end (no order can do with less).
import { launch, openGame, settle, holdAt, arg, flag, sleep } from './lib.mjs';
import fs from 'node:fs';
// (survey-plans.mjs is a command, not a module: its table of places is read from the text)
const PLACES = (0, eval)('(' + /export const PLACES = (\{[\s\S]*?\n\});/.exec(fs.readFileSync(new URL('./survey-plans.mjs', import.meta.url), 'utf8'))[1] + ')');
for (const a of (arg('--at', '') || '').split(';').filter(Boolean)) { const [id, map, spawn, x, z, agl, hdg] = a.split(','); PLACES[id] = { map, spawn, x: +x, z: +z, ...(agl === '' ? {} : { agl: +agl }), hdg: +hdg }; }   // --at 'name,map,spawn,x,z,metres above ground (empty: standing),heading;…'
const [width, height] = arg('--size', '960x540').split('x').map(Number), quality = arg('--quality', 'low'), aircraft = arg('--aircraft', 'f16');
const { browser, page, log } = await launch({ width, height, gl: 'off', extraArgs: flag('--gpu') ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
page.setDefaultTimeout(240000); const rows = []; let map = null;
try {
  for (const id of arg('--places', 'sf_merkez,sf_ksfo,ist_eminonu').split(',')) {
    const P = PLACES[id];
    if (P.map !== map) { map = P.map; await openGame(page, { aircraft, spawn: P.spawn, quality, base: arg('--base', 'http://localhost:5320/'), extra: `&map=${map}&telemetry=0${arg('--extra', '')}`, timeout: 240000 }); }
    for (const cam of arg('--cams', 'chase').split(',')) {
      await holdAt(page, P, cam);
      await settle(page, { minMs: 6000, maxMs: 90000, quietMs: 4000 }); await sleep(500);
      const r = await page.evaluate(async ({ list, inside }) => {
        const THREE = await import('three'), g = window.__game, r = g.renderer, scene = g.scene, cam = g.camera, size = r.getDrawingBufferSize(new THREE.Vector2()), w = size.x, h = size.y;
        const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) }), group = (o) => { let t = o; while (t.parent && t.parent !== scene) t = t.parent; return t; };
        const air = g.rig.object, kind = (o) => { let t = o; while (t) { if (t === air) return 'aircraft'; t = t.parent; } const n = group(o).name || group(o).type; return n === 'sf-terrain' ? 'ground' : n === 'sf-sky-dome' ? 'sky' : n; };
        const items = [], all = new Map(); scene.traverseVisible((o) => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; const ms = [].concat(o.material); items.push(o); for (const m of ms) if (m) all.set(m, [...(all.get(m) || []), o]); });
        const opaque = (o) => [].concat(o.material).every((m) => m && !m.transparent && !(m.transmission > 0)), names = [...new Set(items.filter(opaque).map(kind))], CH = {}; names.forEach((n) => { CH[n] = n === 'ground' ? 0 : n === 'aircraft' ? 1 : /city/.test(n) ? 2 : 3; });
        if (list) return items.filter(opaque).map((o) => { const m = [].concat(o.material)[0]; return [kind(o), o.name, m.name || m.type, 'order ' + o.renderOrder, m.depthWrite ? '' : 'NO DEPTH WRITE', m.alphaTest ? 'alphaTest' : '', m.alphaToCoverage ? 'a2c' : '', m.colorWrite ? '' : 'no colour', m.id].join(' | '); });
        const soft = (o) => [].concat(o.material).some((m) => !m.depthWrite);   // (foliage cards: they write no depth, so they must follow what is behind them)
        const undo = []; for (const [m, os] of all) {
          const keep = { b: m.blending, s: m.blendSrc, d: m.blendDst, e: m.blendEquation, c: m.onBeforeCompile, k: m.customProgramCacheKey, sa: m.blendSrcAlpha, da: m.blendDstAlpha, t: m.toneMapped, a2c: m.alphaToCoverage, v: m.visible };
          if (m.transparent || m.transmission > 0 || m.glslVersion === THREE.GLSL3) { m.visible = false; undo.push(() => { m.visible = keep.v; }); continue; }
          const ch = CH[kind(os[0])], one = `gl_FragColor = vec4(${[0, 1, 2, 3].map((i) => (i === ch ? '1.0' : '0.0')).join()});`;
          m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = m.blendDst = THREE.OneFactor; m.blendSrcAlpha = m.blendDstAlpha = THREE.OneFactor; m.alphaToCoverage = false;
          m.onBeforeCompile = function (s, x) { keep.c.call(this, s, x); const at = s.fragmentShader.lastIndexOf('}'); s.fragmentShader = s.fragmentShader.slice(0, at) + '\n' + one + '\n}'; }; m.customProgramCacheKey = function () { return keep.k.call(this) + '|count' + ch; }; m.needsUpdate = true;
          undo.push(() => { m.blending = keep.b; m.blendSrc = keep.s; m.blendDst = keep.d; m.blendEquation = keep.e; m.blendSrcAlpha = keep.sa; m.blendDstAlpha = keep.da; m.onBeforeCompile = keep.c; m.customProgramCacheKey = keep.k; m.alphaToCoverage = keep.a2c; m.needsUpdate = true; });
        }
        const buf = new Float32Array(w * h * 4), out = {}, orders = new Map(items.map((o) => [o, o.renderOrder])), bg = scene.background, sm = r.shadowMap.autoUpdate, aut = r.autoClear; scene.background = null; r.shadowMap.autoUpdate = false; r.autoClear = true;
        const real = r.getRenderTarget, draw = () => { r.getRenderTarget = () => null; r.setRenderTarget(rt);   // (the game's own order, src/core/deck-mask.js, leaves drawing into a texture alone)
          r.setClearColor(0, 0); r.clear(); r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, w, h, buf); const s = [0, 0, 0, 0]; for (let i = 0; i < buf.length; i++) s[i % 4] += buf[i]; r.getRenderTarget = real; return s.map((v) => v / (w * h)); };
        const set = (f) => { for (const o of items) o.renderOrder = f(o, orders.get(o)); };
        try {
          draw(); await new Promise((k) => setTimeout(k, 300));
          out.now = draw();
          set((o, k) => (kind(o) === 'aircraft' && opaque(o) ? k - 2048 : k)); out.aircraft = draw();
          set((o, k) => (!opaque(o) ? k : kind(o) === 'aircraft' ? k - 2048 : kind(o) === 'ground' ? 500 : kind(o) === 'sky' ? 501 : soft(o) ? 502 : k)); out.ground = draw();
          if (inside) {   // the parts of the aircraft among themselves: by the distance of their nearest corner from the eye, then the best first (what wins most of what it covers), then with sorted triangles
            const eye = cam.getWorldPosition(new THREE.Vector3()), v = new THREE.Vector3(), parts = items.filter((o) => kind(o) === 'aircraft' && opaque(o) && o.geometry?.attributes.position), near = new Map();
            for (const o of parts) { const P = o.geometry.attributes.position; let d = Infinity; for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); d = Math.min(d, v.distanceToSquared(eye)); } near.set(o, Math.sqrt(d)); }
            const rank = (list) => new Map(list.map((o, i) => [o, i])), world = (o, k) => (!opaque(o) ? k : kind(o) === 'ground' ? 500 : kind(o) === 'sky' ? 501 : soft(o) ? 502 : k), by = (list) => { const q = rank(list); set((o, k) => (q.has(o) ? -5000 + q.get(o) : world(o, k))); };
            by([...parts].sort((a, b) => near.get(a) - near.get(b))); out.nearest = draw();
            const others = items.filter((o) => !parts.includes(o)).map((o) => [o, o.visible]); for (const [o] of others) o.visible = false;
            const px = () => { const s = draw(); return s[1]; }, alone = new Map(); for (const o of parts) o.__v = o.visible; for (const o of parts) { for (const q of parts) q.visible = q === o; alone.set(o, px()); }
            for (const o of parts) o.visible = o.__v; const seen = new Map(); draw(); r.autoClear = false;
            for (const o of parts) { for (const q of parts) q.visible = q === o; r.setRenderTarget(rt); r.setClearColor(0, 0); r.clearColor(); r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, w, h, buf); let c = 0; for (let i = 1; i < buf.length; i += 4) c += buf[i]; seen.set(o, c / (w * h)); }
            r.autoClear = true; for (const o of parts) { o.visible = o.__v; delete o.__v; } for (const [o, x] of others) o.visible = x;
            by([...parts].sort((a, b) => seen.get(b) / (alone.get(b) || 1) - seen.get(a) / (alone.get(a) || 1))); out.best = draw();
            const t0 = performance.now(), kept = []; for (const o of parts) {   // the triangles of each part from near to far, in steps of 6 % of the distance (their order inside a step stays: the card's vertex cache)
              const G = o.geometry, I = G.index, P = G.attributes.position; if (!I || I.count < 600 || o.isInstancedMesh) continue; const e = o.worldToLocal(eye.clone()), n = I.count / 3, src = I.array, D = new Float32Array(P.count), key = new Uint16Array(n), cnt = new Uint32Array(258);
              for (let i = 0; i < P.count; i++) D[i] = Math.hypot(P.getX(i) - e.x, P.getY(i) - e.y, P.getZ(i) - e.z);
              for (let t = 0; t < n; t++) { const d = (D[src[t * 3]] + D[src[t * 3 + 1]] + D[src[t * 3 + 2]]) / 3; key[t] = Math.max(0, Math.min(255, Math.round(Math.log(d / .05) / .06))); cnt[key[t] + 1]++; }
              for (let i = 1; i < 258; i++) cnt[i] += cnt[i - 1]; const dst = new src.constructor(src.length); for (let t = 0; t < n; t++) { const at = cnt[key[t]]++ * 3; dst[at] = src[t * 3]; dst[at + 1] = src[t * 3 + 1]; dst[at + 2] = src[t * 3 + 2]; }
              kept.push([I, src]); I.array = dst; I.needsUpdate = true; }
            const ms = performance.now() - t0; out.sorted = draw(); out.sortMs = [ms]; for (const [I, a] of kept) { I.array = a; I.needsUpdate = true; } set(world); r.setRenderTarget(null);
            out.parts = parts.map((o) => [o.name, [].concat(o.material)[0].name, +alone.get(o).toFixed(4), +seen.get(o).toFixed(4), +near.get(o).toFixed(2), Math.round(o.geometry.index ? o.geometry.index.count / 3 : 0)]).filter((x) => x[2] > .002).sort((a, b) => b[2] - b[3] - a[2] + a[3]); draw();
          }
          for (const m of all.keys()) m.depthWrite && (m.__f = m.depthFunc, m.depthFunc = THREE.LessEqualDepth);
          r.autoClear = false; r.setRenderTarget(rt); r.setClearColor(0, 0); r.clearColor(); r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, w, h, buf); const s = [0, 0, 0, 0]; for (let i = 0; i < buf.length; i++) s[i % 4] += buf[i]; out.floor = s.map((v) => v / (w * h));
        } finally { r.autoClear = aut; r.setRenderTarget(null); scene.background = bg; r.shadowMap.autoUpdate = sm; for (const u of undo) u(); set((o, k) => k); rt.dispose(); }
        return { out, names, w, h };
      }, { list: flag('--list'), inside: flag('--inside') });
      if (flag('--same')) {   // the picture with the order before 23 Dec 2026 (ground and sky first, the aircraft among the rest) and with today's, from one state of the game
        const r = await page.evaluate(async (broken) => {
          const THREE = await import('three'), g = window.__game, r = g.renderer, scene = g.scene, gl = r.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, ground = [], leaves = [], dm = g.deckMask;
          scene.traverse((o) => { if (!o.isMesh) return; const m = [].concat(o.material)[0]; if (o.renderOrder === 1000 || o.renderOrder === 1001) ground.push(o); if (m && m.alphaTest === .45 && m.depthWrite) leaves.push(m); }); if (broken) for (const o of ground) o.material.depthFunc = THREE.AlwaysDepth;
          const shot = () => { r.setRenderTarget(null); r.render(scene, g.camera); const b = new Uint8Array(W * H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
          const sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; const funcs = new Map();
          const old = (on, soft) => { if (dm) dm.enabled = !on; for (const o of ground) { o.renderOrder += on ? -2001 : 2001; const m = o.material; if (on) { funcs.set(m, funcs.get(m) ?? m.depthFunc); m.depthFunc = THREE.LessEqualDepth; } else m.depthFunc = funcs.get(m); } if (soft) for (const m of new Set(leaves)) m.depthWrite = !on; };
          const diff = (a, b) => { let n = 0, big = 0, top = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d) n++; if (d > 16) big++; if (d > top) top = d; } return { n, big, top }; };
          const url = (b) => { const c = new OffscreenCanvas(W, H), x = c.getContext('2d'), im = x.createImageData(W, H); for (let y = 0; y < H; y++) im.data.set(b.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; x.putImageData(im, 0, 0); return c.convertToBlob({ type: 'image/png' }).then((q) => new Promise((k) => { const f = new FileReader(); f.onload = () => k(f.result.split(',')[1]); f.readAsDataURL(q); })); };
          try { shot(); const a = shot(), active = dm?.active, again = shot(); old(true, false); const b = shot(); old(false, false); old(true, true); const c = shot(); old(false, true); return { noise: diff(a, again), order: diff(a, b), withLeaves: diff(a, c), ground: ground.length, leaves: new Set(leaves).size, deck: !!dm, active, view: [g.view?.crashed, g.cameraRig?.view, g.rig?.cockpitReady, g.deckMask?.enabled, String(g.renderer.getRenderTarget())], now: await url(a), before: await url(c) }; } finally { r.shadowMap.autoUpdate = sm; }
        }, flag('--broken'));
        const dir = arg('--shots', '.cache/order'); fs.mkdirSync(dir, { recursive: true }); for (const k of ['now', 'before']) { fs.writeFileSync(`${dir}/${id}-${cam}-${aircraft}-${k}.png`, Buffer.from(r[k], 'base64')); delete r[k]; }
        console.log(id, cam, aircraft, JSON.stringify(r)); continue;
      }
      if (flag('--list')) { console.log(id, cam); for (const l of [...new Set(r)]) console.log('  ' + l); continue; }
      console.log(`${id} ${cam} ${quality} ${r.w}x${r.h}   screens shaded: ground / aircraft / city / rest = sum`);
      for (const [k, v] of Object.entries(r.out)) if (k === 'parts') for (const x of v.slice(0, 14)) console.log('      ' + x.join(' | ')); else console.log(`   ${k.padEnd(9)} ${v.map((x) => x.toFixed(2)).join('  ')}  = ${v.reduce((a, b) => a + b, 0).toFixed(2)}`);
      rows.push({ id, cam, quality, ...r });
    }
  }
  if (log.errors.length) console.log('errors:', log.errors.slice(0, 5));
} finally { await browser.close(); }
