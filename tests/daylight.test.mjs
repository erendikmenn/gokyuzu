import assert from 'node:assert/strict';
import * as THREE from 'three';
import { chooseDaylight, cloudBudget } from '../src/world-sf/daylight.js';
import { prepareDaylightDeck } from '../src/aircraft/deck-daylight.js';

const look = (query, target = 'staging', night = false, node = false) =>
  chooseDaylight(new URLSearchParams(query), target, night, node);
assert.equal(look('').enabled, true);
assert.equal(look('', 'production').enabled, false);
assert.equal(look('look=classic').enabled, false);
assert.equal(look('look=golden').golden, true);
assert.equal(look('look=cinema', 'local').enabled, true);
assert.equal(look('look=golden', 'staging', true).enabled, false);
assert.equal(look('look=cinema', 'staging', false, true).clouds, false);
assert.equal(look('cumulus=0').clouds, false);
for (const deviceClass of ['phone','tablet','software','entry']) assert.equal(cloudBudget({ id:'ultra', deviceClass }), 0);
assert.equal(cloudBudget({ id:'ultra', deviceClass:'integrated' }), cloudBudget({ id:'medium' }));
assert.equal(cloudBudget({ id:'low' }), 0);
assert.ok(cloudBudget({ id:'medium' }) < cloudBudget({ id:'high' }));
assert.ok(cloudBudget({ id:'high' }) < cloudBudget({ id:'ultra' }));

const panel = new THREE.MeshStandardMaterial({name:'ck_panelA_baked'});
const screen = panel.clone();
const deck = new THREE.Group();
deck.add(new THREE.Mesh(undefined, [panel, panel]), new THREE.Mesh(undefined, screen));
deck.children[1].name = 'screen_nav';
prepareDaylightDeck(deck);
const shaded = panel.color.clone();
prepareDaylightDeck(deck);
assert.ok(shaded.b > shaded.r && shaded.b < 1);
assert.ok(panel.color.equals(shaded));
assert.ok(screen.color.equals(new THREE.Color(0xffffff)));
console.log('PASS daylight gates, cloud budget, repeated deck attachment and screen exclusion');
