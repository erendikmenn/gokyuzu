// Renderer backend adapter (src/core/renderer-backend.js; docs/perf/webgpu-port.md): which renderer a page / query asks
// for, the WebGL wrapper reading exactly what main.js / the texture policy / the probe read before, the node-path port
// registry's keys, the perf probe with a backend (draw calls, programs, GPU timer, `rb` / `dz` dev fields), and the
// node-only modules staying out of the default page. Run: node tests/renderer-backend.test.mjs (no browser).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const B = await import('../src/core/renderer-backend.js');
const { createPerfProbe } = await import('../src/core/perf-telemetry.js');
const { registerPort, findPort, materialKey } = await import('../src/core/node-ports.js');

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

// port registry keys
const proto = { customProgramCacheKey() { return ''; } };
const mk = (o) => Object.assign(Object.create(proto), { userData: {} }, o);
const mA = mk({ name: 'sf-sky' }), mB = mk({ name: 'x', customProgramCacheKey: () => 'apt-bias-2-apt-apron' }), mC = mk({ name: 'x', userData: { nodeKey: 'ada-water' }, customProgramCacheKey: () => 'k' });
check('port key: userData.nodeKey, else an own customProgramCacheKey(), else the name', materialKey(mA) === 'sf-sky' && materialKey(mB) === 'apt-bias-2-apt-apron' && materialKey(mC) === 'ada-water');
registerPort('sf-sky', () => 'sky'); registerPort(/^apt-bias-/, () => 'bias');
check('port lookup: exact string and RegExp', findPort(mA).factory() === 'sky' && findPort(mB).factory() === 'bias' && findPort(mC) === null);

// probe with a node backend (fake): draw calls and programs from the backend, dev fields carry rb / dz
{
  const canvas = { width: 1280, height: 720 };
  const r = { domElement: canvas, getPixelRatio: () => 1, shadowMap: { enabled: true }, info: { render: { calls: 1, drawCalls: 300, triangles: 1e6 }, memory: { programs: 90, geometries: 10, textures: 5 } } };
  let begun = 0;
  const timer = { kind: 'wg', busy: false, begin() { begun++; return true; }, end() {}, poll: () => -1, reset() {} };
  const nb = { isNode: true, gl: () => null, programCount: () => r.info.memory.programs, drawCalls: () => r.info.render.drawCalls, createGpuTimer: () => timer,
    devFields: () => ({ rb: 'wg', dz: 'r' }), maxTextureSize: () => 8192 };
  const st = { readyAt: 1, t0: 0, quality: { id: 'high', deviceClass: 'desktop' } };
  const probe = createPerfProbe({ renderer: r, backend: nb, state: st, now: () => 0 });
  let ts = 1000;
  for (let i = 0; i < 62; i++) { probe.gpuBegin('flight'); probe.gpuEnd(); ts += 16.7; probe.frame(ts, 'flight', ts, ts + 1, ts + 2); }
  const m = probe.minute();
  check('probe with a node backend: draw calls from backend.drawCalls(), programs from backend.programCount(), mpx from the canvas',
    m.dcl === 300 && m.prg === 90 && m.mpx === '1', `dcl ${m.dcl} prg ${m.prg} mpx ${m.mpx}`);
  check('probe with a node backend: GPU timer from the backend (sampled 1 frame in 31), kind in pl', begun === 2 && probe.loadFields().gk === 'wg', `begun ${begun}`);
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
