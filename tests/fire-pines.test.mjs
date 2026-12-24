// The far pines round the forest fire stand on cards cut to the tree's outline (three quarters of a whole card are empty, and a card like that cost an AMD
// integrated graphics chip 6 ms a frame): nothing of the tree may be cut away at any size of its picture that shows needles, and what is left must be
// painted as the whole card was.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { OFF } from '../src/core/switches.js';
import { pineGeometry, pineTexture, cardStrips, createForest, pineWay } from '../src/missions/systems/rescue/pines.js';

let bad = 0; const check = (what, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${note ? `: ${note}` : ''}`); };
/** Every triangle of a card (quads in the order they were made: two upright ones and the crown) as [uv, position, normal, colour] of its corners. */
const tris = (g) => { const A = (n) => g.attributes[n], out = []; for (let i = 0; i < g.index.count; i += 3) out.push([0, 1, 2].map((k) => { const v = g.index.array[i + k], at = (n, z) => Array.from({ length: z }, (_, j) => A(n).array[v * z + j]); return { uv: at('uv', 2), p: at('position', 3), n: at('normal', 3), c: at('color', 3) }; })); return out; };
const inside = (T, [u, v]) => { const [a, b, c] = T.map((x) => x.uv), d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]), x = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / d, y = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / d; return x > -1e-6 && y > -1e-6 && x + y < 1 + 1e-6 ? [x, y, 1 - x - y] : null; };
const plane = (t) => (Math.abs(t[0].p[1] - t[2].p[1]) < 1e-6 && Math.abs(t[0].p[1] - t[1].p[1]) < 1e-6 ? 2 : Math.sign(t[0].p[0] * t[0].p[2] || t[1].p[0] * t[1].p[2]) > 0 ? 0 : 1);

for (const N of [512, 256]) {
  const map = pineTexture(N), L = map.mipmaps;
  for (const w of [0, 1, 2]) {
    const whole = tris(pineGeometry(false, w)), cut = tris(pineGeometry(false, w, L)); let gone = 0, seen = 0, off = 0, area = [0, 0];
    for (const q of [0, 1, 2]) {
      const W = whole.filter((t) => plane(t) === q), C = cut.filter((t) => plane(t) === q), U = W.flat().map((x) => x.uv), u0 = Math.min(...U.map((x) => x[0])), u1 = Math.max(...U.map((x) => x[0])), v0 = Math.min(...U.map((x) => x[1])), v1 = Math.max(...U.map((x) => x[1]));
      // sure places of the picture, read as the card reads it (between four texels), at each size
      for (const { data, width: n } of L.filter((x) => x.width >= 64)) { const al = (x, y) => data[(Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))) * 4 + 3] / 255, step = 0.5 / n;
        for (let v = v0 + step / 2; v < v1; v += step) for (let u = u0 + step / 2; u < u1; u += step) { const x = u * n - 0.5, y = v * n - 0.5, i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j; if ((al(i, j) * (1 - s) + al(i + 1, j) * s) * (1 - t) + (al(i, j + 1) * (1 - s) + al(i + 1, j + 1) * s) * t < 0.5) continue; seen++; if (!C.some((T) => inside(T, [u, v]))) gone++; } }
      for (const T of C) for (const x of T) { const h = W.map((t) => [t, inside(t, x.uv)]).find((y) => y[1]); if (!h) { off = 9; continue; } for (const k of ['p', 'n', 'c']) x[k].forEach((e, j) => { off = Math.max(off, Math.abs(e - h[1].reduce((sum, b, i) => sum + b * h[0][i][k][j], 0))); }); }
      const size = (T) => T.reduce((sum, [a, b, c]) => sum + Math.abs((b.uv[0] - a.uv[0]) * (c.uv[1] - a.uv[1]) - (c.uv[0] - a.uv[0]) * (b.uv[1] - a.uv[1])) / 2, 0); if (q < 2) { area[0] += size(W); area[1] += size(C); }
    }
    check(`tree ${w}, picture ${N}: no needle is cut away`, !gone && seen > 5000, `${gone} of ${seen}`);
    check(`tree ${w}, picture ${N}: place, light and colour as on the whole card`, off < 2e-4, off.toExponential(1));
    check(`tree ${w}, picture ${N}: the upright cards are cut to two thirds or less`, area[1] < 0.67 * area[0], `${(100 * area[1] / area[0]).toFixed(0)} %, ${cut.length} triangles`);
  }
  map.dispose();
}
{ // an empty picture leaves nothing, a full one the whole card
  const full = (a) => [{ width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(a) }], one = cardStrips(full(255), [0, 0, 1, 1]);
  check('an empty card is left out, a full one is kept', cardStrips(full(0), [0, 0, 1, 1]).length === 0 && Math.abs(one.reduce((s, [a, b, l, h]) => s + (b - a) * (h - l), 0) - 1) < 1e-9);
}
const t0 = performance.now(), map = pineTexture(512), t1 = performance.now(); for (const w of [0, 1, 2]) pineGeometry(false, w, map.mipmaps); check('cutting is quick', performance.now() - t1 < 120, `${(performance.now() - t1).toFixed(0)} ms (the picture: ${(t1 - t0).toFixed(0)} ms)`);
{ // drawn twice where the card drops what is hidden before it paints it: the same trees at the same places, first how near they are, then their colour alone
  const wood = (early, more) => createForest({ fire: { U: { dx: 1, dz: 0 }, V: { dx: 0, dz: 1 }, half: 200, burntAt: (x) => (x > 100 ? 1 : 0) }, origin: new THREE.Vector3(), groundAt: () => 0, n: 400, near: 120, shadows: true, camera, smooth: true, size: 256, early, ...more }), camera = { position: new THREE.Vector3(0, 60, 0) };
  const two = wood(true), one = wood(false), of = (f, name) => f.group.children.filter((o) => o.name === name), same = () => { const F = of(two, 'fire_pine_depth'), P = of(two, 'fire_pine'); return F.length === 4 && P.length === 4 && F.every((d, i) => d.geometry === P[i].geometry && d.instanceMatrix === P[i].instanceMatrix && d.instanceColor === P[i].instanceColor && d.count === P[i].count && d.visible === P[i].visible && d.renderOrder < P[0].renderOrder); };
  const n0 = of(two, 'fire_pine').map((o) => o.count).join(); check('the trees are drawn twice, the same ones both times', same(), n0);
  camera.position.set(150, 40, 60); two.settle(9, 1); one.settle(9, 1); const n1 = of(two, 'fire_pine').map((o) => o.count).join();
  check('also after the camera has moved, and none is lost', same() && n1 !== n0 && of(two, 'fire_pine').reduce((s, o) => s + o.count, 0) === two.list.length, n1);
  const [near, far] = of(two, 'fire_pine'), [first, far1] = of(two, 'fire_pine_depth'), once = of(one, 'fire_pine')[0], m = far.material, d = first.material;
  check('the second pass paints only what the first has found nearest', m.depthFunc === THREE.EqualDepth && !m.depthWrite && !m.alphaTest && !m.alphaToCoverage && !d.colorWrite && d.depthWrite && d.alphaTest === once.material.alphaTest && d.alphaToCoverage && once.material.alphaToCoverage && near.material === m && far1.material === d);
  check('near trees alone cast a shadow, by the outline of their needles, and take one', first.castShadow && first.material.alphaTest > 0 && !near.castShadow && near.receiveShadow && !far1.castShadow && !far.castShadow && !far.receiveShadow && once.castShadow && once.receiveShadow);
  const vs = (x) => { const sh = { uniforms: {}, vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}', fragmentShader: '' }; x.onBeforeCompile(sh); return sh.vertexShader; };
  check('both put a corner in the very same place', vs(m) === vs(d) && /invariant gl_Position;/.test(vs(m)) && !/invariant/.test(vs(once.material)) && m.customProgramCacheKey() !== once.material.customProgramCacheKey(), 'and a wood drawn once stays as it was');
  check('a card that paints before it looks gets them once', one.group.children.length === 4 && of(one, 'fire_pine').every((o) => o.material === of(one, 'fire_pine')[0].material && o.material.depthWrite && o.material.alphaToCoverage) && of(one, 'fire_pine').map((o) => o.count).join() === n1);
  // what is painted: needles that only scatter light, seen from both sides, burnt trees thinner in every pass alike; the far ones a little darker where the near ones shade themselves
  const fs = (x) => { const sh = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\n#include <alphatest_fragment>\n#include <normal_fragment_begin>' }; x.onBeforeCompile(sh); return sh.fragmentShader; };
  check('needles that only scatter light, from both sides', m.isMeshLambertMaterial && once.material.isMeshLambertMaterial && [m, d, once.material].every((x) => x.side === THREE.DoubleSide && x.map?.mipmaps.length > 4 && x.vertexColors) && m.map === d.map);
  { // as light as a living wood, a burnt tree black beside it: the brightest green each of them gets from the instance and the paint
    const best = (q) => { const c = of(two, 'fire_pine').flatMap((o) => Array.from({ length: o.count }, (_, i) => o.instanceColor.array[i * 3 + 1] * o.material.color.g)); return q(...c); }, live = best(Math.max), burnt = best(Math.min);
    check('the living wood is light, the burnt one black', live > 0.7 && live < 0.8 && burnt < 0.15 && m.color.g === once.material.color.g, `${live.toFixed(2)} and ${burnt.toFixed(2)}`); }
  check('a burnt tree has lost the same needles in each pass', fs(m) === fs(d) && fs(d) === fs(once.material) && /diffuseColor\.a -= vBurnt \* 0\.22;\s*#include <alphatest_fragment>/.test(fs(d)));
  check('both faces of a card take the light from outside the crown', THREE.ShaderChunk.normal_fragment_begin.includes('gl_FrontFacing') && [m, once.material].every((x) => !fs(x).includes('gl_FrontFacing') && fs(x).includes('faceDirection')));
  const top = (f, k) => Math.max(...of(f, 'fire_pine')[k].geometry.attributes.color.array), lit = wood(true, { shadows: false }); check('far trees a little darker where near ones cast shadows, else as light', Math.abs(top(two, 1) - 0.85) < 1e-6 && Math.abs(top(lit, 1) - 1) < 1e-6, `${top(two, 1).toFixed(2)} and ${top(lit, 1).toFixed(2)}`); lit.dispose();
  // taken back by the address or for one maker's cards: all of it, or the two passes alone
  const old = wood(true, { way: pineWay(true, '?pines=0') }), O = of(old, 'fire_pine'); check('?pines=0: the wood as it was, whole cards and all', old.group.children.length === 4 && O.every((o) => o.material.isMeshStandardMaterial && o.material.roughness === 0.92 && o.material.alphaToCoverage) && O.slice(1).every((o) => o.geometry.index.count === 18) && top(old, 1) === 1); old.dispose();
  const uhd = { gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', os: 'windows' }, amd = { gpu: 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)', os: 'windows' }, W = (search, d = amd, early = true) => { const w = pineWay(early, search, d); return `${w.plain ? 'plain' : 'old'} ${w.twice ? 'twice' : 'once'}`; };
  check('the address decides', W('') === 'plain twice' && W('', amd, false) === 'plain once' && W('?pines=once') === 'plain once' && W('?pines=0') === 'old once' && W('?off=pines') === 'old once' && W('?off=twice') === 'plain once');
  OFF.push({ gpu: /Intel/i, off: ['pines'], why: 'test' }); const a = [W('', uhd), W('', amd)].join(); OFF.pop(); OFF.push({ gpu: /Intel/i, off: ['twice'], why: 'test' }); const b = [W('', uhd), W('', amd)].join(); OFF.pop();
  const mac = { gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)', os: 'mac' }; check('an Apple chip gets the new wood, drawn once', W('', mac) === 'plain once' && W('', { gpu: 'Apple GPU', os: 'mac' }) === 'plain once' && W('?off=none', mac) === 'plain twice', W('', mac));
  check("so does a line for one maker's cards", a === 'old once,plain twice' && b === 'plain once,plain twice', `${a}; ${b}`);
  const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8'); check('the game says which depth buffer it has', /createMissionRuntime\(plan, \{[^}]*earlyDepth: reversedZ/s.test(src('app/main.js')) && /earlyDepth: !!ctx\.earlyDepth/.test(src('missions/runtime.js')));
  let gone = 0; two.group.traverse((o) => { if (o.isInstancedMesh) { o.addEventListener('dispose', () => gone++); o.material.addEventListener('dispose', () => gone++); } }); two.dispose(); check('nothing is left behind', gone >= 8 + 2, String(gone)); one.dispose();
}
if (bad) process.exit(1);
