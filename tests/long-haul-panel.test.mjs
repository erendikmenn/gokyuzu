import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
import { el } from '../src/ui/util.js';

const { document } = setupPage({ search: '?telemetry=0' });
const { mountCruise } = await import('../src/ui/long-haul.js');
const root = document.body;
el('div', 'gkh-pause', root);
const view = {
  autopilot: { on: true, athr: true, mode: 'NAV CLB', altitude: 5000 },
  warnings: {}, failures: { active: new Map() }, engines: [{}], fuel: 30000,
  agl: 2000, altitude: 2000, ias: 150, pitch: 5, roll: 0, verticalSpeed: 9,
  position: { x: 0, y: 2000, z: 0 }, velocity: { x: 0, z: -150 },
};
let toast = '';
const state = {
  view, paused: true, readyAt: 1, input: { state: { throttle: .7 } }, def: { spec: { category: 'airliner' } },
  simHost: { kind: 'thread', model: view, step() {} },
  hud: { element: root, mountLayer: node => root.append(node), showMessage(text) { toast = text; },
    dismissMessage(text) { if (toast === text) toast = ''; } },
  world: { playable: true, terrain: { levelAt: () => 4 }, getGroundHeight: () => 0 },
};
const { cruise, refresh, update } = mountCruise(state, { active: true });
const controls = root.querySelector('.gkl-controls');
const button = rate => controls.querySelectorAll('button').find(b => b.textContent === rate + '×');
const note = () => root.querySelector('.gkl-panel').querySelector('small').textContent;
const back = root.querySelector('.gkl-return');
const spoken = root.querySelector('.gkl-spoken');
assert.equal(spoken.getAttribute('aria-live'), 'polite');
refresh();
button(16).click();
assert.equal(cruise.clock.rate, 1);
assert.equal(cruise.armed, 16);
assert.match(note(), /Etkin 1×.*Bekleyen 16×.*sabitlenince/);
assert.equal(button(16).getAttribute('aria-pressed'), 'true');
assert.equal(button(1).getAttribute('aria-current'), 'true');
assert.ok(!button(16).classList.contains('primary'));
state.paused = false;
update(300);
assert.match(back.textContent, /1×.*16×.*İptal/);
assert.ok(!back.classList.contains('gkl-steady'));
assert.match(toast,/16×/);
back.click();
assert.equal(toast, '');
assert.equal(spoken.textContent, 'Seyir 1×');
assert.equal(cruise.armed, 0);
assert.equal(state.cruise, null);

state.paused = true;
refresh();
button(4).click();
view.autopilot.mode = 'NAV ALT';
view.autopilot.altitude = view.altitude;
view.verticalSpeed = 0;
state.paused = false;
cruise.elapsed = 1 / 60;
cruise.advance(1 / 60, state.input.state);
update(600);
assert.equal(cruise.clock.rate, 4);
assert.equal(back.textContent, '4× · 1×’e dön');
assert.ok(back.classList.contains('gkl-active'));
assert.equal(back.getAttribute('aria-label'), 'Normal hıza dön');
for (let i = 0; i < 60; i++) cruise.advance(1 / 60, state.input.state);
update(1800);
assert.equal(back.textContent, '4× · Ölçülen 4,0× · 1×’e dön');
assert.ok(back.classList.contains('gkl-steady'));
const wide=window.innerWidth;
window.innerWidth=500;
update(2000);
assert.equal(back.textContent,'4× · 1×’e dön');
assert.equal(back.getAttribute('aria-label'),'Normal hıza dön');
window.innerWidth=wide;
update(2200);
assert.equal(back.textContent,'4× · Ölçülen 4,0× · 1×’e dön');
assert.equal(spoken.textContent, 'Seyir 4×');
assert.equal(toast, 'Seyir 4×');
state.hud.showMessage('Yakıt az');
back.click();
update(2400);
assert.equal(toast, 'Yakıt az');
assert.equal(spoken.textContent, 'Seyir 1×');
assert.equal(back.textContent, 'Hız · 1×');
assert.ok(!back.classList.contains('gkl-active'));
assert.ok(!back.classList.contains('gkl-steady'));
assert.equal(cruise.clock.rate, 1);
assert.equal(state.cruise, null);
state.paused = true;
refresh();
button(16).click();
assert.match(note(), /16×/);
assert.doesNotMatch(note(), /Bekleyen/);
assert.equal(controls.querySelector('.primary'), button(16));
assert.equal(button(16).getAttribute('aria-current'), 'true');
button(1).click();
assert.equal(controls.querySelector('.primary'), button(1));
assert.equal(cruise.clock.rate, 1);
window.innerWidth = 500;
button(16).click();
state.paused = false;
state.hud.showMessage('Yakıt az');
update(3000);
assert.equal(back.textContent, '16× · 1×’e dön');
assert.equal(spoken.textContent, 'Seyir 16×');
assert.equal(toast, 'Yakıt az');
back.click();
state.paused = true;
view.autopilot.mode = 'NAV CLB';
view.autopilot.altitude = 5000;
view.verticalSpeed = 9;
refresh();
button(8).click();
state.paused = false;
update(3400);
assert.match(toast, /8× başlayacak/);
view.autopilot.mode = 'NAV ALT';
view.autopilot.altitude = view.altitude;
view.verticalSpeed = 0;
cruise.elapsed = 1 / 60;
cruise.advance(1 / 60, state.input.state);
update(3800);
assert.equal(spoken.textContent, 'Seyir 8×');
assert.equal(toast, '');
assert.equal(back.textContent, '8× · 1×’e dön');
back.click();
window.innerWidth = wide;
console.log('PASS cruise panel distinguishes queued, active and cancelled speeds');
