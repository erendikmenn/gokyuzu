// Renderer backend adapter (src/core/renderer-backend.js; docs/perf/webgpu-port.md): which renderer a page / query asks
// for, the WebGL wrapper reading exactly what main.js / the texture policy / the probe read before, the node-path port
// registry's keys, the perf probe with a backend (draw calls, programs, GPU timer, `rb` / `dz` dev fields), and the
// node-only modules staying out of the default page. Run: node tests/renderer-backend.test.mjs (no browser).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCardTime } from '../src/core/card-time.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const B = await import('../src/core/renderer-backend.js');
const { createPerfProbe } = await import('../src/core/perf-telemetry.js');
const { registerPort, findPort, materialKey, refreshState, invalidateBindings, watchVersion } = await import('../src/core/node-ports.js');

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const q = (s) => new URLSearchParams(s);
const info = console.info; console.info = () => {};

// which renderer
const glThree = { WebGLRenderer: function () {} }, nodeThree = { WebGPURenderer: function () {} };
check('default page (three.module.js): always WebGLRenderer, whatever ?renderer says',
  B.rendererRequest(q(''), glThree) === 'webgl' && B.rendererRequest(q('renderer=webgpu'), glThree) === 'webgl' && B.rendererRequest(q('renderer=webgl2n'), glThree) === 'webgl');
check('node page (three.webgpu.js): webgpu by default, webgl2n on request, anything else → webgpu',
  B.rendererRequest(q(''), nodeThree) === 'webgpu' && B.rendererRequest(q('renderer=webgl2n'), nodeThree) === 'webgl2n' && B.rendererRequest(q('renderer=xyz'), nodeThree) === 'webgpu');
let threw = false;
try { await B.createNodeBackend({ request: 'webgpu' }); } catch { threw = true; }
check('no node backend registered (default page): createNodeBackend refuses', threw);

// WebGL wrapper
const props = new Map();
const gl = { tag: 'gl' };
const renderer = { capabilities: { logarithmicDepthBuffer: true, maxTextureSize: 16384 }, info: { programs: new Array(42), render: { calls: 512 } },
  properties: { get: (t) => props.get(t) || {} }, getContext: () => gl };
const be = B.wrapWebGL(renderer);
const t1 = { version: 3 }, t2 = { version: 2 }, t3 = { version: 1 };
props.set(t1, { __webglTexture: {}, __version: 3 }); props.set(t2, { __webglTexture: {}, __version: 1 });
check('WebGL wrapper: kind / api / depth from the renderer', be.kind === 'webgl' && be.api === 'webgl' && !be.isNode && be.depth === 'log' && be.renderer === renderer);
check('WebGL wrapper: programs = info.programs.length, draw calls = info.render.calls, max texture size', be.programCount() === 42 && be.drawCalls() === 512 && be.maxTextureSize() === 16384);
check('WebGL wrapper: texture ready = uploaded at its current version', be.textureReady(t1) && !be.textureReady(t2) && !be.textureReady(t3));
check('WebGL wrapper: GL context, GPU timer through the given GL timer factory, dev fields rb=gl dz=l',
  be.gl() === gl && be.createGpuTimer((g) => ({ kind: 'gl', g })).g === gl && be.createGpuTimer(null) === null
  && JSON.stringify(be.devFields()) === '{"rb":"gl","dz":"l"}');

// flat varyings: the first corner where the browser can be told so
{
  const told = [], ext = { FIRST_VERTEX_CONVENTION_WEBGL: 0x8E4D, provokingVertexWEBGL: (m) => told.push(m) };
  check('flat varyings: the first corner with WEBGL_provoking_vertex, untouched without it or on a lost context', B.firstVertexFlat({ getExtension: (n) => (n === 'WEBGL_provoking_vertex' ? ext : null) }) === true && told.join() === String(0x8E4D)
    && B.firstVertexFlat({ getExtension: () => null }) === false && B.firstVertexFlat({ getExtension() { throw new Error('lost'); } }) === false);
}
// a browser that hands out a lost context, or none, at first
{
  const slept = [], sleep = async (ms) => { slept.push(ms); }, made = (states) => { let i = 0; return () => { const s = states[Math.min(i++, states.length - 1)]; if (s === 'throws') throw new TypeError('precision'); return { n: i, getContext: () => ({ isContextLost: () => s === 'lost' }) }; }; };
  const now1 = await B.startRenderer(made(['ok']), { sleep }), none = slept.length;
  const later = await B.startRenderer(made(['throws', 'lost', 'ok']), { sleep }), waits = slept.join(), never = await B.startRenderer(made(['lost']), { sleep });
  let err = ''; try { await B.startRenderer(made(['throws']), { sleep }); } catch (e) { err = e.message; }
  check('start: a live context at once, no wait; else a new canvas after a pause, at most four; then the renderer as it is, or its error', now1.n === 1 && none === 0 && later.n === 3 && waits === '250,500' && never.n === 4 && err === 'precision', JSON.stringify([now1.n, none, later.n, waits, never.n, err]));
}

