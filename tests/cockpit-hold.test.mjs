// A cockpit that arrives in flight stays out of sight until it is ready (src/app/cockpit-hold.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { holdCockpit } from '../src/app/cockpit-hold.js';

/** A rig as the F-16's (listens to changes) or the F-4's (sets everything again in every frame). */
function make(everyFrame, wrapped = true) {
  const object = new THREE.Group(), lite = new THREE.Group(), pilot = new THREE.Group(), gear = new THREE.Group(), cockpit = new THREE.Group();
  let interior = null, view = 'cockpit';
  const deck = wrapped ? new THREE.Group() : cockpit;
  deck.name = 'interior'; if (wrapped) cockpit.add(deck);
  object.add(lite, pilot, gear);
  const apply = () => { const inside = view === 'cockpit'; pilot.visible = !(inside && interior); lite.visible = !(inside && interior); if (interior) interior.visible = inside; };
  apply();
  const rig = { object, setView(v) { if (v === view && !everyFrame) return; view = v; apply(); }, attachCockpit(c) { object.add(c); interior = deck; apply(); } };
  return { rig, lite, pilot, gear, cockpit, deck, seen: () => { let n = 0; deck.traverseVisible(() => n++); let p = deck; while (p) { if (!p.visible) return false; p = p.parent; } return n > 0; } };
}
for (const everyFrame of [false, true]) for (const wrapped of [true, false]) {
  const what = `${everyFrame ? 'every frame' : 'on a change'}, ${wrapped ? 'in a scene of its own' : 'the scene itself'}`;
  {
    const r = make(everyFrame, wrapped), own = r.rig.setView, show = holdCockpit(r.rig, r.cockpit, () => r.rig.attachCockpit(r.cockpit));
    for (let i = 0; i < 3; i++) r.rig.setView('cockpit');
    assert.ok(!r.seen() && !r.deck.visible && r.lite.visible && r.pilot.visible, `held: the picture is the one from before (${what})`);
    assert.ok(r.cockpit.parent, 'and the rig has the cockpit: its programs can be asked for');
    r.gear.visible = false;   // (what the rig itself hides meanwhile is none of this file's business)
    show('cockpit');
    assert.ok(r.seen() && !r.lite.visible && !r.pilot.visible && !r.gear.visible, `then the cockpit alone (${what})`);
    assert.equal(r.rig.setView, own, 'and the rig answers to the camera again');
    r.rig.setView('chase'); assert.ok(!r.seen() && r.lite.visible, `outside it is gone (${what})`);
    show('cockpit'); assert.ok(!r.seen(), 'showing twice does nothing');
  }
  {   // the player went outside while it was being made ready
    const r = make(everyFrame, wrapped), show = holdCockpit(r.rig, r.cockpit, () => r.rig.attachCockpit(r.cockpit));
    r.rig.setView('chase'); show('chase');
    assert.ok(!r.seen() && r.lite.visible && r.pilot.visible, `outside: nothing of the cockpit (${what})`);
    r.rig.setView('cockpit'); assert.ok(r.seen() && !r.lite.visible, `and back inside it is there at once (${what})`);
  }
}
{   // the game: only a cockpit that is fetched in flight is held (a change of detail hands over one that is in use), linked, sent up, then shown
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
  assert.match(main, /attachCockpit\(def, rig, g\.scene, true\)/);
  assert.match(main, /attachCockpit\(def, rig, ck\.scene\);/);
  const hold = main.slice(main.indexOf('const show = late'), main.indexOf('/** Local transforms, visibility'));
  assert.ok(hold.indexOf('bindDisplays') < hold.indexOf('compileInScene') && hold.indexOf('compileInScene') < hold.indexOf('warm?.(cockpitScene, true)') && hold.indexOf('warm?.(') < hold.indexOf('show(cameraRig.view)'), 'displays, programs, pictures, picture');
}
console.log('ok cockpit-hold');
