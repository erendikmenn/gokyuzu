// Rain on the ground (cloud-ground.js), by numbers: the GLSL of the wet blocks and of a lamp's streak runs here on the CPU, from the tree three's own
// GLSLDecoder makes of it. No compiler: what a card makes of the whole shader only a browser shows.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import GLSLDecoder from 'three/examples/jsm/transpiler/GLSLDecoder.js';
import { buildLights } from '../src/world-sf/airports_lights.js';
import { shadeGround, wetPavements } from '../src/world-sf/cloud-ground.js';
import { createTerrainMaterial, createTerrainShared } from '../src/world-sf/terrain-material.js';
// values: numbers, arrays (vec), {m:[columns]} (mat)
const isM = (v) => v && v.m, zip = (a, b, f) => Array.isArray(a) ? a.map((x, i) => f(x, Array.isArray(b) ? b[i] : b)) : Array.isArray(b) ? b.map((y) => f(a, y)) : f(a, b);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), T = (M) => ({ m: M.m[0].map((_, r) => M.m.map((c) => c[r])) });
const mul = (a, b) => isM(a) ? isM(b) ? { m: b.m.map((c) => mul(a, c)) } : T(a).m.map((r) => dot(r, b)) : isM(b) ? b.m.map((c) => dot(a, c)) : zip(a, b, (x, y) => x * y);
const op = { '*': mul, '+': (a, b) => zip(a, b, (x, y) => x + y), '-': (a, b) => zip(a, b, (x, y) => x - y), '/': (a, b) => zip(a, b, (x, y) => x / y), '<': (a, b) => a < b, '>': (a, b) => a > b };
const vec = (n) => (...a) => { const f = a.flat(); return f.length === 1 ? Array(n).fill(f[0]) : f.slice(0, n); };
const fn = { vec2: vec(2), vec3: vec(3), vec4: vec(4), mat3: (M) => ({ m: M.m.slice(0, 3).map((c) => c.slice(0, 3)) }), transpose: T, inverse: (M) => { const e = new THREE.Matrix3().fromArray(M.m.flat()).invert().elements; return { m: [0, 3, 6].map((i) => e.slice(i, i + 3)) }; }, length: (v) => Math.hypot(...v), normalize: (v) => v.map((x) => x / Math.hypot(...v)),
  min: (a, b) => zip(a, b, Math.min), max: (a, b) => zip(a, b, Math.max), abs: Math.abs, clamp: (x, a, b) => Math.min(b, Math.max(a, x)), smoothstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix: (a, b, t) => zip(a, zip(zip(b, a, (x, y) => x - y), t, (x, y) => x * y), (x, y) => x + y) };
const SW = 'xyzw', RGB = 'rgba', part = (v, k) => { if (!Array.isArray(v) && k in v) return v[k]; const r = [...k].map((c) => v[Math.max(SW.indexOf(c), RGB.indexOf(c))]); return r.length === 1 ? r[0] : r; };
function run(text, env, extra = {}) {
  const ev = (n) => {
    if (n.isNumber) return parseFloat(n.value);
    if (n.isTernary) return ev(n.cond) ? ev(n.left) : ev(n.right);
    if (n.isUnary) { const v = ev(n.expression); return n.type === '-' ? zip(v, -1, (a, b) => a * b) : v; }
    if (n.isFunctionCall) { const f = extra[n.name] || fn[n.name]; assert.ok(f, `GLSL ${n.name}`); return f(...n.params.map(ev)); }
    if (n.isOperator && n.type === '.') return part(ev(n.left), n.right.property);
    if (n.isOperator) { if (/^[-+*/]?=$/.test(n.type)) { let v = ev(n.right); if (n.type !== '=') v = op[n.type[0]](ev(n.left), v); return put(n.left, v); } return op[n.type](ev(n.left), ev(n.right)); }
    if (n.isAccessor) { const [name, ...rest] = n.property.split('.'); assert.ok(name in env, `GLSL name ${name}`); return rest.reduce(part, env[name]); }
    if (n.isAccessorElements) return n.elements.reduce((v, e) => e.isDynamicElement ? (isM(v) ? v.m : v)[ev(e.value)] : part(v, e.value.property), ev(n.object));
    throw Error(`GLSL node ${n.constructor.name}`);
  };
  const put = (l, v) => {
    const [name, k] = l.property.split('.'); if (!k) return (env[name] = v);
    if (!Array.isArray(env[name])) return (env[name][k] = v);
    env[name] = [...env[name]]; [...k].forEach((c, i) => { env[name][SW.indexOf(c)] = k.length === 1 ? v : v[i]; }); return v;
  };
  const main = new GLSLDecoder().parse(`void main() {\n${text}\n}`).body.find((b) => b.isFunctionDeclaration);
  const go = (b) => { for (const s of b) { if (s.isComment) continue; if (s.isVariableDeclaration) for (let d = s; d; d = d.next) env[d.name] = d.value ? ev(d.value) : 0; else ev(s.isExpression ? s.expression : s); } };
  go(main.body); return env;
}
const M4 = (m) => ({ m: [0, 4, 8, 12].map((i) => m.elements.slice(i, i + 4)) });
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };

// ---- a lamp's streak ends on the ground line from the lamp to the eye, in the scene and in a turned region
const sun = new THREE.Vector3(0.2, 0.95, 0.2).normalize(), rain = { tRain: { value: null }, uRainAt: { value: new THREE.Vector4() } };
const wetU = shadeGround(new THREE.Group(), { texture: null, at: new THREE.Vector4() }, sun, { rain });
for (const [turn, ...size] of [[null], [2.35, 1, 1, 1], [-1.1, 1, 1, 1], [0.4, 1.04, 1, 0.98]]) {
  const chart = new THREE.Matrix4(); if (turn !== null) chart.makeRotationY(turn).scale(new THREE.Vector3(...size)).setPosition(900, 0, -400);   // (a survey's metres differ a little from the scene's, and not the same both ways)
  const camera = new THREE.PerspectiveCamera(); camera.position.set(300, 60, 500); camera.rotation.set(-0.2, 0.7, 0.05, 'YXZ'); camera.updateMatrixWorld(true);
  const view = camera.matrixWorldInverse, lamp = new THREE.Vector3(40, 2, -90), regionView = turn === null ? null : { value: chart.clone().invert().multiply(camera.matrixWorld) };
  const lamps = buildLights({ origin: [0, 0], icao: 'TEST', radius: 200 }, { 'lights.pos': new Float32Array(3), 'lights.type': Uint8Array.of(11), 'lights.hdg': Float32Array.of(-1), 'lights.param': new Float32Array(1), 'lights.mode': new Uint8Array(1) }, { nightK: 1, regionView, renderer: {}, terrain: { getHeight: () => 0 } });
  const field = new THREE.Group(); field.add(lamps); wetPavements(field, wetU)(); const m = lamps.getObjectByName('apt-lights-wet').material;
  const vs = m.vertexShader.replace(/#ifdef (\w+)\n([^#]*)(?:#else\n([^#]*))?#endif/g, (_, d, a, b = '') => d in m.defines ? a : b);
  const world = lamp.clone().applyMatrix4(chart), toEye = camera.position.clone().sub(world).setY(0), dist = toEye.length(); toEye.normalize();
  for (const y of [-0.35, 1]) {
    const env = { iPos: lamp.toArray(), modelViewMatrix: M4(new THREE.Matrix4().multiplyMatrices(view, chart)), viewMatrix: M4(view), projectionMatrix: M4(new THREE.Matrix4()), corner: [0, y], ...(regionView ? { uRegionView: M4(regionView.value) } : {}) };
    run(cut(vs, 'vec3 eye =', '// pull the sprite'), env); run(cut(vs, 'vec3 off =', 'gl_Position.x +='), env);
    const end = new THREE.Vector3(...env.gl_Position).applyMatrix4(camera.matrixWorld).sub(world), along = end.x * toEye.x + end.z * toEye.z, aside = end.x * toEye.z - end.z * toEye.x;
    assert.ok(Math.abs(aside) < 1e-4 * dist && (y < 0 ? along > 0.3 * dist && along < 0.6 * dist : Math.abs(along) < 0.02 * dist), `turn ${turn}, corner ${y}: ${along.toFixed(2)} along, ${aside.toFixed(2)} aside of ${dist.toFixed(0)} m`);
  }
}
// ---- the wet blocks, run behind three's own lines: darker in every diffuse colour by the share, the place asked is the scene's
const camera = new THREE.PerspectiveCamera(); camera.position.set(5000, 300, -7000); camera.rotation.set(-0.3, 2, 0.1, 'YXZ'); camera.updateMatrixWorld(true);
const place = new THREE.Vector3(5200, 12, -7300), v = place.clone().applyMatrix4(camera.matrixWorldInverse).negate().toArray();
const runway = new THREE.MeshStandardMaterial({ name: 'apt-runway' }), g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BufferGeometry(), runway)); runway.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMacro; varying vec2 vWxz;'); }; wetPavements(g, wetU)();
const pave = { uniforms: {}, vertexShader: '', fragmentShader: THREE.ShaderLib.standard.fragmentShader }; runway.onBeforeCompile(pave, null);
const land = (more) => { const m = createTerrainMaterial({ ...createTerrainShared({ rootMinX: 0, rootMinZ: 0 }), ...more }, { uImg: { value: null }, uImgXform: { value: new THREE.Vector4() } }), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(sh); return sh.fragmentShader; };
for (const [what, fs, share] of [['runway', pave.fragmentShader, 0.5], ['land', land({}), 0.34], ['region land', land({ uRegionView: { value: new THREE.Matrix4() }, uSurfaceFade: { value: 1 } }), 0.34]]) {
  const at = fs.indexOf('{ float wet = sfWetAt('); assert.ok(at > fs.indexOf('#include <lights_physical_fragment>'), `${what}: after three has set the material`);
  let depth = 0, e = at; do { if (fs[e] === '{') depth++; if (fs[e] === '}') depth--; e++; } while (depth);
  const block = fs.slice(at + 1, e - 1).replace(/[{}]/g, '');
  for (const [wet, sfSnow] of [[0, 0], [1, 0], ...(what === 'runway' ? [] : [[1, 1]])]) {
    let asked = null; const material = { diffuseColor: [1, 1, 1], diffuseContribution: [1, 1, 1], roughness: 0.9, specularColor: [0.2, 0.2, 0.2], specularColorBlended: [0, 0, 0], specularF90: 1 };
    run(block, { material, sfLandA: 1, sfSnow, vSfWorld: what === 'land' ? place.toArray() : [1, 2, 3], vWxz: [7, 8], tMacro: 0, vViewPosition: v, viewMatrix: M4(camera.matrixWorldInverse), cameraPosition: camera.position.toArray() }, { sfWetAt: (xz) => { asked = xz; return wet; }, texture2D: () => [0.5, 0.5, 0.5, 1] });
    assert.ok(Math.hypot(asked[0] - place.x, asked[1] - place.z) < 1e-6, `${what}: asks at ${asked}`);
    for (const k of ['diffuseColor', 'diffuseContribution']) assert.ok(Math.abs(material[k][0] - (1 - share * wet * (1 - sfSnow))) < 1e-9, `${what}: ${k} ${material[k][0]} at wet ${wet}, snow ${sfSnow}`);
    const k = wet * (1 - sfSnow), near = (x, lo, hi = lo) => x >= lo - 1e-9 && x <= hi + 1e-9, { roughness: r, specularF90: f90, specularColor: [c], specularColorBlended: [b] } = material;
    assert.ok(what === 'runway' ? (k ? near(r, 0.03, 0.2) && near(c, 0.03, 0.06) : near(r, 0.9) && near(c, 0.2)) && b === c : near(r, k ? 0.42 : 0.9) && near(f90, k ? 0.55 : 1), `${what}: sheen at wet ${wet}, snow ${sfSnow}: ${[r, f90, c, b]}`);
  }
}
console.log('PASS wet ground: asked at its place in the scene, darker by its share, snow left alone; the streak of a lamp runs towards the eye in every frame');