// after state.reset() three must know the five unpack values again without asking the context (an answer costs whole frames)
{
  const names = ['UNPACK_ROW_LENGTH', 'UNPACK_IMAGE_HEIGHT', 'UNPACK_SKIP_PIXELS', 'UNPACK_SKIP_ROWS', 'UNPACK_SKIP_IMAGES'];
  let known = {}, asked = 0, resets = 0;   // (WebGLState's own bookkeeping: getParameter reads the record, reset empties it)
  const g = Object.fromEntries(names.map((n, i) => [n, 3000 + i]));
  const state = { getParameter(n) { if (known[n] === undefined) asked++; return known[n] ?? 0; }, pixelStorei(n, v) { known[n] = v; }, reset() { resets++; known = {}; } };
  const r = { ...renderer, state, getContext: () => g, resetState() { state.reset(); } };
  const read = () => names.map((n) => state.getParameter(g[n]));
  const plain = (() => { state.reset(); read(); const n = asked; asked = 0; return n; })();
  B.wrapWebGL(r); read();
  const first = asked; state.pixelStorei(g.UNPACK_ROW_LENGTH, 512); r.resetState();
  check('unpack values: three asks the context five times after a reset, and not once through the wrapper', plain === 5 && first === 0 && read().every((v) => v === 0) && asked === 0 && resets === 2, `${plain} ${first} ${asked} ${resets}`);
  const src = fs.readFileSync(path.join(ROOT, 'node_modules/three/src/renderers/webgl/WebGLState.js'), 'utf8'), body = src.slice(src.indexOf('function reset()'));
  check('three\'s reset still leaves 0 in all five', names.every((n) => body.includes(`gl.pixelStorei( gl.${n}, 0 );`)), String(body.length));
  const cp = fs.readFileSync(path.join(ROOT, 'node_modules/three/src/renderers/WebGLRenderer.js'), 'utf8'), asks = [...cp.matchAll(/state\.getParameter\( _gl\.(\w+) \)/g)].map((m) => m[1]);
  check('three asks for nothing else on the way', asks.length > 0 && asks.every((n) => names.includes(n)), asks.join());
}

// port registry keys
const proto = { customProgramCacheKey() { return ''; } };
const mk = (o) => Object.assign(Object.create(proto), { userData: {} }, o);
const mA = mk({ name: 'sf-sky' }), mB = mk({ name: 'x', customProgramCacheKey: () => 'apt-bias-2-apt-apron' }), mC = mk({ name: 'x', userData: { nodeKey: 'ada-water' }, customProgramCacheKey: () => 'k' });
check('port key: userData.nodeKey, else an own customProgramCacheKey(), else the name', materialKey(mA) === 'sf-sky' && materialKey(mB) === 'apt-bias-2-apt-apron' && materialKey(mC) === 'ada-water');
registerPort('sf-sky', () => 'sky'); registerPort(/^apt-bias-/, () => 'bias');
check('port lookup: exact string and RegExp', findPort(mA).factory() === 'sky' && findPort(mB).factory() === 'bias' && findPort(mC) === null);

