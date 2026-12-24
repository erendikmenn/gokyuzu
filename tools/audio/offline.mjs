#!/usr/bin/env node
// Render the game's own audio graph (src/audio/index.js) offline and silently: an OfflineAudioContext stands in for the
// AudioContext, a scripted flight drives update() at 60 Hz, Math.random is seeded. Same input, same samples, faster than
// real time, nothing reaches a speaker. No server: the page is served from disk by the request router.
//
//   node tools/audio/offline.mjs --out DIR [--ac f16,f22] [--sc states,gear,canopy,flyby,...] [--phone]
//        [--src DIR/audio] [--assets DIR]      (another copy of src/audio and assets/audio, e.g. the frozen "before")
//        [--aircraft DIR]                    (src/aircraft of another branch: its gear and flap times)
//        [--scenarios missions/scenarios.mjs]  (flights with the missions' own sounds; missions/fight.mjs: a recorded one) [--only game|missions]
//
// Writes <ac>_<scenario>.wav (48 kHz stereo float) and .json (segments, one-shots with their start times, loop
// gains per segment, decoded memory and decode time). tools/audio/measure.py turns them into numbers and pictures.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const out = path.resolve(opt('out', 'renders/audio'));
const planes = opt('ac', 'f16,f22,kaan,f35,nf5,f4,a320neo,b737,uh60').split(',');
const names = opt('sc', 'states').split(',');
const book = opt('scenarios', 'scenarios.mjs'), only = opt('only', '');
const { SCENARIOS } = await import(`./${book}`);
const maps = [['/src/audio/', opt('src')], ['/assets/audio/', opt('assets')], ['/src/aircraft/', opt('aircraft')]].filter((m) => m[1]);
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wav': 'audio/wav', '.m4a': 'audio/mp4' };
fs.mkdirSync(out, { recursive: true });

