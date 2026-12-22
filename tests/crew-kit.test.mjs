// The shared crew of the cockpits (tools/assets/crew): hands that close on the control, clothes, the library for Blender.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { readGlb } from '../tools/assets/lib/glb.mjs';

const { json } = readGlb(fs.readFileSync(new URL('../blender/common/crew_kit.glb', import.meta.url)));
const nodes = new Map(json.nodes.map((n) => [n.name, n]));
const triangles = (name) => json.meshes[nodes.get(name).mesh].primitives.reduce((s, p) => s + json.accessors[p.indices].count / 3, 0);
const hands = { flight: ['stick', 'throttle'], army: ['stick', 'twist'], airline: ['stick', 'yoke', 'lever'] };
assert.deepEqual(json.materials.map((m) => m.name), ['crew'], 'one material');
assert.ok(!json.images?.length, 'no texture');
for (const [look, grips] of Object.entries(hands)) {
  for (const side of ['L', 'R']) {
    for (const grip of grips) for (const n of ['hand', 'wrist', 'elbow']) assert.ok(nodes.has(`${n}_${look}_${grip}_${side}`), `${n} ${look} ${grip} ${side}`);
    for (const part of ['sleeve', 'upper', 'thigh', 'shin', 'boot', 'ankle']) assert.ok(nodes.has(`${part}_${look}_${side}`), `${part} ${look} ${side}`);
  }
  const pair = ['L', 'R'].reduce((s, side, i) => s + triangles(`hand_${look}_${grips.at(i - 2)}_${side}`) + triangles(`sleeve_${look}_${side}`), 0);
  assert.ok(pair > 6000 && pair < 9000, `${look}: ${pair} triangles for two hands and sleeves`);
}
for (const m of json.meshes) for (const p of m.primitives) assert.ok('COLOR_0' in p.attributes, 'colour per vertex');

let tools = true;
try { createRequire(new URL('../tools/assets/package.json', import.meta.url)).resolve('meshoptimizer'); } catch { tools = false; }
if (tools) {
  const { stamp } = await import('../tools/assets/crew/build.mjs');
  assert.equal(json.asset.extras?.crewKit, stamp(), 'blender/common/crew_kit.glb is older than its sources: node tools/assets/crew/build.mjs');
  const { hand, GRIPS } = await import('../tools/assets/crew/hand.mjs');
  const { LOOKS, crewHand, crewSleeve } = await import('../tools/assets/crew/kit.mjs');
  for (const grip of GRIPS) {
    const h = await hand(grip, { paint: LOOKS.flight.hand });
    // four fingers and the thumb: on the control, not in it (a stick's index finger waits in front of the trigger)
    h.contact.forEach((d, i) => assert.ok(d > -.002 && d < (grip === 'stick' && !i ? .008 : .003), `${grip}: ${['index', 'middle', 'ring', 'little', 'thumb'][i]} ${(d * 1000).toFixed(1)} mm from the control`));
  }
  for (const [look, grips] of Object.entries(hands)) for (const grip of grips) {     // behind the wrist the hand is a ball: at any angle it stays in the sleeve
    const h = await hand(grip, { paint: LOOKS[look].hand, triangles: 1500 }), p = h.geometry.attributes.position.array;
    let far = 0;
    for (let i = 0; i < p.length; i += 3) {
      const d = [0, 1, 2].map((k) => p[i + k] - h.wrist[k]);
      const r = Math.hypot(...d);
      if (d.reduce((s, v, k) => s + v * h.elbow[k], 0) > r / 2) far = Math.max(far, r);      // 60 degrees around the forearm
    }
    assert.ok(far < .031, `${look} ${grip}: the hand reaches ${far} m behind the wrist`);
  }
  // the left hand is the mirror image; the outside stays outside
  const [r, l] = [await hand('stick', { paint: LOOKS.airline.hand }), await hand('stick', { paint: LOOKS.airline.hand, side: -1 })];
  const volume = ({ geometry: g }) => {
    const p = g.attributes.position.array, i = g.index.array; let v = 0;
    for (let k = 0; k < i.length; k += 3) {
      const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3];
      v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
    return v / 6;
  };
  assert.ok(volume(r) > 2e-4 && Math.abs(volume(r) - volume(l)) < 1e-9, 'both hands are closed bodies of the same size');
  assert.deepEqual(l.wrist, r.wrist.map((v, k) => k ? v : -v));
  // the sleeve ends at the wrist, whatever the distance; the round end of the forearm in it goes 18.5 mm further, into the hand
  const { Airframe } = await import('../tools/assets/lib/airframe.mjs');
  const a = new Airframe('interior'), stick = a.node('stick', [.3, 0, -.4]), elbow = [.36, .12, -.06];
  const { wrist, bend } = await crewHand(a, stick, { tag: 'R', grip: 'stick', look: LOOKS.flight, at: [.3, .14, -.42], elbow });
  crewSleeve(a, { tag: 'R', look: LOOKS.flight, wrist, elbow });
  assert.ok(bend < 25 && a.nodes.get('wrist_R').parent === stick);
  const z = a.nodes.get('sleeve_R').groups.get('crew').p.filter((v, i) => i % 3 === 2), length = Math.hypot(...elbow.map((v, k) => v - wrist[k]));
  assert.ok(Math.abs(Math.min(...z) + length + .0185) < .002, 'sleeve length');
}
console.log('PASS crew kit: five grips, three looks' + (tools ? '' : ' (library only: tools/assets not installed)'));