// refresh policy (node-backend.js installRefreshPolicy; docs/perf/webgpu-port.md "Refresh")
{
  registerPort('rp-default', () => 'd'); registerPort('rp-observe', () => 'o', 'observe port', { refresh: 'observe', shared: ['uTime'] });
  const pd = findPort(mk({ name: 'rp-default' })), po = findPort(mk({ name: 'rp-observe' }));
  check('port registry: refresh "frame" by default, "observe" with its shared names on request',
    pd.refresh === 'frame' && pd.shared.length === 0 && po.refresh === 'observe' && po.shared[0] === 'uTime');
  const e0 = refreshState.epoch; invalidateBindings();
  check('bindings epoch: invalidateBindings() moves it', refreshState.epoch === e0 + 1);

  // material uniform snapshot: once per material per render id, a version that moves on a real change only
  class V { constructor(x) { this.x = x; } equals(o) { return o.x === this.x; } clone() { return new V(this.x); } copy(o) { this.x = o.x; return this; } }
  const listeners = [];
  const tex = { isTexture: true, version: 1, addEventListener: (t, f) => listeners.push(f) };
  const shared = { uTime: { value: 0 } };
  const m = { uniforms: { uA: { value: 1 }, uV: { value: new V(1) }, uT: { value: tex }, uArr: { value: [new V(1), 2] } },
    userData: { uniforms: { uB: { value: 0.5 }, uTime: shared.uTime } } };
  const skip = new Set(['uTime']);
  let id = 1;
  const v0 = watchVersion(m, id, skip);
  const same = () => watchVersion(m, ++id, skip);
  const r = [];
  r.push(same() === v0);   // nothing changed
  shared.uTime.value = 5; r.push(same() === v0);   // a shared (render-group) name: not watched
  m.uniforms.uA.value = 2; const v1 = watchVersion(m, ++id, skip); r.push(v1 > v0);   // number
  m.uniforms.uA.value = 3; r.push(watchVersion(m, id, skip) === v1);   // same render id: no re-snapshot
  r.push(same() > v1);
  let v = same(); m.uniforms.uV.value.x = 2; r.push(same() > v);   // vector changed in place
  v = same(); tex.version++; r.push(same() > v);   // texture version (late image / needsUpdate)
  v = same(); listeners.forEach((f) => f()); r.push(same() > v);   // texture disposed
  v = same(); m.uniforms.uT.value = { isTexture: true, version: 1, addEventListener() {} }; r.push(same() > v);   // texture swapped
  v = same(); m.uniforms.uArr.value[0].x = 7; r.push(same() > v);   // array element
  v = same(); m.userData.uniforms.uB.value = 0.75; r.push(same() > v);   // userData.uniforms
  v = same(); m.uniforms.uA = { value: 3 }; r.push(same() > v);   // { value } holder replaced (same value)
  v = same(); m.uniforms.uNew = { value: 1 }; r.push(same() > v);   // uniform added
  v = same(); r.push(same() === v);
  check('observe snapshot: moves on numbers, vectors in place, texture version / dispose / swap, arrays, userData.uniforms, replaced or added holders; not on shared names or within one render',
    r.every(Boolean), r.map((x) => (x ? 1 : 0)).join(''));
}

// the policy wrapper on a fake renderer: three's decision passes through; an epoch bump gives every draw one FULL;
// an 'observe' material's change gives its draw one FULL; frame ports keep three's answer (hasNode FULL)
{
  const { installRefreshPolicy } = await import('../src/core/node-backend.js');
  const FULL = 2, SHARED = 1, NONE = 0;
  let answer = NONE;
  const nodes = { nodeFrame: { renderId: 1 }, needsRefresh() { return answer; } };
  installRefreshPolicy({ _nodes: nodes });
  const obsMon = { watchSkip: new Set(), watchShared: () => { sharedChecks++; } };
  let sharedChecks = 0;
  const mat = { uniforms: { uA: { value: 1 } } };
  const roObs = { material: mat, getMonitor: () => obsMon };
  const roPlain = { material: {}, getMonitor: () => ({}) };
  const frame = () => { nodes.nodeFrame.renderId++; return [nodes.needsRefresh(roObs), nodes.needsRefresh(roPlain)]; };
  const r = [];
  const first = frame(); r.push(first[0] === FULL && first[1] === FULL && sharedChecks === 1);   // first sight: FULL once (epoch), shared check once
  answer = SHARED; let f = frame(); r.push(f[0] === SHARED && f[1] === SHARED);   // three's answer passes through
  answer = NONE; f = frame(); r.push(f[0] === NONE && f[1] === NONE);
  mat.uniforms.uA.value = 2; f = frame(); r.push(f[0] === FULL && f[1] === NONE);   // observed change: that draw only
  f = frame(); r.push(f[0] === NONE);   // once
  invalidateBindings(); f = frame(); r.push(f[0] === FULL && f[1] === FULL);   // epoch: every draw once
  f = frame(); r.push(f[0] === NONE && f[1] === NONE && sharedChecks === 1);
  answer = FULL; f = frame(); r.push(f[0] === FULL && f[1] === FULL);   // three's FULL (hasNode: 'frame' ports) stays
  check('refresh policy wrapper: passes three through, one FULL per draw after an epoch bump, one FULL for an observed change of that draw\'s material, keeps three\'s FULL',
    r.every(Boolean), r.map((x) => (x ? 1 : 0)).join(''));
}

