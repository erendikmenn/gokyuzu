// The window "Paylaş" opens on a computer (src/ui/share.js) goes with the next key or press beside it: after Enter ("Tekrar dene") it stood over the
// next flight until the mouse was used. The real result card (src/ui/missions-hud.js), whose Enter goes no further than its own listener, and a page
// that does what a browser does: a clicked button keeps the focus, Enter presses the button that has it.
// Run: node tests/share-window.test.mjs
import assert from 'node:assert/strict';
import { setupPage, Ev, SmallNode } from './small-dom.mjs';

const page = setupPage({}); document.baseURI = 'https://x/';
Object.defineProperty(SmallNode.prototype, 'lastChild', { get() { return this.childNodes.at(-1) || null; }, configurable: true });
let copied = 0, again = 0;
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Windows', clipboard: { writeText: async () => { copied++; } }, sendBeacon() {} }, configurable: true });
Object.assign(globalThis, { addEventListener: (...a) => page.window.addEventListener(...a), removeEventListener: (...a) => page.window.removeEventListener(...a), innerWidth: 1366, innerHeight: 768 });
globalThis.matchMedia ??= page.window.matchMedia; globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0); URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};

const { createMissionUI } = await import('../src/ui/missions-hud.js'), { prepare } = await import('../src/ui/share.js');
const h = prepare({ id: 'm', text: 'x', url: 'https://x/', canvas: { toBlob: (f) => f(new Blob(['x'])) }, fileName: 'a.png' }); await h.ready;
const wait = () => new Promise((r) => setTimeout(r, 5)), root = document.createElement('div'); document.body.appendChild(root);
const ui = createMissionUI({ mountLayer: (n) => root.appendChild(n) }, { touch: false }), win = () => document.body.querySelector('.gks-pop'), copy = () => win().querySelectorAll('button').find((b) => /kopyala/i.test(b.textContent));
const mouse = async (b) => { b.dispatchEvent(new Ev('pointerdown')); b.focus(); b.dispatchEvent(new Ev('click', { detail: 1 })); await wait(); };
const key = async (code, k = code, repeat = false) => { const t = document.activeElement?.isConnected ? document.activeElement : document.body, e = new Ev('keydown', { code, key: k, repeat }); t.dispatchEvent(e); if (code === 'Enter' && !e.defaultPrevented && /^(BUTTON|A)$/.test(t.tagName)) t.click(); await wait(); };
/** A mission's result with "Paylaş" clicked. */
const open = async () => {
  ui.hideCard(); if (win()) await key('Escape'); document.activeElement = document.body; copied = again = 0;
  ui.showResult({ ok: false, reason: 'r', rows: [], time: 1, score: 0, stars: 0, mission: { id: 'm', title: 'Deneme', board: null } }, { retry() { again++; ui.hideCard(); }, next: null, menu() {}, share: (o) => h.run(o.anchor) });
  await mouse(root.querySelectorAll('.gkq-btn').find((b) => /Paylaş/.test(b.textContent))); assert.ok(win(), 'it opens');
};

await open(); await key('Enter'); assert.ok(!win() && again === 1, 'Enter flies the mission again, without the window');
await open(); await key('KeyW', 'w'); assert.ok(!win(), 'W closes it');
await open(); await key('Escape'); assert.ok(!win(), 'Escape closes it');
await open(); document.body.dispatchEvent(new Ev('pointerdown')); assert.ok(!win(), 'a press beside it closes it');
await open(); await mouse(copy()); assert.ok(win() && copied === 1, 'the link copied with the mouse'); await key('Enter'); assert.ok(!win() && again === 1 && copied === 1, 'and then Enter: the mission again, not the copy again');
await open(); await mouse(copy()); await key('KeyW', 'w'); assert.ok(!win(), 'or W');
await open(); for (const k of ['Tab', 'Shift']) { await key(k); assert.ok(win(), `${k} leads into it`); }
copy().focus(); await key('Enter'); assert.ok(win() && copied === 1 && again === 0, 'its own button under Enter copies, the card behind stays'); await key('Escape'); assert.ok(!win(), 'Escape, wherever');
await open(); for (let i = 0; i < 3; i++) await key('KeyB', 'b', true); assert.ok(win(), 'the brake held since the landing does not close it'); await key('KeyB', 'b'); assert.ok(!win(), 'pressed anew it does');
console.log('PASS the share window goes with the next key or press beside it');
process.exit(0);
