// When the two lines under the "DESTEKLİ UÇUŞ" chip come (src/ui/assist-hud.js) with the assist off: the first flights' line when the lesson is over, the
// suggestion after the first crash; neither in a mission nor for a player who switched the assist off himself.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
globalThis.innerWidth = 1440; globalThis.innerHeight = 810;
const { createAssistHud } = await import('../src/ui/assist-hud.js');
const { patchSettings } = await import('../src/core/settings.js');
const DT = 1 / 10, START = 'Zorlanırsan destekli uçuşu buradan açabilirsin', CRASH = /^Destekli uçuş kalkış ve inişte yardım eder, açmak için (tıkla|dokun)$/;

/** A player's page: `settings` and `stats` as this browser holds them. go(s, info) runs s seconds and gives the lines that came up in them. */
function player({ settings = {}, stats, touch = false } = {}) {
  localStorage.setItem('gokyuzu.settings', JSON.stringify(settings));
  if (stats) localStorage.setItem('gokyuzu.assist', JSON.stringify(stats)); else localStorage.removeItem('gokyuzu.assist');
  patchSettings({});
  globalThis.__game = {};
  const on = {}, f = { on: (t, fn) => { (on[t] ||= []).push(fn); }, spec: { id: 'f16', category: 'fighter' }, position: { x: 0, y: 900, z: 0 }, velocity: { x: 0, y: 0, z: 200 }, fuel: 1, engines: [{}], agl: 900, crashed: false, onGround: false, setAssist(v) { this.assist.on = v; }, assist: { on: false, app: null, prot: null, phase: 'air' } };
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => page.document.body.appendChild(n), showMessage() {}, invalidateMinimap() {} }, input: { touchMode: touch, state: {} } });
  hud.attach(f, { id: 'f16', spec: f.spec, name: 'F-16' });
  let last = null;
  return {
    hud, f,
    go(s, info = {}) {
      const lines = [];
      for (let i = 0; i < s / DT; i++) { hud.update(DT, f, { view: 'chase', ...info }); const c = hud.debug().call, t = c && c.vis ? c.text : null; if (t && t !== last) lines.push(t); last = t; }
      return lines;
    },
    crash() { f.crashed = true; for (const fn of on.crash) fn({}); this.go(3); f.crashed = false; hud.reset(); },
  };
}
const LESSON = { tutorial: true, tutorialStep: 'gear' };

{ const p = player(); assert.deepEqual(p.go(40, LESSON), [], 'nothing during the lesson'); const at = p.go(4); assert.deepEqual(at, [START], 'the lesson over, the line comes within 4 s'); assert.deepEqual(p.go(120), [], 'once in a flight'); }
{ const p = player(); p.go(6, LESSON); assert.deepEqual(p.go(4), [START], 'a lesson skipped early: the same'); }
{ const p = player(); assert.deepEqual(p.go(4), [START], 'a start without a lesson: at once, as before'); }
{ const p = player({ stats: { landed: 0, tip: 0, hs: 3, hc: 0 } }); assert.deepEqual(p.go(60), [], 'after three flights the line stays away'); }
{ const p = player(); p.go(40, LESSON); p.go(100); p.crash(); const s = p.go(6); assert.ok(s.length === 1 && CRASH.test(s[0]), `the first crash: the suggestion comes in the flight after it (${s})`); assert.deepEqual(p.go(60), [], 'and nothing after it'); p.crash(); assert.deepEqual(p.go(60), [], 'the second crash: not again'); }
{ const p = player(); p.go(10, LESSON); p.crash(); const s = p.go(10, LESSON); assert.ok(s.length === 1 && CRASH.test(s[0]), `a crash in the lesson: the suggestion (${s})`); assert.deepEqual(p.go(40), [], 'then the lesson\'s end does not say it a second time'); }
{ const p = player(); globalThis.__game = { mission: { phase: 'run', mission: { id: 'x' } } }; assert.deepEqual(p.go(40), [], 'a mission: no line'); p.crash(); assert.deepEqual(p.go(40), [], 'a crash in a mission: no suggestion there'); globalThis.__game = {}; const s = p.go(6); assert.ok(s.length === 1 && CRASH.test(s[0]), `back in free flight it comes (${s})`); }
{ const p = player({ settings: { assist: false, assistChosen: true } }); assert.deepEqual(p.go(40), [], 'switched off by the player: no line'); p.crash(); p.crash(); assert.deepEqual(p.go(40), [], 'and no suggestion after crashes'); }
{ const p = player({ settings: { assist: true } }); assert.deepEqual(p.go(4), [START], 'a stored "on" from before 24 December 2026 is nobody\'s choice: a player like any other'); }
{ const p = player({ settings: { assist: true, assistChosen: true } }); assert.deepEqual(p.go(40, LESSON), [], 'assist on, in the lesson: nothing'); assert.deepEqual(p.go(40), [], 'assist on, a long lesson over: nothing, as before'); p.crash(); assert.deepEqual(p.go(40), [], 'assist on, a crash: no suggestion'); }
{ const p = player({ settings: { assist: true, assistChosen: true } }); assert.deepEqual(p.go(4), ['Destekli uçuşu buradan açıp kapatabilirsin'], 'assist on, no lesson: its own line, as before'); }
{ const p = player({ touch: true }); p.go(40, { ...LESSON, view: 'cockpit' }); assert.deepEqual(p.go(20, { view: 'cockpit' }), [], 'a phone in the cockpit: no line'); assert.deepEqual(p.go(4), [START], 'outside: the line'); p.go(60); p.crash(); const s = p.go(6); assert.ok(s.length === 1 && /dokun$/.test(s[0]), `a phone, the first crash: the suggestion says "dokun" (${s})`); }
console.log('PASS the lines under the assist chip come when they are of use');
