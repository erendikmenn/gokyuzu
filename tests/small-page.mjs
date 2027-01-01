// The whole page in Node: the real index.html module (src/app/main.js) on a made-up browser, for tests of what no part shows alone: a start, a
// flight, the menus over it, the way out. No pictures: the graphics card takes everything and counts what it is asked to draw. The aircraft is
// a box on its wheels, the map has no files of its own (the game then flies over a sea at 0 m, its fields flat).
//   const page = await openPage('?map=sf&aircraft=f16&spawn=…');  await page.until(() => page.game.readyAt, 60);  page.key('KeyG');  await page.fly(5);
//   page.left: where the page asked to go. page.session: the tab's own storage (give it to the next page as `session`). page.cards[0].lose()
import fs from 'node:fs';
import { setupPage, SmallNode, Ev } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';
import { Ctx } from './strict-canvas.mjs';
import { net, seconds } from './small-world.mjs';

const ROOT = new URL('../', import.meta.url), HOST = 'https://example.org';
export const said = { errors: [], warnings: [] };

// ---------------------------------------------------------------- the card
const KNOWN = { TEXTURE0: 33984, TRIANGLES: 4, LINES: 1, POINTS: 0, NO_ERROR: 0, FRAMEBUFFER_COMPLETE: 36053, COLOR_ATTACHMENT0: 36064, NONE: 0, ZERO: 0, ONE: 1, BACK: 1029, FRONT: 1028, TEXTURE_CUBE_MAP_POSITIVE_X: 34069, MAX_TEXTURE_SIZE: 3379,
  UNSIGNED_BYTE: 5121, UNSIGNED_SHORT: 5123, UNSIGNED_INT: 5125, FLOAT: 5126, HALF_FLOAT: 5131, DEPTH_BUFFER_BIT: 256, STENCIL_BUFFER_BIT: 1024, COLOR_BUFFER_BIT: 16384, VERSION: 7938, SCISSOR_BOX: 3088, VIEWPORT: 2978 };