function fileFor(p) {
  for (const [prefix, dir] of maps) if (p.startsWith(prefix)) return path.join(dir, p.slice(prefix.length));
  return path.join(ROOT, p);
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
let failed = 0;
async function render(id, name) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') errors.push(m.text()); });
  await page.route('**/*', (r) => {
    const p = decodeURIComponent(new URL(r.request().url()).pathname);
    if (p === '/') return r.fulfill({ contentType: 'text/html', body: '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>' });
    const f = fileFor(p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await page.goto('http://gokyuzu.test/');
  const res = await page.evaluate(async ({ id, name, phone, book, only }) => {
    let seed = 20261222;
    Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: true, isActive: true } });
    if (phone) history.replaceState(0, '', '/?bass=1');
    const { SCENARIOS } = await import(`/tools/audio/${book}`);
    const spec = (await import(`/src/aircraft/${id}/spec.js`)).default;
    const sc = SCENARIOS[name](spec);
    const SR = 48000, OAC = window.OfflineAudioContext;
    const ctx = new OAC(2, Math.ceil(sc.dur * SR), SR);
    const halt = ctx.suspend.bind(ctx), go = ctx.resume.bind(ctx);
    Object.defineProperty(ctx, 'state', { get: () => 'running' });
    ctx.suspend = ctx.resume = () => Promise.resolve();
    window.AudioContext = function () { return ctx; };
    // which file a buffer came from, how long decoding took, how much memory the PCM needs
    const names = new WeakMap(), files = new WeakMap();
    const stat = { pending: 0, decodeMs: 0, bytes: 0, count: 0, list: {} };
    const read = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () { const b = await read.call(this); names.set(b, new URL(this.url).pathname.replace(/^\/assets\/audio\/|\.\w+$/g, '')); return b; };
    const dec = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (data) {
      const n = names.get(data), size = data.byteLength; stat.pending++; const t0 = performance.now();
      return dec.call(this, data).then((b) => { files.set(b, n); stat.count++; stat.bytes += b.length * b.numberOfChannels * 4; stat.list[n] = [size, b.length * 4]; return b; })
        .finally(() => { stat.pending--; stat.decodeMs += performance.now() - t0; });
    };
    const shots = [];
    const st0 = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      const n = files.get(this.buffer);
      if (n && !this.loop) shots.push({ t: +(Math.max(ctx.currentTime, a[0] || 0)).toFixed(3), file: n });
      return st0.apply(this, a);
    };
    const THREE = await import('three');
    const { createAudioSystem } = await import('/src/audio/index.js');
    const audio = createAudioSystem({ settings: false });
    audio.start();
    if (only !== 'missions') await audio.loadAircraft(id);
    const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    for (let quiet = 0, i = 0; quiet < 12 && i < 4000; i++) { await new Promise((r) => setTimeout(r, 10)); quiet = stat.pending || (only !== 'missions' && audio.debug().layers.some((l) => !l.loaded)) ? 0 : quiet + 1; }
    const missing = (only === 'missions' ? [] : audio.debug().layers).filter((l) => !l.loaded).map((l) => l.id);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000);
    const step = 1 / 60, segs = {}; let cpu = 0, calls = 0;
    // a flight with the missions' own sounds: their system as the mission runtime makes it (src/missions/systems/sound/index.js)
    let sys = null; const M = sc.mission, sample = { roll: 0 }, rig = { view: 'exterior' }, env = { sys: {}, cat: spec.category, groundAt: () => 0 };
    if (M && only !== 'game') { sys = (await import('/src/missions/systems/sound/index.js')).create({ mission: M, env, state: { cameraRig: rig }, camera, audio, touch: phone, flight: () => sc.flight, voiced: sc.voiced, say: sc.say }); await sys.prepare(); sys.reset({ x: 0, z: 0, heading: 0 }); }
    if (M) sc.sound = sys || { play() {}, loop() {}, quiet() {} };
    const flight = sc.flight, frame = async (t) => {
      const o = sc.at(t, step, camera, audio) || {};
      const c0 = performance.now();
      if (sys) { rig.view = o.view || 'exterior'; sample.roll = flight.roll; env.sys.air = sc.air; env.sys.combat = sc.combat; sys.update(step, sample, 'run'); }
      audio.update(step, flight, { camera, view: o.view || 'exterior', resetting: false, ...(o.opts || {}) });
      cpu += performance.now() - c0; calls++;
      await tick();
      const g = sc.segs.find((s) => t >= s.t1 - 2 * step && t < s.t1 - step + 1e-6);
      if (g && !segs[g.id]) segs[g.id] = Object.fromEntries(audio.debug().layers.filter((l) => l.g > 0.002).map((l) => [l.id, [l.g, l.rate, l.ext, l.int]]));
    };
    const chain = (k) => { const t = k * step; if (t < sc.dur - 0.005) halt(t).then(async () => { try { await frame(t); } finally { chain(k + 1); go(); } }); };
    chain(1);
    await frame(0);
    const t0 = performance.now();
    const buf = await ctx.startRendering();
    const ms = performance.now() - t0;
    const L = buf.getChannelData(0), R = buf.getChannelData(1), pcm = new Float32Array(L.length * 2);
    for (let i = 0; i < L.length; i++) { pcm[2 * i] = L[i]; pcm[2 * i + 1] = R[i]; }
    let bin = ''; const u8 = new Uint8Array(pcm.buffer);
    for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    return { b64: btoa(bin), meta: { id, scenario: name, dur: sc.dur, segs: sc.segs, marks: sc.marks || [], captions: sc.captions || [], gains: segs, shots, missing, trace: audio.trace.slice(), renderMs: Math.round(ms), updateUs: Math.round(1000 * cpu / calls),
      decode: { files: stat.count, ms: Math.round(stat.decodeMs), pcmMB: +(stat.bytes / 1048576).toFixed(2), list: stat.list } } };
  }, { id, name, book, only, phone: args.includes('--phone') });
  const pcm = Buffer.from(res.b64, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(48000, 24); h.writeUInt32LE(48000 * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  const base = path.join(out, `${id}_${name}${only && '_' + only}`);
  fs.writeFileSync(base + '.wav', Buffer.concat([h, pcm]));
  fs.writeFileSync(base + '.json', JSON.stringify({ ...res.meta, errors }));
  if (errors.length || res.meta.missing.length) failed++;
  console.log(`${id} ${name}: ${res.meta.dur} s in ${res.meta.renderMs} ms, ${res.meta.decode.files} files ${res.meta.decode.pcmMB} MB${res.meta.missing.length ? ' MISSING ' + res.meta.missing : ''}${errors.length ? ' ERR ' + errors.slice(0, 3).join(' | ') : ''}`);
  await page.close();
}
const jobs = planes.flatMap((id) => names.filter((n) => SCENARIOS[n]).map((n) => [id, n]));
await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = jobs.shift());) { try { await render(...j); } catch (e) { failed++; console.log(j.join(' '), 'FAILED', e.message.split('\n')[0]); } } }));
await browser.close();
process.exit(failed ? 1 : 0);
