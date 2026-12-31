// The weapon effects (src/weapons/fx/): pools of fixed size, nothing drawn while nothing burns, clear() empties, the anchor keeps
// the numbers small, and how sound arrives. Run: node tests/weapons-fx.test.mjs
import * as THREE from 'three';
import { createFx, POOLS } from '../src/weapons/fx/index.js';
import { createTrack, arrive, air, nearFar, CANOPY, LEVEL, createFxSound } from '../src/weapons/fx/sound.js';
import { samples, PIECES, LOOPS } from '../src/weapons/fx/synth.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const V = (x, y, z) => new THREE.Vector3(x, y, z), DT = 1 / 60;
const make = (deviceClass) => { const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 1e5); camera.position.set(0, 20, 200); camera.updateMatrixWorld(); return { scene, camera, fx: createFx(scene, { quality: { deviceClass }, camera }) }; };
const shown = (fx) => { let n = 0; fx.group.traverseVisible((o) => { if (o.isMesh) n++; }); return n; };
const alive = (fx) => fx.group.children.reduce((n, m) => { const d = m.geometry.attributes[Object.keys(m.geometry.attributes)[1]].data.array; return n + d.reduce((k, x) => k + (x !== 0), 0); }, 0);
const run = (fx, s, at = null) => { for (let t = 0; t < s; t += DT) fx.update(DT, at); };