export class Card {
  constructor(canvas, options) {
    this.canvas = canvas; this.draws = 0; this.lostNow = false;
    const names = new Map(Object.entries(KNOWN)), me = this; let next = 0x100000;
    const answers = {
      getContextAttributes: () => ({ alpha: false, depth: true, stencil: false, antialias: false, ...options }), isContextLost: () => me.lostNow, getError: () => 0,
      getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext: () => me.lose(), restoreContext: () => me.restore() } : n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91b1 } : /anisotropic/.test(n) ? { MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff, TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe }
        : /^(EXT_color_buffer_float|EXT_color_buffer_half_float|OES_texture_float_linear)$/.test(n) ? {} : null),
      getSupportedExtensions: () => [], getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), getProgramParameter: (_, n) => (n === names.get('LINK_STATUS') || n === 0x91b1 ? true : 0), getShaderParameter: () => true, getProgramInfoLog: () => '', getShaderInfoLog: () => '',
      getParameter: (n) => { const k = [...names].find(([, v]) => v === n)?.[0] || ''; return /VERSION/.test(k) ? 'WebGL 2.0' : k === 'SCISSOR_BOX' || k === 'VIEWPORT' ? [0, 0, canvas.width, canvas.height] : /MAX_.*UNITS/.test(k) ? 16 : k === 'MAX_SAMPLES' ? 4 : /^MAX_/.test(k) ? 16384 : n === 0x84ff ? 16 : /RENDERER|VENDOR/.test(k) ? 'Small Card' : 0; },
      checkFramebufferStatus: () => 36053, clientWaitSync: () => names.get('ALREADY_SIGNALED') ?? 0, getSyncParameter: () => names.get('SIGNALED') ?? 1, readPixels() {}, getUniformBlockIndex: () => 0, getActiveUniformBlockParameter: () => 0, getAttribLocation: () => 0,
    };
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) answers[n] = () => { if (!me.lostNow) me.draws++; };
    this.gl = new Proxy(this, { get(t, k) {
      if (k === 'canvas') return canvas;
      if (typeof k !== 'string') return undefined;
      if (k === 'drawingBufferWidth') return canvas.width; if (k === 'drawingBufferHeight') return canvas.height;
      if (k in answers) return answers[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, next += 64); return names.get(k); }
      if (k[0] === '_') return undefined;   // (what the game keeps on it)
      return (answers[k] = /^create/.test(k) || k === 'fenceSync' || k === 'getUniformLocation' ? () => (me.lostNow ? null : {}) : () => undefined);
    }, set: (t, k, v) => { answers[k] = v; return true; }, has: (t, k) => typeof k === 'string' && k[0] !== '_' });
  }
  lose() { if (this.lostNow) return; this.lostNow = true; setTimeout(() => this.canvas.dispatchEvent(new Ev('webglcontextlost', { bubbles: false, statusMessage: '' })), 0); }
  restore() { if (!this.lostNow) return; setTimeout(() => { this.lostNow = false; this.canvas.dispatchEvent(new Ev('webglcontextrestored', { bubbles: false })); }, 0); }
}
export const cards = [];
SmallNode.prototype.getContext = function (kind, o) {
  if (this.tagName !== 'CANVAS') return null;
  if (kind === '2d') return (this._2d ??= new Ctx(this));
  if (kind !== 'webgl2') return null;
  if (!this._gl) { this._gl = new Card(this, o); cards.push(this._gl); }
  return this._gl.gl;
};
Object.defineProperty(SmallNode.prototype, 'content', { configurable: true, get() { return this.tagName === 'TEMPLATE' ? this : undefined; }, set(v) { Object.defineProperty(this, 'content', { value: v, writable: true, configurable: true }); } });
globalThis.ProgressEvent = class extends Ev {};
Object.assign(SmallNode.prototype, { // <dialog>
  show() { this.open = true; }, showModal() { this.modal = true; if (this.open) throw new Error('InvalidStateError: the dialog is open'); if (!this.isConnected) throw new Error('InvalidStateError: the dialog is not on the page'); this.open = true; },
  close(v) { if (!this.open) return; this.open = false; this.returnValue = v; setTimeout(() => this.dispatchEvent(new Ev('close', { bubbles: false })), 0); },
});
/** A picture that comes (1 × 1); it can also be put on the page. */
globalThis.Image = class extends SmallNode {
  constructor() { super('img'); this.complete = false; this.width = this.height = this.naturalWidth = this.naturalHeight = 0; }
  set src(v) { this._src = String(v); setTimeout(() => { this.complete = true; this.width = this.height = this.naturalWidth = this.naturalHeight = 1; this.dispatchEvent(new Ev('load', { bubbles: false })); }, 0); }
  get src() { return this._src || ''; }
  async decode() {}
};
globalThis.Option = class extends SmallNode { constructor(text = '', value = text) { super('option'); this.textContent = text; this.value = value; } };
SmallNode.prototype.add = function (o) { this.appendChild(o); };   // (of a <select>)
Object.defineProperty(SmallNode.prototype, 'options', { get() { return this.querySelectorAll('option'); } });
for (const [k, side] of [['clientWidth', 'innerWidth'], ['clientHeight', 'innerHeight']]) Object.defineProperty(SmallNode.prototype, k, { get() { return globalThis.window[side]; } });   // (every box fills the window)
{ // `a > b` in selectors, fragments
  const P = SmallNode.prototype, put = P.appendChild, before = P.insertBefore;
  P.matches = function (sel) { return sel.split(',').some((s) => { const p = s.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/), up = (n, k) => { if (!n || !n._m || !n._m(p[k])) return false; if (!k) return true; if (p[k - 1] === '>') return up(n.parentNode, k - 2); for (let a = n.parentNode; a; a = a.parentNode) if (up(a, k - 1)) return true; return false; }; return up(this, p.length - 1); }); };
  P.appendChild = function (n) { if (n.tagName !== '#FRAGMENT') return put.call(this, n); for (const c of [...n.childNodes]) put.call(this, c); return n; };
  P.insertBefore = function (n, r) { if (n.tagName !== '#FRAGMENT') return before.call(this, n, r); for (const c of [...n.childNodes]) before.call(this, c, r); return n; };
}
SmallNode.prototype.toDataURL = () => 'data:image/png;base64,';
SmallNode.prototype.toBlob = (f) => setTimeout(() => f(new Blob(['x'])), 0);
SmallNode.prototype.animate = () => ({ cancel() {}, finish() {}, addEventListener() {}, finished: Promise.resolve() });

