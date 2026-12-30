// The settings panel (src/ui/panels.js) writes what the player changed and nothing else.
import assert from 'node:assert/strict';
import { setupPage, Ev } from './small-dom.mjs';
const page = setupPage(), body = page.document.body, KEY = 'gokyuzu.settings', CAP = 'gokyuzu.gpuCap';
const S = await import('../src/core/settings.js'), Q = await import('../src/core/quality.js');
const { openSettings } = await import('../src/ui/panels.js');
const stored = () => JSON.parse(page.store.get(KEY) || '{}');
const auto = Q.detectQuality(), lower = Q.lowerQuality(auto), cap = () => page.store.set(CAP, JSON.stringify({ q: lower, t: Date.now(), v: 2 }));
assert.ok(lower, `this device: ${auto}`);
const begin = (o) => { page.store.clear(); page.store.set(KEY, JSON.stringify(o)); };
const close = () => body.querySelectorAll('.gkp').forEach((n) => { n.querySelector('.gkp-x').click(); n.remove(); });
const press = (text) => body.querySelectorAll('button').find((b) => b.textContent.startsWith(text)).click();
const slide = (key, v) => { const r = body.querySelectorAll('input').find((x) => x.id === 'gkp-vol-' + key); r.value = String(v); r.dispatchEvent(new Ev('input')); };
const flip = (label) => body.querySelectorAll('.gkp-tog').find((x) => x.textContent.startsWith(label)).click();
let heard = null; page.window.addEventListener('gokyuzu:settings', (e) => { heard = e.detail; });

// the volume moved: the device's quality is not written down as the player's choice, their own is kept under the ceiling
begin({}); openSettings(body); slide('engine', 60); assert.deepEqual(stored(), { volumes: { engine: 0.6 } }); assert.equal(heard.quality, auto); close();
begin({}); cap(); openSettings(body); slide('engine', 60); assert.equal(heard.quality, lower); assert.equal('quality' in stored(), false); assert.ok(page.store.has(CAP)); close();
begin({ quality: auto }); cap(); openSettings(body); slide('engine', 60); assert.equal(stored().quality, auto); assert.equal(S.loadSettings().quality, lower); close();

// picking a quality: written; above the ceiling the ceiling goes, before the change is announced
begin({}); cap(); openSettings(body); press(Q.QUALITY[lower].label); assert.equal(stored().quality, lower); assert.ok(page.store.has(CAP));
press(Q.QUALITY[auto].label); assert.equal(stored().quality, auto); assert.equal(heard.quality, auto); assert.ok(!page.store.has(CAP)); close();

// what another tab changed while the panel was open stays
begin({ assist: true, volumes: { engine: 0.5, wind: 0.5 } }); openSettings(body);
page.store.set(KEY, JSON.stringify({ assist: false, volumes: { engine: 0.5, wind: 0.2 } })); slide('engine', 60); flip('Burun kontrolünü');
assert.deepEqual(stored(), { assist: false, volumes: { engine: 0.6, wind: 0.2 }, invertPitch: true }); close();

// muted: moving a slider turns the sound on, in the same step
begin({ muted: true }); openSettings(body); slide('master', 30); assert.deepEqual(stored(), { muted: false, volumes: { master: 0.3 } }); close();

// each warning switch: its own key only
begin({ alerts: { voice: 'all', hud: false } }); openSettings(body); flip('Uyarı sesleri'); assert.deepEqual(stored(), { alerts: { voice: 'all', hud: false, chimes: false } }); close();

// back to the defaults: automatic quality again (not today's result of it), no ceiling, assisted flight and unknown keys stay
begin({ quality: lower, assist: false, invertPitch: true, muted: true, other: 1, volumes: { engine: 0.1 } }); cap(); openSettings(body); press('Varsayılanlara dön');
const s = stored(), D = S.DEFAULT_SETTINGS;
assert.equal(s.quality, null); assert.equal(heard.quality, auto); assert.ok(!page.store.has(CAP));
assert.deepEqual([s.assist, s.invertPitch, s.muted, s.other], [false, D.invertPitch, D.muted, 1]); assert.deepEqual(s.volumes, { ...D.volumes }); assert.deepEqual(s.alerts, { ...D.alerts }); close();
// a closed panel is let go: the list of the speaker buttons held each one until the next change of a setting
{
  const { setFlagsFromString } = await import('node:v8'), { runInNewContext } = await import('node:vm'); setFlagsFromString('--expose-gc'); const gc = runInNewContext('gc'), shown = [];
  for (let k = 0; k < 10; k++) { openSettings(body); shown.push(new WeakRef(body.querySelectorAll('.gkp').at(-1))); close(); await new Promise((r) => setTimeout(r, 20)); }
  for (let k = 0; k < 5; k++) { await new Promise((r) => setTimeout(r, 20)); gc(); }
  const left = shown.filter((r) => r.deref()).length; assert.ok(left <= 3, `${left} of ${shown.length} closed panels are still in memory`);
}
console.log('PASS the settings panel writes only what was changed, and is let go when it is closed');
process.exit(0);