for (const device of ['desktop', 'phone']) {
  const { scene, fx } = make(device), P = POOLS[device];
  check(`${device}: at most 8 draws, none at the start`, fx.group.children.length <= 8 && shown(fx) === 0, `${fx.group.children.length} meshes`);
  let lights = 0; scene.traverse((o) => { if (o.isLight) lights++; }); check(`${device}: no light added`, lights === 0);
  const size = fx.group.children.map((m) => [m.geometry.instanceCount, Object.values(m.geometry.attributes)[1].data.array]);
  for (let i = 0; i < 40; i++) { fx.airBurst(V(i, 100, 0), V(200, 0, 0), 1, 1); fx.groundBurst(V(i, 0, 0), 1, 1); fx.waterBurst(V(0, 0, i)); fx.debris(V(0, 50, 0)); fx.tracer(V(0, 0, 0), V(900, 0, 0), 1); fx.update(DT); }
  const got = []; for (let m; (m = fx.motor());) got.push(m);
  check(`${device}: ${P.motors} motors, then none`, got.length === P.motors && fx.motor() === null && fx.gun() === null, `${got.length}`);
  for (let k = 0; k < 600; k++) { for (let i = 0; i < got.length; i++) got[i].move(V(k * 12, 100 + i, 0), V(1, 0, 0), 1); fx.update(DT); }
  check(`${device}: the pools did not grow`, fx.group.children.every((m, i) => m.geometry.instanceCount === size[i][0] && Object.values(m.geometry.attributes)[1].data.array === size[i][1]));
  check(`${device}: numbers all finite`, size.every(([, a]) => a.every(Number.isFinite)));
  check(`${device}: five draws at most`, shown(fx) > 0 && shown(fx) <= 5, `${shown(fx)}`);
  for (const m of got) m.end();
  run(fx, 12); check(`${device}: idle draws nothing`, shown(fx) === 0 && !fx.active);
  check(`${device}: motors free again`, fx.motor() !== null);
  fx.groundBurst(V(0, 0, 0)); fx.update(DT); const before = alive(fx); fx.clear(); fx.update(DT);
  check(`${device}: clear() empties`, before > 0 && alive(fx) === 0 && shown(fx) === 0 && !fx.active, `${before} → ${alive(fx)}`);
}
{ // far from the origin the rows stay small, and what is in the air stays where it is
  const { fx } = make('desktop'), at = V(1e6, 3000, -2e6), pool = fx.group.children.find((m) => m.name === 'weapon-burst'), a = pool.geometry.attributes.aFrom.data;
  fx.update(DT, at); fx.airBurst(V(1e6 + 50, 3000, -2e6)); fx.update(DT, at);
  const row = () => { for (let i = 0; i < a.count; i++) if (a.array[i * a.stride + 10] > 0) return [a.array[i * a.stride] + pool.position.x, a.array[i * a.stride + 2] + pool.position.z]; };
  const was = row(); check('anchor: rows within 2 km', a.array.every((x, i) => i % a.stride > 2 || Math.abs(x) < 4096)); fx.update(DT, V(1e6 + 5000, 3000, -2e6 - 3000)); const is = row();
  check('anchor: moving it moves nothing', Math.abs(was[0] - is[0]) < 0.01 && Math.abs(was[1] - is[1]) < 0.01 && pool.position.x === 1005000, `${was} → ${is}`);
  const m = fx.motor(), n = fx.motor(), x0 = pool.position.x; for (let i = 0; i < 60; i++) { m.move(V(1e6, 0, 0), V(1, 0, 0)); n.move(V(1.02e6, 0, 0), V(1, 0, 0)); fx.update(DT, V(1e6 + 5000, 3000, -2e6)); }
  check('anchor: two trails 20 km apart do not move it', pool.position.x === x0);
}
{ // the clock begins again after ten minutes: what flew before must not come back
  const { fx } = make('desktop'), fly = (z) => { const m = fx.motor(); for (let k = 0; k < 120; k++) { m.move(V(k * 5, 100, z), V(1, 0, 0), 1); fx.update(DT); } m.end(); };
  run(fx, 580); fly(0); fly(50); run(fx, 8); let was = fx.time, again = false; for (let i = 0; i < 3000 && !again; i++) { fx.update(DT); again = fx.time < was; was = fx.time; }
  const a = fx.group.children.find((m) => m.name === 'weapon-trail').geometry.attributes.aP0.data;
  check('restart: no piece of trail is left', again && a.array.every((x) => x === 0)); fly(0); let late = 0; for (let i = 0; i < a.count; i++) if (a.array[i * a.stride + 7] > fx.time) late++;
  check('restart: none is born later than now', late === 0, `${late}`);
}
{ // what a caller holds, and what reaches the card
  const { fx, camera } = make('desktop'), mesh = (n) => fx.group.children.find((m) => m.name === `weapon-${n}`), rows = (n) => Object.values(mesh(n).geometry.attributes)[1].data, X = V(1, 0, 0);
  const t = fx.trail(); t.move(V(0, 50, 0), X); fx.update(DT); check('trail(): smoke and no flame', !mesh('motor').visible && mesh('trail').visible && rows('trail').array[17] > 0); t.end(); run(fx, 6);
  const a = fx.motor(); a.end(); run(fx, 6); const b = fx.motor(); a.end(); a.move(V(9, 9, 9), X, 1); b.move(V(0, 50, 0), X, 1); a.move(V(9, 9, 9), X, 1); fx.update(DT); const w = rows('motor');
  check('handles: an old one does not steer or put out the next', mesh('motor').visible && w.array[3] > 0 && w.array[0] + mesh('motor').position.x === 0);
  check('motor: the flame points away from where it goes', w.array[4] === -1); b.end(); check('motor: end() puts out flame and glare', w.array[3] === 0 && w.array[w.stride + 3] === 0);
  // a stand-in for the card: it takes only the ranges it is told of
  fx.clear(); const cards = fx.group.children.map((m) => ({ m, b: Object.values(m.geometry.attributes)[1].data, seen: 0 })); for (const c of cards) c.copy = c.b.array.slice();
  const draw = () => { for (const c of cards) if (c.m.visible) { c.m.onBeforeRender({ getDrawingBufferSize: (v) => v.set(1600, 1000) }); if (c.b.version !== c.seen) { for (const r of c.b.updateRanges) c.copy.set(c.b.array.subarray(r.start, r.start + r.count), r.start); c.b.updateRanges.length = 0; c.seen = c.b.version; } c.m.onAfterRender(); } };
  fx.update(DT, V(0, 0, 0)); const m = [fx.motor(), fx.motor()]; let wrong = 0;
  for (let i = 0; i < 400; i++) { m.forEach((h, k) => h.move(V(i * 9, 60 + k * 20, i * 7), X, i % 90 < 60 ? 1 : 0)); if (i % 40 === 0) { fx.airBurst(V(i * 9, 80, 0)); fx.tracer(V(0, 0, 0), V(900, 0, 0)); } camera.position.set(i * 9, 80, i % 200 < 100 ? 200 : -200); camera.updateMatrixWorld(); fx.update(DT, camera.position); if (i % 3) draw(); if (i % 3) for (const { m, b, copy } of cards) if (m.visible && copy.some((x, j) => { const k = j % b.stride; return x !== b.array[j] && (m.name !== 'weapon-burst' || k === 10 || b.array[j - k + 10] > 0); })) wrong++; }      // (a burst's row without a life is not looked at)
  check('uploads: the card holds what the rows say, frames without a draw and moves of the anchor included', wrong === 0 && mesh('trail').position.z !== 0, `${wrong}`);
  fx.clear(); fx.show(true); draw(); fx.show(false); fx.airBurst(V(0, 80, 0)); fx.motor().move(V(0, 60, 0), X, 1); fx.update(DT, camera.position); fx.show(true); draw();
  check('uploads: a draw between clear() and update() (show()) leaves nothing old on the card', cards.every(({ b, copy }) => copy.every((x, j) => x === b.array[j])));
  let freed = 0; for (const c of fx.group.children) { c.geometry.addEventListener('dispose', () => freed++); for (const o of [c, ...c.children]) o.material.addEventListener('dispose', () => freed++); } const home = fx.group.parent; fx.dispose(); check('dispose(): four geometries, five materials, out of the scene', freed === 9 && !home.children.includes(fx.group), `${freed}`);
}
{ // no shader needs what Direct3D 11 stumbles over
  const { fx } = make('desktop');
  const src = fx.group.children.map((m) => m.material.vertexShader + m.material.fragmentShader).join('\n');
  check('shaders: no flat, no loops, log depth kept', !/\bflat\b(?!ten)/.test(src.replace(/\/\/.*/g, '')) && !/\b(for|while)\s*\(/.test(src) && fx.group.children.every((m) => m.material.vertexShader.includes('logdepthbuf_vertex') && m.material.fragmentShader.includes('logdepthbuf_fragment')));
  check('shaders: a cache key each', new Set(fx.group.children.map((m) => m.material.customProgramCacheKey())).size === 4);
}
{ // on a slope everything starts on the ground, and close by the picture is not covered more than twice
  const { fx, camera } = make('desktop'), d = fx.group.children.find((m) => m.name === 'weapon-burst').geometry.attributes.aFrom.data, a = d.array, up = V(-0.5, 1, 0.2).normalize();
  fx.groundBurst(V(0, 0, 0), 1, 0.4, undefined, up); let worst = 0, n = 0;
  for (let i = 0; i < d.count; i++) { const j = i * d.stride; if (!(a[j + 10] > 0)) continue; n++; const h = a[j + 1] - (0.5 * a[j] - 0.2 * a[j + 2]); worst = Math.max(worst, Math.abs(h - a[j + 19])); }
  check('slope: heights are over the slope', n > 40 && worst < 1e-3, `${n} pieces, ${worst.toExponential(1)}`);
  // counted apart from the limiter: every row's quad where the vertex shader puts it, over a grid of points on the picture, near plane and all (dev/weapons-fx.html: layers() counts the same on the card)
  const U = fx.group.children.find((m) => m.name === 'weapon-burst').material.uniforms, home = fx.group.children[0].position, W = 48, H = 30, M = new THREE.Matrix4(), q = new THREE.Vector4(), fract = (x) => x - Math.floor(x), smooth = (l, h, x) => { const t = Math.min(1, Math.max(0, (x - l) / (h - l))); return t * t * (3 - 2 * t); };
  const layers = () => {
    M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); const E = camera.position, e = camera.matrixWorld.elements, right = V(e[0], e[1], e[2]), high = V(e[4], e[5], e[6]), t = fx.time, keep = U.uKeep.value; let n = 0;
    for (let i = 0; i < d.count; i++) {
      const r = a.subarray(i * d.stride, (i + 1) * d.stride), T = t - r[3], K = T / r[10], kind = r[11]; if (!(r[10] > 0) || T < 0 || K > 1) continue;
      const k = Math.max(r[7], 1e-3), c = (1 - Math.exp(-k * T)) / k, climb = r[10] * 0.45, p = V(r[0] + r[4] * c, r[1] + r[5] * c + (r[17] > 0 ? r[17] * climb * (1 - Math.exp(-T / climb)) * smooth(0, 0.8, T) : r[17] * (T - c)), r[2] + r[6] * c).add(home);
      let s = r[8] + (r[9] - r[8]) * (kind === 0 ? 0.62 * (1 - Math.exp(-T * 5)) + 0.38 * Math.sqrt(K) : kind === 2 ? 1 - Math.exp(-3.2 * K) : K ** 0.45); const land = r[1] - r[19] + home.y; if (kind === 0) p.y = Math.max(p.y, land + s * 0.12);
      const D = p.distanceTo(E), on = smooth(keep + 0.08, keep - 0.08, r[22]) * smooth(s * 0.3 + 2, s * 1.1 + 6, D) * (kind > 1 ? 1 - K : 1 - smooth(0.12 + 0.48 * r[23], 1, K)); if (on < 0.004) continue; if (kind === 3) s = Math.min(s, D * 0.45);
      const own = r[16], w = own * 6.28 + T * 0.35 * (fract(own * 13.7) - 0.5), cs = Math.cos(w), sn = Math.sin(w), foot = V(r[0], r[1], r[2]).add(home), axis = p.clone().setY(Math.max(p.y, land)).sub(foot), across = axis.clone().cross(E.clone().sub(p)).normalize(), P = [];
      for (let v = 0; v < 8; v++) {
        const g = (v + 0.5) * Math.PI / 4, x = Math.cos(g) * 1.0824, y = Math.sin(g) * 1.0824, bx = x * (0.8 + 0.45 * fract(own * 53)), by = y * (0.8 + 0.45 * fract(own * 71));
        const o = kind === 1 ? foot.clone().addScaledVector(axis, y * 0.54 + 0.5).addScaledVector(across, x * s) : kind === 2 ? V(p.x + x * s, land + 0.25, p.z + y * s) : p.clone().addScaledVector(right, (cs * bx - sn * by) * s).addScaledVector(high, (sn * bx + cs * by) * s); q.set(o.x, o.y, o.z, 1).applyMatrix4(M); P.push([q.x, q.y, q.w]);
      }
      // inside an outline that may reach behind the eye: the edge functions in homogeneous coordinates (Olano and Greer), all of one sign
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = (x + 0.5) / W * 2 - 1, Y = (y + 0.5) / H * 2 - 1; for (let v = 1; v < 7; v++) { const A = P[0], B = P[v], C = P[v + 1], f = (A, B) => X * (A[1] * B[2] - A[2] * B[1]) + Y * (A[2] * B[0] - A[0] * B[2]) + A[0] * B[1] - A[1] * B[0], det = A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0]), g = Math.sign(det); if (g && f(A, B) * g > 0 && f(B, C) * g > 0 && f(C, A) * g > 0) { n++; break; } } }
    }
    return n / (W * H);
  };
  for (const z of [90, 45, 25, 12]) {
    fx.clear(); camera.position.set(0, 8, z); camera.updateMatrixWorld(); fx.groundBurst(V(0, 0, 0), 1, 1); fx.airBurst(V(5, 20, 0), null, 1.4, 1); let most = 0;
    for (let i = 0; i < 360; i++) { fx.update(DT); if (i % 10 === 0) most = Math.max(most, layers()); }
    check(`${z} m from two bursts: about two screens at most, counted`, most > 1 && most < 2.05, most.toFixed(2));
  }
}
{ // the draw order: a far burst that comes later goes under a near one; and the oldest fades before its rows are taken
  const { fx, camera } = make('desktop'), pool = fx.group.children.find((m) => m.name === 'weapon-burst'), d = pool.geometry.attributes.aFrom.data, a = d.array, zs = () => { const o = []; for (let i = 0; i < d.count; i++) if (a[i * d.stride + 10] > 0) o.push(a[i * d.stride + 2] < -60 ? 'far' : 'near'); return o; };
  fx.airBurst(V(0, 0, 0)); run(fx, 0.5); fx.airBurst(V(0, 0, -160)); fx.update(DT); let o = zs(); check('order: the later, farther burst is drawn first', o.lastIndexOf('far') < o.indexOf('near') && o.includes('far'));
  camera.position.set(0, 20, -400); camera.updateMatrixWorld(); run(fx, 0.4); o = zs(); check('order: and last when the camera stands on the other side', o.lastIndexOf('near') < o.indexOf('far'));
  fx.groundBurst(V(0, 0, 0)); fx.update(DT); fx.clear(); fx.waterBurst(V(0, 0, 0)); fx.update(DT); let brown = 0; for (let i = 0; i < d.count; i++) if (a[i * d.stride + 10] > 0 && a[i * d.stride + 12] > a[i * d.stride + 14]) brown++; check('order: clear() leaves nothing for the next sort', brown <= 1, `${brown}`);
  fx.clear(); let worst = 0, gone = 0; const lit = () => { let k = 0; for (let i = 0; i < d.count; i++) { const j = i * d.stride, age = fx.time - a[j + 3]; if (!(a[j + 10] > 0) || age > a[j + 10] || a[j] > -190) continue; k += a[j + 26] ? Math.max(0, Math.min(1, (a[j + 26] - fx.time) / 0.6)) : 1; } return k; };
  fx.groundBurst(V(-200, 0, 0)); run(fx, 1.5); const all = lit(); let was = all; for (let i = 0; i < 360; i++) { if (i < 180 && i % 20 === 0) fx.groundBurst(V(i, 0, 0)); fx.update(DT); const l = lit(); worst = Math.max(worst, was - l); gone = Math.max(gone, all - l); was = l; }
  check('order: nine more bursts in three seconds: the first one fades, no frame takes more than a tenth of it', gone > all * 0.95 && worst < all * 0.1, `${all} rows, at most ${worst.toFixed(1)} a frame`);
  for (const device of ['desktop', 'phone']) { const { fx } = make(device), d = fx.group.children.find((m) => m.name === 'weapon-burst').geometry.attributes.aFrom.data, a = d.array, first = () => { let k = 0; for (let i = 0; i < d.count; i++) { const j = i * d.stride; if (a[j + 10] > 1.5 && a[j] < -190) k += a[j + 26] ? Math.max(0, Math.min(1, (a[j + 26] - fx.time) / 0.6)) : 1; } return k; };
    fx.groundBurst(V(-200, 0, 0)); fx.update(DT); const all = first(); let was = all, worst = 0; for (let i = 1; i < 90; i++) { if (i % 6 === 0) fx.groundBurst(V(i, 0, 0)); fx.update(DT); const l = first(); worst = Math.max(worst, was - l); was = l; }
    check(`order: ${device}: a burst every tenth of a second: the first one fades`, was === 0 && worst < all * 0.1, `${(worst / all * 100).toFixed(0)} % a frame at most`); }
  check('order: a trail is drawn under and over the bursts', fx.group.children.some((m) => m.children.some((c) => c.name === 'weapon-trail-back' && c.renderOrder < pool.renderOrder && c.geometry === m.geometry)));
}
// ------------------------------------------------------------------------------------------------ sound
const ear = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, at = (x, vx = 0, y = 0) => ({ x, y, z: 0, vx, vy: 0, vz: 0 }), hear = (s, piece = 'near', inside = false, e = ear) => arrive(s, e, piece, inside, {});
{
  const d = [100, 300, 1000, 3000, 10000].map((x) => hear(at(x)));
  check('distance: quieter', d.every((a, i) => !i || a.gain < d[i - 1].gain), d.map((a) => a.gain.toFixed(4)).join(' '));
  check('distance: high tones lost first', d.every((a, i) => !i || a.top < d[i - 1].top), d.map((a) => Math.round(a.top)).join(' '));
  check('distance: late by d / 343', d.every((a, i) => Math.abs(a.late - [100, 300, 1000, 3000, 10000][i] / 343) < 1e-6));
  check('4 km: under about 1.3 kHz', hear(at(4000)).top < 1350, hear(at(4000)).top.toFixed(0));
  check('standing: true pitch', Math.abs(hear(at(500)).rate - 1) < 1e-9);
  const come = hear(at(500, -100), 'motor').rate, go = hear(at(500, 100), 'motor').rate;
  check('passing: higher coming, lower going', Math.abs(come - 343 / 243) < 1e-6 && Math.abs(go - 343 / 443) < 1e-6, `${come.toFixed(3)} ${go.toFixed(3)}`);
  check('faster than sound: silent while it comes', !hear(at(3000, -700), 'motor').heard && hear(at(3000, -700), 'motor').gain === 0);
  const out = hear(at(300)), ins = hear(at(300), 'near', true);
  check('cockpit: muffled', Math.abs(ins.gain / out.gain - CANOPY.gain) < 1e-9 && ins.top <= CANOPY.top && ins.late === out.late);
  check('near and far pieces', nearFar(100) === 0 && nearFar(1500) === 1 && nearFar(600) > 0.2 && nearFar(600) < 0.8);
  check('every level named', PIECES.every((k) => LEVEL[k]));
}
/** Share of the power under `hz` (a one-pole split is enough to tell them apart). */
const under = (x, hz, rate) => { const k = 1 - Math.exp(-2 * Math.PI * hz / rate); let l = 0, m = 0, p = 0, q = 0; for (const v of x) { l += k * (v - l); m += k * (l - m); p += m * m; q += v * v; } return p / q; };
{
  const rate = 24000, S = Object.fromEntries(PIECES.map((k) => [k, samples(k, rate)]));
  for (const k of PIECES) { const x = S[k]; let top = 0, mean = 0; for (const v of x) { top = Math.max(top, Math.abs(v)); mean += v; } check(`${k}: finite, to 1, no offset`, x.every(Number.isFinite) && Math.abs(top - 1) < 1e-5 && Math.abs(mean / x.length) < 0.06, `${(x.length / rate).toFixed(2)} s, mean ${(mean / x.length).toFixed(3)}`); }
  for (const k of LOOPS) { const x = S[k]; let step = 0; for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1])); check(`${k}: closes on itself`, Math.abs(x[0] - x[x.length - 1]) <= step); }
  for (const k of PIECES) if (!LOOPS.has(k)) check(`${k}: ends in silence`, Math.abs(S[k][S[k].length - 1]) < 0.01);
  check('far is duller than near', under(S.far, 200, rate) > under(S.near, 200, rate) + 0.1, `${under(S.far, 200, rate).toFixed(2)} ${under(S.near, 200, rate).toFixed(2)}`);
  const line = (x, hz) => { let c = 0, s = 0; for (let i = 0; i < x.length; i++) { c += x[i] * Math.cos(2 * Math.PI * hz * i / rate); s += x[i] * Math.sin(2 * Math.PI * hz * i / rate); } return Math.hypot(c, s); };
  check('cannon: a hum of 100 Hz', line(S.cannon, 100) > 3 * line(S.cannon, 130) && line(S.cannon, 200) > 2 * line(S.cannon, 170), [100, 130, 170, 200].map((h) => line(S.cannon, h).toFixed(0)).join(' '));
}
{ // the player against a stand-in for Web Audio
  let t = 0; const log = [], P = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } }), N = (o = {}) => ({ connect() {}, disconnect() {}, ...o });
  const ctx = { state: 'running', sampleRate: 8000, get currentTime() { return t; }, createGain: () => N({ gain: P() }), createBiquadFilter: () => N({ frequency: P(), Q: P() }), createStereoPanner: () => N({ pan: P() }), createBuffer: (c, n, r) => ({ duration: n / r, getChannelData: () => new Float32Array(n) }), createBufferSource: () => { const v = N({ playbackRate: P(), start(at) { v.from = at; log.push(v); }, stop(at) { v.to ??= at ?? t; } }); return v; } };
  const cam = new THREE.PerspectiveCamera(), s = createFxSound({ context: ctx, out: N() }), F = 1 / 60; await s.ready;
  /** for `seconds`: the ear at x0 + v t, something done each frame */
  const go = (seconds, x0 = 0, v = 0, each = null) => { const b = t; for (; t - b < seconds; t += F) { cam.position.x = x0 + v * (t - b); cam.updateMatrixWorld(); each?.(t - b); s.update(cam, V(v, 0, 0), false); } };
  const fresh = () => { s.clear(); t = 0; log.length = 0; ctx.state = 'running'; go(0.05); log.length = 0; return t; };
  let b = fresh(); s.explosion(V(3430, 0, 0)); go(12); check('player: a burst 3,430 m away is heard after 10 s', log.length === 1 && Math.abs(log[0].from - b - 10) < 0.02, `${(log[0]?.from - b).toFixed(3)}`);
  b = fresh(); s.explosion(V(-1000, 0, 0)); go(14, 0, 250); check('player: flying away from it at 250 m/s: 10.75 s', Math.abs(log[0].from - b - 1000 / 93) < 0.08, `${(log[0]?.from - b).toFixed(2)}`);
  b = fresh(); s.explosion(V(3000, 0, 0)); go(8, 0, 250); check('player: flying to meet it: 5.06 s', Math.abs(log[0].from - b - 3000 / 593) < 0.03, `${(log[0]?.from - b).toFixed(2)}`);
  b = fresh(); s.explosion(V(-1000, 0, 0)); go(80, 0, 400); check('player: faster than sound: never', log.length === 0 && s.coming === 0);
  b = fresh(); { const m = s.motor(); m.move(V(686, 0, 0), V(0, 0, 0), 1); go(0.2, 0, 0, () => m.move(V(686, 0, 0), V(0, 0, 0), 1)); m.end(); go(4); check('player: a short burn 686 m away is heard 2 s later, as long as it was', log.length === 1 && Math.abs(log[0].from - b - 2) < 0.05 && Math.abs(log[0].to - log[0].from - 0.2 - 0.15) < 0.06, `${(log[0]?.from - b).toFixed(2)} .. ${(log[0]?.to - b).toFixed(2)}`); }
  b = fresh(); { const m = s.motor(); go(5, 0, 0, (k) => m.move(V(50 + 600 * k, 0, 0), V(600, 0, 0), 1)); m.end(); go(12); const last = 5 + 3050 / 343; check('player: one that goes away at 600 m/s falls silent when the last of it has come', log.length === 1 && Math.abs(log[0].to - 0.15 - b - last) < 0.08, `${(log[0]?.to - 0.15 - b).toFixed(2)}, should be ${last.toFixed(2)}`); }
  b = fresh(); { const m = s.motor(); go(8, 0, 0, (k) => m.move(V(-3000 + 600 * k, 300, 0), V(600, 0, 0), 1)); const M = 600 / 343, cone = 5 + 300 * Math.sqrt(M * M - 1) / 600; check('player: Mach 1.75 past: heard when its cone passes', Math.abs(log[0]?.from - b - cone) < 0.06, `${(log[0]?.from - b).toFixed(2)}, cone ${cone.toFixed(2)}`); m.end(); }
  b = fresh(); ctx.state = 'suspended'; { const stood = t; for (let i = 0; i < 10; i++) { s.explosion(V(60, 0, 0)); for (let k = 0; k < 20; k++) s.update(cam, null, false, F); } check('player: muted: what arrives meanwhile is dropped', s.voices === 0 && s.coming === 0 && t === stood); ctx.state = 'running'; go(1); check('player: and nothing piles up for the end of it', log.length === 0, `${log.length}`); }
  b = fresh(); for (let i = 0; i < 20; i++) s.explosion(V(40000 + i, 0, 0)); go(1); check('player: what nobody can hear holds no voice', s.voices === 0); s.explosion(V(120, 0, 0)); go(1); check('player: and one near by sounds', log.length === 1);
  b = fresh(); for (let i = 0; i < 20; i++) s.explosion(V(3000, 0, 0)); go(9); const many = s.voices, before = log.length; s.explosion(V(60, 0, 0)); go(0.4); check('player: voices stay few, the quietest makes room', many === 14 && s.voices === 14 && log.length === before + 1, `${many}`);
  { fresh(); const got = []; for (let m; (m = s.motor());) got.push(m); check('player: loops are counted too', got.length === 24); for (const m of got) m.end(); check('player: and free again', s.motor() !== null); }
  b = fresh(); { const m = s.motor(); go(1, 0, 0, () => m.move(V(40, 0, 0), V(0, 0, 0), 1)); s.clear(); check('player: clear() ends all, faded and not cut', s.voices === 0 && s.coming === 0 && log.length === 1 && log[0].to > t + 0.1, `${(log[0]?.to - t).toFixed(2)} s`); }
  b = fresh(); { let n = 0; for (; n < 30; n++) { const m = s.motor(); if (!m) break; const x = cam.position.x - 500; go(0.5, cam.position.x, 450, () => m.move(V(x, 0, 0), V(0, 0, 0), 1)); m.end(); } go(40, cam.position.x, 450); check('player: loops an ear faster than sound left behind are free again', s.motor() !== null, `${n} made`); }
  const near = (h) => () => h.move(V(3, 0, 0), null, 1);
  b = fresh(); { const a = s.motor(); go(0.2, 0, 0, near(a)); a.end(); go(1); const n = s.motor(); a.end(); go(1, 0, 0, () => { near(n)(); a.move(V(4e4, 0, 0), null, 1); }); check('player: an old handle does not steer or end the next', s.voices === 1); }
  b = fresh(); { const m = s.motor(); go(0.5, 0, 0, near(m)); go(0.1); m.end(); ctx.state = 'suspended'; s.update(cam, null, false, 0); ctx.state = 'running'; go(1); check('player: a loop that ends while muted, in a frame of no length, does not sound on', s.voices === 0); }
  b = fresh(); { let off = 0; ctx.state = 'suspended'; s.update(cam, null, false, F); ctx.state = 'running'; /* (the stand-in ends no voice by itself: none left from before) */ s.bus.disconnect = () => { off++; }; go(1, 0, 0, near(s.motor())); s.dispose(); const early = off; log[0].onended(); check('player: dispose() fades, and lets go of the bus with the last voice', early === 0 && off === 1 && log[0].to > t + 0.1, `${early} ${off}`); }
}
for (const fps of [30, 60, 120]) { // leaves from 5 m beside a cockpit that flies 250 m/s, with 300 m/s²: against the true path, solved finely
  const T = createTrack(), o = {}, X = (t) => 250 * t + 150 * t * t, me = { x: 0, y: 0, z: 0, vx: 250, vy: 0, vz: 0 }; let quiet = 0, pitch = 0, level = 0;
  for (let i = 0; i <= 3 * fps; i++) {
    const t = i / fps; me.x = 250 * t; T.put(t, V(X(t), 0, 5), V(250 + 300 * t, 0, 0), 1); const on = T.heard(t, me, false, o); if (t < 0.05) continue; if (!on) { quiet++; continue; }
    let a = -1, b = t; for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if (343 * (t - m) > Math.hypot((m < 0 ? 250 * m : X(m)) - me.x, 5)) a = m; else b = m; }
    if (a < 0) continue; const x = X(a) - me.x, far = Math.hypot(x, 5), rate = (343 + 250 * x / far) / (343 + (250 + 300 * a) * x / far);
    pitch = Math.max(pitch, Math.abs(12 * Math.log2(o.rate / rate))); level = Math.max(level, Math.abs(20 * Math.log10(arrive({ x: 0, y: 0, z: far }, ear, 'motor', false, {}).gain / arrive({ x: 0, y: 0, z: o.far }, ear, 'motor', false, {}).gain)));
  }
  check(`leaving from 5 m, ${fps} fps: never silent, true level and pitch`, quiet === 0 && pitch < 0.3 && level < 0.3, `${quiet} silent frames, ${pitch.toFixed(2)} semitones, ${level.toFixed(2)} dB`);
}
{ // the air takes the high notes as ISO 9613-2 says (20 °C, 70 %: 2.8 dB a km at 500 Hz, 9.0 at 2 kHz)
  const loss = (f, d) => 20 * Math.log10(1 + (f / air(d)) ** 4), a = loss(2000, 5000) - loss(500, 5000); check('air: 5 km take 31 dB more of 2 kHz than of 500 Hz', Math.abs(a - 31) < 3, a.toFixed(1));
  const x = samples('motor', 48000); let p = 0, q = 0; for (let i = 1; i < x.length; i++) { const e = x[i] - x[i - 1]; p += e * e; q += e * e * e; } const k = q / x.length / (p / x.length) ** 1.5; check('motor: crackles (skewness of the slope 1 to 3)', k > 1 && k < 3, k.toFixed(2));
  check('cannon: no wheel (3 s or more)', samples('cannon', 8000).length >= 24000);
}
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
const bad = rows.filter((r) => !r.ok).length;
console.log(`${rows.length - bad}/${rows.length}`);
process.exit(bad ? 1 : 0);