// ---------------------------------------------------------------- the sound card: everything goes in, nothing comes out
const param = () => ({ value: 0, setTargetAtTime(v) { if (!Number.isFinite(v)) throw new TypeError(`AudioParam: ${v}`); this.value = v; }, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
const sound = () => { const p = {}, n = new Proxy({}, { get: (_, k) => (k in p ? p[k] : k === 'connect' ? (x) => x : /^(gain|frequency|Q|detune|playbackRate|pan|delayTime|threshold|knee|ratio|attack|release|position[XYZ]|orientation[XYZ])$/.test(String(k)) ? (p[k] = param()) : k === 'then' ? undefined : () => undefined), set: (_, k, v) => { p[k] = v; return true; } }); return n; };
globalThis.AudioContext = class { constructor() { this.state = 'running'; this.sampleRate = 48000; this.destination = sound(); this.listener = sound(); const t0 = performance.now(); Object.defineProperty(this, 'currentTime', { get: () => (performance.now() - t0) / 1000 });
  for (const k of ['Gain', 'Analyser', 'DynamicsCompressor', 'BiquadFilter', 'BufferSource', 'Oscillator', 'Delay', 'StereoPanner', 'WaveShaper', 'Panner', 'Convolver', 'ChannelSplitter', 'ChannelMerger', 'ConstantSource']) this[`create${k}`] = sound; }
  createBuffer(c, n, rate) { return { duration: n / rate, length: n, numberOfChannels: c, sampleRate: rate, getChannelData: () => new Float32Array(n), copyToChannel() {} }; }
  async decodeAudioData() { return this.createBuffer(1, 4800, 48000); }
  async suspend() { this.state = 'suspended'; } async resume() { this.state = 'running'; } async close() {} addEventListener() {} };

// ---------------------------------------------------------------- the aircraft: a box on its wheels, as a real GLB file
/** The box for an aircraft's spec: its wheels, the pilot's eyes. */
export const aircraftGlb = (spec) => boxGlb({
  // The UH-60 night strips attach to this moving surface.
  ...(spec.stabilator ? { ctl_stabilator: [0, 0, 6] } : {}),
  eye_pilot: [-0.4, 1.2, -4], eye_copilot: [0.4, 1.2, -4], ...Object.fromEntries((spec.contacts || []).map((c) => [c.name || `contact_${c.kind}`, [c.position.x, c.position.y, c.position.z]])) });
export function boxGlb(contacts) {
  const s = [7, 1.5, 7], p = [], idx = [];
  for (const [n, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) {
    const k = p.length / 6; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push(...[0, 1, 2].map((i) => (n[i] + a * u[i] + b * v[i]) * s[i]), ...n); idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const v = Float32Array.from(p), i = Uint16Array.from(idx), bin = Buffer.concat([Buffer.from(v.buffer), Buffer.from(i.buffer)]);
  const nodes = [{ name: 'body', mesh: 0 }, ...Object.entries(contacts).map(([name, translation]) => ({ name, translation }))];
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: nodes.map((_, k) => k) }], nodes, materials: [{ name: 'paint', pbrMetallicRoughness: {} }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }], buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: v.byteLength, byteStride: 24 }, { buffer: 0, byteOffset: v.byteLength, byteLength: i.byteLength }],
    accessors: [{ bufferView: 0, componentType: 5126, count: v.length / 6, type: 'VEC3', min: s.map((x) => -x), max: s }, { bufferView: 0, byteOffset: 12, componentType: 5126, count: v.length / 6, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: i.length, type: 'SCALAR' }] };
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]), j = pad(Buffer.from(JSON.stringify(json)), ' '), b = pad(bin, 0), out = Buffer.alloc(28 + j.length + b.length);
  out.write('glTF', 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(j.length, 12); out.write('JSON', 16); j.copy(out, 20); out.writeUInt32LE(b.length, 20 + j.length); out.write('BIN\0', 24 + j.length); b.copy(out, 28 + j.length);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}

