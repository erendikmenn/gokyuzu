// The settings on a phone: what stands under "Eğimle kumanda" goes with the switch, also when "Varsayılanlara dön" turns it off.   node tests/tilt-note.test.mjs
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
const body = setupPage().document.body;
globalThis.location = { search: '?touch=1', href: 'http://x/?touch=1', hostname: 'x', pathname: '/' };
globalThis.DeviceOrientationEvent = window.DeviceOrientationEvent = class {};
globalThis.requestAnimationFrame ??= () => 0;
const { openSettings } = await import('../src/ui/panels.js'), { loadSettings } = await import('../src/core/settings.js');
openSettings(body);
const row = body.querySelectorAll('.gkp-tog').find((x) => x.textContent.startsWith('Eğimle kumanda')), on = () => row.querySelector('.gkp-sw').getAttribute('aria-checked') === 'true';
const note = () => body.querySelectorAll('.gkp-note').some((n) => /^Açık: telefonu/.test(n.textContent)), tap = async (b) => { b.click(); await new Promise((r) => setTimeout(r, 10)); };
assert.ok(!on() && !note(), 'off at first'); await tap(row); assert.ok(on() && note() && loadSettings().tilt, 'switched on, and told where the middle is');
await tap(body.querySelectorAll('button').find((b) => b.textContent.startsWith('Varsayılanlara dön'))); assert.ok(!on() && !loadSettings().tilt, 'the defaults turn it off'); assert.ok(!note(), 'the line still says it is on');
await tap(row); assert.ok(on() && note()); await tap(row); assert.ok(!on() && !note(), 'by its own switch too');
console.log('PASS the line under the tilt switch goes with it'); process.exit(0);