// dynamic instancing (node-backend.js installInstancingRule, installed with the policy above): three's per-draw FULL
// rule kept for static objects only; the observer class a node material builds is the one patched
{
  const THREE = await import('three');
  const { NodeMaterial, NodeMaterialObserver } = await import('three/webgpu');
  const im = (dyn, st) => {
    const o = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 2);
    if (dyn) o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (st) o.static = true;
    return o;
  };
  const obs = new NodeMaterial().setupObserver({ material: new NodeMaterial(), object: im(true, false), context: {} });
  check('dynamic instancing: a node material\'s observer is the patched NodeMaterialObserver; FULL every draw only for a static object (equals() decides otherwise)',
    obs instanceof NodeMaterialObserver && obs.hasDynamicInstancing(im(true, false)) === false && obs.hasDynamicInstancing(im(true, true)) === true
    && obs.hasDynamicInstancing(im(false, true)) === false && obs.hasDynamicInstancing(new THREE.Mesh()) === false);
}

// three r187 assumptions the policy wraps (re-check on a three upgrade: node_modules/three)
{
  const T = (f) => fs.readFileSync(path.join(ROOT, 'node_modules/three/src', f), 'utf8');
  const obs = T('materials/nodes/manager/NodeMaterialObserver.js'), nm = T('renderers/common/nodes/NodeManager.js'), rr = T('renderers/common/Renderer.js');
  check('three: observer FULL on hasNode / dynamic instancing / first use, SHARED once per observer per render, NONE otherwise',
    /if \( this\.hasNode \|\| this\.hasAnimation \|\| this\.hasDynamicInstancing\( renderObject\.object \) \|\| this\.firstInitialization\( renderObject \)/.test(obs)
    && /if \( this\.renderId !== renderId \)/.test(obs) && /refreshType = RenderObjectRefreshType\.SHARED/.test(obs));
  check('three: renderer._nodes.nodeFrame is the frame the monitors get (renderId), render objects have getMonitor(), FULL = 2',
    /getNodeFrame\( renderer = this\.renderer[^)]*\) \{\s*const nodeFrame = this\.nodeFrame;/.test(nm) && /getMonitor\(\) \{/.test(T('renderers/common/RenderObject.js'))
    && /RenderObjectRefreshType = \{[^}]*FULL: 2/.test(T('constants.js')));
  check('three: the renderer asks renderer._nodes.needsRefresh(renderObject) (NodeManager → the render object\'s monitor)',
    (rr.match(/this\._nodes\.needsRefresh\( renderObject \)/g) || []).length >= 2 && /needsRefresh\( renderObject \) \{[\s\S]{0,200}monitor\.needsRefresh\( renderObject, nodeFrame \)/.test(nm));
  check('three: SHARED refresh updates the nodes and uploads the shared (render-group) uniform groups only',
    /RenderObjectRefreshType\.SHARED \) \{\s*this\._nodes\.updateBefore\( renderObject \);\s*this\._nodes\.updateForRender\( renderObject \);\s*this\._bindings\.updateSharedForRender\( renderObject \);/.test(rr));
  check('three: equals() compares an instanced mesh\'s instanceMatrix / instanceColor identity and version (the dynamic-instancing rule is off), static objects skip equals(), attributes upload on a version change',
    /renderObjectData\.instanceMatrix !== object\.instanceMatrix \|\|\s*renderObjectData\.instanceMatrixVersion !== object\.instanceMatrix\.version \|\|\s*renderObjectData\.instanceColor !== object\.instanceColor \|\|\s*renderObjectData\.instanceColorVersion !== instanceColorVersion/.test(obs)
    && /if \( isStatic \|\| isBundle \)\s*return refreshType;/.test(obs)
    && /data\.version < attribute\.version \|\| attribute\.usage === DynamicDrawUsage/.test(T('renderers/common/Attributes.js')));
}

// probe with a node backend (fake): draw calls and programs from the backend, dev fields carry rb / dz
{
  const canvas = { width: 1280, height: 720 };
  const r = { domElement: canvas, getPixelRatio: () => 1, shadowMap: { enabled: true }, info: { render: { calls: 1, drawCalls: 300, triangles: 1e6 }, memory: { programs: 90, geometries: 10, textures: 5 } } };
  let begun = 0, busy = false;
  const timer = { kind: 'wg', get busy() { return busy; }, begin() { begun++; return busy = true; }, end() {}, poll() { busy = false; return 7; }, reset() {} };
  const nb = { isNode: true, gl: () => null, programCount: () => r.info.memory.programs, drawCalls: () => r.info.render.drawCalls, createGpuTimer: () => timer,
    devFields: () => ({ rb: 'wg', dz: 'r' }), maxTextureSize: () => 8192 };
  const st = { readyAt: 1, t0: 0, quality: { id: 'high', deviceClass: 'desktop' } };
  const card = createCardTime(nb.createGpuTimer()), probe = createPerfProbe({ renderer: r, backend: nb, state: st, card, now: () => 0 });
  let ts = 1000;
  for (let i = 0; i < 70; i++) { card.begin(); card.end(); card.read(); ts += 16.7; probe.frame(ts, 'flight', ts, ts + 1, ts + 2); }
  const m = probe.minute();
  check('probe with a node backend: draw calls from backend.drawCalls(), programs from backend.programCount(), mpx from the canvas',
    m.dcl === 300 && m.prg === 90 && m.mpx === '1', `dcl ${m.dcl} prg ${m.prg} mpx ${m.mpx}`);
  check('probe with a node backend: GPU timer from the backend (1 frame in 7, 1 in 35 counted), kind in pl', begun === 10 && m.hg.split('.').reduce((a, b) => a + +b, 0) === 2 && card.ms === 7 && probe.loadFields().gk === 'wg', `begun ${begun}`);
  const d = await probe.deviceFields();
  check('dev fields on WebGPU: rb / dz from the backend, max texture size without a GL context', d.rb === 'wg' && d.dz === 'r' && d.mt === '8' && d.gk === 'wg', JSON.stringify(d));
}

// node-only modules stay out of the default pages: outside the node-only files, no module of src/ imports three/tsl,
// three/webgpu or a node-only module (statically, re-exported or with import()); node-entry.js is the only way in
{
  const NODE_ONLY = (f) => /^src\/core\/(node-[\w-]+|three-node)\.js$/.test(f) || /\/node\//.test(f);
  const files = [];
  const walk = (dir) => { for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const f = `${dir}/${e.name}`; if (e.isDirectory()) walk(f); else if (f.endsWith('.js')) files.push(f); } };
  walk('src');
  const bad = [];
  for (const f of files) {
    if (NODE_ONLY(f)) continue;
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s*)['"]([^'"]+)['"]/gm)) {
      const spec = m[1];
      if (/^three\/(tsl|webgpu)$/.test(spec)) bad.push(`${f} → ${spec}`);
      else if (spec.startsWith('.') && NODE_ONLY(path.relative(ROOT, path.resolve(ROOT, path.dirname(f), spec)))) bad.push(`${f} → ${spec}`);
    }
  }
  check(`default pages: none of ${files.length} shared modules imports three/tsl, three/webgpu or a node-only module`, files.length > 100 && !bad.length, bad.join(' '));
  // (a name that the shim lacks stops the whole page: `import { X } from 'three'` in any module it reaches)
  const shim = fs.readFileSync(path.join(ROOT, 'src/core/three-node.js'), 'utf8'), names = new Set([...Object.keys(await import('three/webgpu')), ...[...shim.matchAll(/^export (?:const|function|class) (\w+)/gm)].map((m) => m[1])]), lacks = [];
  for (const f of files) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/^import\s*\{([^}]*)\}\s*from\s*'three'/gm)) for (const n of m[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) if (!names.has(n)) lacks.push(`${f} → ${n}`);
  check('every name taken from three by itself is there on the node pages too', names.size > 300 && !lacks.length, lacks.join(' '));
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), gpu = fs.readFileSync(path.join(ROOT, 'gpu.html'), 'utf8');
  check('index.html keeps three.module.js; gpu.html maps three → the node shim and never names three.module.js',
    /"three": "\.\/node_modules\/three\/build\/three\.module\.js"/.test(idx) && !/three\.module\.js/.test(gpu) && /"three": "\.\/src\/core\/three-node\.js"/.test(gpu));
}

console.info = info;
let failed = 0;
console.log('\n=== renderer backend ' + '='.repeat(60));
for (const x of rows) { if (!x.ok) failed++; console.log(`${x.ok ? 'PASS' : 'FAIL'}  ${x.name.padEnd(110)} ${x.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