// ---------------------------------------------------------------- the page
const AGENT = { '': 'Mozilla/5.0 (X11; Linux x86_64) Chrome/153.0.0.0', android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1' };
/** Opens the page (one a process: its modules live as long as the page does). */
export async function openPage(search = '', { store = {}, session = {}, files = {}, phone = '' } = {}) {   // phone: 'android' | 'iphone'
  readMarkup();
  const { window: w, document: d } = setupPage({ search, store, coarse: !!phone }), frames = [], tab = new Map(Object.entries(session)), left = [];
  globalThis.sessionStorage = w.sessionStorage = { getItem: (k) => tab.get(k) ?? null, setItem: (k, v) => tab.set(k, String(v)), removeItem: (k) => tab.delete(k) };
  Object.assign(globalThis.location, { replace: (u) => left.push(String(u)), assign: (u) => left.push(String(u)), reload: () => left.push('reload') });
  w.history = globalThis.history = { state: null, replaceState(s, _, u) { this.state = s; if (u) { globalThis.location.search = new URL(u, `${HOST}/`).search; } }, pushState(s) { this.state = s; }, back() {} };
  globalThis.requestAnimationFrame = w.requestAnimationFrame = (f) => { frames.push(f); return frames.length; }; globalThis.cancelAnimationFrame = w.cancelAnimationFrame = () => {};
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: AGENT[phone], platform: phone === 'iphone' ? 'iPhone' : 'Linux x86_64', language: 'tr', languages: ['tr'], hardwareConcurrency: 8, ...(phone !== 'iphone' && { deviceMemory: 8 }), maxTouchPoints: phone ? 5 : 0, onLine: true, userActivation: { hasBeenActive: true }, getGamepads: () => [], sendBeacon: () => true }, configurable: true, writable: true });
  w.AudioContext = globalThis.AudioContext; globalThis.self = globalThis; w.devicePixelRatio = globalThis.devicePixelRatio = phone ? 3 : 1;
  const [W, H] = phone ? [844, 390] : [1280, 720]; globalThis.screen = w.screen = { width: W, height: H }; w.innerWidth = globalThis.innerWidth = W; w.innerHeight = globalThis.innerHeight = H; if (phone) { w.ontouchstart = null; } w.focus = () => {};
  for (const id of ['app', 'hud', 'ui']) { const e = d.createElement('div'); e.id = id; d.body.appendChild(e); }
  d.getElementById = (id) => { const find = (n) => { for (const c of n.children) { if (c.id === id) return c; const r = find(c); if (r) return r; } return null; }; return find(d.body); };
  d.createDocumentFragment = () => new SmallNode('#fragment'); d.exitPointerLock = () => {}; d.fonts = { ready: Promise.resolve(), load: async () => [], check: () => true };
  console.error = (...a) => { said.errors.push(a.map((x) => (x && x.stack) || String(x)).join(' ')); if (process.env.LOUD) console.log('ERROR', ...a); };
  console.warn = (...a) => { said.warnings.push(a.map(String).join(' ')); if (process.env.LOUD) console.log('warn', ...a); };
  if (!process.env.LOUD) { console.log = ((log) => (...a) => { if (!/^\[/.test(String(a[0]))) log(...a); })(console.log); console.info = () => {}; }
  process.on('unhandledRejection', (e) => said.errors.push(`unhandled: ${(e && e.stack) || e}`));
  for (const [k, v] of Object.entries(files)) net.files.set(k, v);
  const made = globalThis.fetch;   // (what is in the repository comes from it; assets/ is never there, as on a fresh clone)
  globalThis.fetch = async (url, o) => {
    const u = new URL(String(url && url.url ? url.url : url), `${HOST}/`), rel = decodeURIComponent(u.protocol === 'file:' ? u.pathname.slice(ROOT.pathname.length) : u.origin === HOST ? u.pathname.slice(1) : '');
    if (!net.down && rel && !/^assets\//.test(rel) && ![...net.files.keys()].some((k) => rel.endsWith(k)) && fs.existsSync(new URL(rel, ROOT))) { net.log.push(u.href); await new Promise(setImmediate); return new Response(fs.readFileSync(new URL(rel, ROOT))); }
    return made(u.href, o);
  };
  // (on a real page the window is the global object: what the game puts on one is on the other)
  for (const k of ['__game']) Object.defineProperty(globalThis, k, { configurable: true, get: () => w[k], set: (v) => { w[k] = v; } });
  const page = {
    window: w, document: d, left, cards, frames: 0,
    get session() { return Object.fromEntries(tab); },
    get game() { return w.__game; },
    /** `s` seconds of the page: `hz` frames in each. */
    async fly(s, hz = 30) { for (let k = Math.round(s * hz); k > 0; k--) await page.frame(1 / hz); },
    async frame(dt = 1 / 30) { await seconds(dt); const now = frames.splice(0); page.frames++; for (const f of now) f(performance.now()); },
    async until(ok, s = 60, what = String(ok)) { for (let t = 0; t < s; t += 0.05) { if (ok()) return; await page.frame(0.05); } throw new Error(`not within ${s} s: ${what}\n${said.errors.slice(0, 5).join('\n')}`); },
    key(code, type = 'tap', o = {}) {
      const key = o.key ?? (/^Key/.test(code) ? code.slice(3).toLowerCase() : /^Digit/.test(code) ? code.slice(5) : code), box = page.modal;
      for (const t of type === 'tap' ? ['keydown', 'keyup'] : [`key${type}`]) (d.activeElement?.isConnected ? d.activeElement : d.body).dispatchEvent(new Ev(t, { code, key, repeat: false, ...o }));
      if (box && code === 'Escape' && type !== 'up') { const e = new Ev('cancel', { bubbles: false, cancelable: true }); box.dispatchEvent(e); if (!e.defaultPrevented) box.close(); }
    },
    /** The open modal <dialog>: nothing outside of it can be pressed. */
    get modal() { return d.body.querySelectorAll('dialog').filter((x) => x.open && x.modal).at(-1); },
    buttons: () => (page.modal || d.body).querySelectorAll('button').filter((b) => !b.disabled),
    /** A finger on a node: `finger(id, node, 'down' | 'move' | 'up' | 'cancel', x, y)`. */
    finger(id, node, what, x = 0, y = 0) { node.dispatchEvent(new Ev(`pointer${what}`, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, offsetX: x, offsetY: y, button: what === 'move' ? -1 : 0, buttons: what === 'up' ? 0 : 1, width: 20, height: 20, pressure: 0.5 })); },
    find: (text) => page.buttons().find((b) => b.textContent.includes(text)),
  };
  page.module = import('../src/app/main.js');
  page.module.catch((e) => said.errors.push(`page: ${(e && e.stack) || e}`));
  return page;
}
