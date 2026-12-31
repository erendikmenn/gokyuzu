// The weapon effects (src/weapons/fx/): pools of fixed size, nothing drawn while nothing burns, clear() empties, the anchor keeps
// the numbers small, and how sound arrives. Run: node tests/weapons-fx.test.mjs
import * as THREE from 'three';
import { createFx, POOLS } from '../src/weapons/fx/index.js';
import { arrive, nearFar, CANOPY, LEVEL, createFxSound } from '../src/weapons/fx/sound.js';
import { samples, PIECES, LOOPS } from '../src/weapons/fx/synth.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const V = (x, y, z) => new THREE.Vector3(x, y, z), DT = 1 / 60;
const make = (deviceClass) => { const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 1e5); camera.position.set(0, 20, 200); camera.updateMatrixWorld(); return { scene, camera, fx: createFx(scene, { quality: { deviceClass }, camera }) }; };
const shown = (fx) => fx.group.children.filter((m) => m.visible).length;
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
  check(`${device}: all four drawn at most`, shown(fx) > 0 && shown(fx) <= 4, `${shown(fx)}`);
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
  const was = row(); check('anchor: rows within 2 km', a.array.every((x, i) => i % a.stride > 2 || Math.abs(x) < 4096)); fx.update(DT, V(1e6 + 5000, 3000, -2e6)); const is = row();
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
  fx.clear(); let most = 0; for (const z of [90, 45, 25, 12]) { fx.clear(); camera.position.set(0, 8, z); camera.updateMatrixWorld(); fx.groundBurst(V(0, 0, 0), 1, 1); fx.airBurst(V(5, 20, 0), null, 1.4, 1); for (let t = 0; t < 8; t += DT) { fx.update(DT); most = Math.max(most, fx.cover); } }
  check('close by: never more than two screens', most > 1 && most < 2, most.toFixed(2));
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
  let t = 0; const started = [], P = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } }), N = (o = {}) => ({ connect() {}, disconnect() {}, ...o });
  const ctx = { sampleRate: 8000, get currentTime() { return t; }, createGain: () => N({ gain: P() }), createBiquadFilter: () => N({ frequency: P(), Q: P() }), createStereoPanner: () => N({ pan: P() }), createBuffer: (c, n, r) => ({ duration: n / r, getChannelData: () => new Float32Array(n) }), createBufferSource: () => N({ playbackRate: P(), start(at) { started.push(at); }, stop() {} }) };
  const s = createFxSound({ context: ctx, out: N() }), cam = new THREE.PerspectiveCamera(); cam.updateMatrixWorld(); s.update(cam, null, false);
  s.explosion(V(3430, 0, 0)); check('player: a burst 3,430 m away is heard after 10 s', started.length === 1 && Math.abs(started[0] - 10) < 1e-6, `${started}`);
  const m = s.motor(); m.move(V(686, 0, 0), V(0, 0, 0), 1); m.end(); check('player: a short burn 686 m away is heard 2 s later', started.length === 2 && Math.abs(started[1] - 2) < 1e-6, `${started[1]}`);
  for (let i = 0; i < 50; i++) s.explosion(V(100, 0, 0)); check('player: voices stay few', s.voices <= 14 && s.motor() === null, `${s.voices}`);
  s.clear(); check('player: clear() ends all', s.voices === 0);
}
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
const bad = rows.filter((r) => !r.ok).length;
console.log(`${rows.length - bad}/${rows.length}`);
process.exit(bad ? 1 : 0);
