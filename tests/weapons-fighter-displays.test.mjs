import assert from 'node:assert/strict';
import { F22 } from '../src/avionics/f22.js';
import { F35 } from '../src/avionics/f35.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { storesPage } from '../src/aircraft/display-options.js';
import { inventory } from '../src/weapons/inventory.js';

const labels = [], env = { layer: () => ({ blit() {} }), w: 1250 };
const g = new Proxy({ fillText: v => labels.push(String(v)) }, { get: (o, k) => o[k] ?? (() => {}) });
const view = createFlightState();
function render(draw, load) {
  labels.length = 0;
  readFlight(view, { fuel: 4000, engines:[{n1:.8}], spec:{mass:{fuelCapacity:6000}, load} }, null, 1/30);
  draw(g, view, { nav:{airports:[]} });
  return [...labels];
}

const sms = F22['f22.smfd.sms'].create(env);
assert.ok(render(sms).includes('NO STORES'));
const raptor = inventory('f22', 'hava');
assert.ok(render(sms, raptor.flight).includes('AIM-9X  2'));
raptor.take();
assert.ok(render(sms, raptor.flight).includes('AIM-9X  1'));
assert.ok(render(sms, raptor.flight).includes('AIM-120C  6'));
storesPage.on = true;
const primary = F22['f22.pmfd'].create(env);
assert.ok(!render(primary, raptor.flight).includes('L'));
assert.ok(render(primary, raptor.flight).includes('R'));
while (raptor.selected) raptor.take();
assert.ok(render(primary, raptor.flight).includes('NO STORES'));
assert.ok(render(sms, { ...raptor.flight, gun:477 }).includes('GUN  477'));

const panorama = F35['f35.panorama'].create(env), lightning = inventory('f35', 'gbu12');
const practice = inventory('f22', 'hava', false, 'unlimited');
assert.ok(render(sms, practice.flight).includes('AIM-9X  ∞'));
assert.ok(render(sms, { ...practice.flight, gun:480 }).includes('GUN  ∞'));
assert.ok(render(panorama, inventory('f35', 'hava', false, 'unlimited').flight).includes('SMS ∞'));
assert.equal(render(panorama, lightning.flight).filter(x => x === 'GBU-12').length, 2);
lightning.take();
assert.equal(render(panorama, lightning.flight).filter(x => x === 'GBU-12').length, 1);
storesPage.on = false;
assert.ok(!render(panorama, lightning.flight).includes('GBU-12'));
console.log('PASS F-22 and F-35 displays follow actual stations after launch and exhaustion');
