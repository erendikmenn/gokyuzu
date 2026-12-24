// Keys and open panels: a key held when the settings opened is let go for the game too (src/ui/panels.js, src/flight/input.js),
// and Enter presses the button that has the focus instead of starting the mission (src/ui/missions-menu.js, missions-hud.js).
import assert from 'node:assert/strict';
import { setupPage, Ev } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } }), D = page.document, W = globalThis.window;
globalThis.fetch = async () => ({ ok: false, headers: { get: () => '' } });
const { createInput } = await import('../src/flight/input.js');
const { openSettings } = await import('../src/ui/panels.js');
const { mountMissions } = await import('../src/ui/missions-menu.js');
const div = () => { const d = D.createElement('div'); D.body.appendChild(d); return d; };
const key = (type, code, el = D.body) => { const e = new Ev(type, { code, key: code === 'Space' ? ' ' : code.replace('Key', '').toLowerCase() }); el.dispatchEvent(e); return e.defaultPrevented; };

const input = createInput(W); input.setAircraft?.({ category: 'airliner' });
const run = (s) => { for (let k = 0; k < s * 60; k++) input.update(1 / 60); };
key('keydown', 'KeyS'); run(0.3); assert.ok(Math.abs(input.state.pitch) > 0.1, 'S moves the stick');
openSettings(D.body); key('keyup', 'KeyS');
const x = D.body.querySelector('.gkp-x');
assert.equal(key('keydown', 'KeyW', x), false); run(0.5); key('keyup', 'KeyW', x);
assert.equal(key('keydown', 'Space', x) || key('keyup', 'Space', x), false, 'Space still presses a button of the panel');
x.click(); run(2);
assert.equal(+input.state.pitch.toFixed(2), 0, 'let go in the panel: the stick is back in the middle');
assert.equal(key('keydown', 'Space'), true); assert.equal(key('keyup', 'Space'), true, 'in flight Space does not scroll the page');

const root = div(), begun = [];
const m = mountMissions({ root, brand: div(), foot: div(), container: root, start: (o) => begun.push(o.id) });
/** Enter on a button, as a browser does it: pressed when nobody prevented it. */
const enter = (sel) => { begun.length = 0; if (!m.isOpen) m.open('daily'); const b = root.querySelector(sel); assert.ok(b, sel); if (!key('keydown', 'Enter', b)) b.click(); const r = [begun.length, m.isOpen]; if (m.isOpen) m.close(); return r; };
assert.equal(enter('.gkmm-back')[0], 0, 'Enter on "back" starts nothing');
for (const sel of ['.gkmm-go', '.gkmm-card', '.gkmm-day']) assert.deepEqual(enter(sel), [1, false], `${sel}: started, once`);
begun.length = 0; m.open('daily'); key('keydown', 'Enter'); assert.equal(begun.length, 1, 'Enter with the focus nowhere starts the selected one');
console.log('PASS keys let go in the settings, Enter on the focused button');
process.exit(0);
