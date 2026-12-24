// The window "Paylaş" opens on a computer (src/ui/share.js) goes with the next key or press beside it: after Enter ("Tekrar dene") it stood over the
// next flight until the mouse was used. Tab goes into it, and a key inside it is its own.
// Run: node tests/share-window.test.mjs
import assert from 'node:assert/strict';

const heard = {}, on = (t, f) => (heard[t] ??= new Set()).add(f), off = (t, f) => heard[t]?.delete(f);
const node = (tag) => ({ tag, children: [], style: {}, dataset: {}, parent: null, className: '', textContent: '', setAttribute() {}, addEventListener() {}, focus() {}, appendChild(c) { c.parent = this; this.children.push(c); return c; }, append(...a) { for (const c of a) if (c && c.tag) this.appendChild(c); },
  insertBefore(c) { return this.appendChild(c); }, remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }, contains(n) { for (let q = n; q; q = q.parent) if (q === this) return true; return false; },
  getBoundingClientRect: () => ({ left: 600, top: 400, right: 700, bottom: 440, width: 100, height: 40 }), classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, querySelector: () => null, offsetWidth: 320, offsetHeight: 300,
  getContext: () => new Proxy({}, { get: (o, k) => (k === 'measureText' ? () => ({ width: 50 }) : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } }), toBlob(f) { f(new Blob(['x'])); } });
const body = node('body');
globalThis.document = { createElement: node, body, head: node('head'), addEventListener: on, removeEventListener: off, getElementById: () => null, baseURI: 'http://x/', fonts: { ready: Promise.resolve(), load: async () => [] } };
Object.assign(globalThis, { window: globalThis, addEventListener() {}, removeEventListener() {}, innerWidth: 1366, innerHeight: 768, matchMedia: () => ({ matches: false, addEventListener() {} }), location: { search: '', origin: 'http://x', pathname: '/', href: 'http://x/', hostname: 'x' }, localStorage: { getItem: () => null, setItem() {} } });
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Windows', sendBeacon() {} }, configurable: true }); URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};

const share = await import('../src/ui/share.js'), h = share.prepareMission({ id: 'low-pass', title: 'Alçak geçiş', aircraft: 'F-16', ok: true, score: 1000, stars: 2, time: 60 }); await h.ready;
const button = node('button'); body.appendChild(button);
const window_ = () => body.children.find((c) => /gks-pop/.test(c.className)), press = (type, target, key) => { for (const f of [...(heard[type] || [])]) f({ type, key, target }); };
const open = async () => { await h.run(button); await new Promise((r) => setTimeout(r, 5)); assert.ok(window_(), 'it opens'); };
for (const [type, key] of [['keydown', 'Enter'], ['keydown', 'w'], ['keydown', 'Escape'], ['pointerdown']]) { await open(); press(type, body, key); assert.ok(!window_(), `${key || 'a press'} beside it closes it`); assert.ok(!heard.keydown.size && !heard.pointerdown.size, 'nothing listens on'); }
await open(); for (const key of ['Tab', 'Shift']) { press('keydown', body, key); assert.ok(window_(), `${key} leads into it`); }
const inside = window_().children[0]; press('keydown', inside, 'Enter'); press('pointerdown', inside); assert.ok(window_(), 'its own buttons'); press('keydown', inside, 'Escape'); assert.ok(!window_(), 'Escape, wherever');
console.log('PASS the share window goes with the next key or press beside it');
process.exit(0);
