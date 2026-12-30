// Local A350 build gate. Read glTF bounds in metres without needing a browser Draco decoder.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkContacts, glbJson, nodePositions } from '../lib/glb-contacts.mjs';
import spec from '../../../src/aircraft/a350/spec.js';
import layout from '../../../src/aircraft/a350/layout.json' with { type: 'json' };

const file = (suffix) => fileURLToPath(new URL('../../../assets/aircraft/a350/a350' + suffix + '.glb', import.meta.url));
assert.deepEqual(checkContacts(spec, [file('')], .001), []);
for (const suffix of ['', '_lod']) {
  const glb = glbJson(readFileSync(file(suffix)));
  const pos = nodePositions(glb, /./);
  const min = [Infinity, Infinity, Infinity], max = min.map(() => -Infinity);
  let tris = 0, draws = 0;
  for (const node of glb.nodes) {
    assert.ok(!node.matrix && !node.rotation && !node.scale, node.name + ' must be in neutral axes');
    if (node.mesh == null) continue;
    for (const p of glb.meshes[node.mesh].primitives) {
      draws++;
      tris += glb.accessors[p.indices].count / 3;
      assert.ok(p.extensions.KHR_draco_mesh_compression && p.attributes.COLOR_0 != null);
      const bounds = glb.accessors[p.attributes.POSITION];
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], pos[node.name][i] + bounds.min[i]);
        max[i] = Math.max(max[i], pos[node.name][i] + bounds.max[i]);
      }
    }
  }
  const size = max.map((v, i) => v - min[i]);
  for (const [i, target] of [spec.span, spec.height, spec.length].entries()) {
    assert.ok(Math.abs(size[i] - target) < .003, 'XYZ ' + size);
  }
  assert.ok(Math.abs(min[1] - spec.contacts[0].position.y) < .001);
  if (suffix) {
    assert.equal(draws, 1);
    assert.ok(tris <= 40000);
  } else {
    for (const c of spec.contacts) {
      const [x, y, z] = pos[c.name.replace('contact_', 'wheel_')];
      assert.ok(Math.hypot(x - c.position.x, z - c.position.z, y - c.position.y - (c.kind === 'main' ? .7 : .525)) < .001);
    }
    function sill(name, side, station, height) {
      const [x, y, z] = pos['service_' + name];
      assert.ok(pos['door_' + name] && x * side > 1, name);
      assert.ok(Math.abs(y + layout.datum - height) < .001, name + ' sill height');
      assert.ok(Math.abs(z + layout.cg - station) < .001, name + ' station');
    }
    layout.passenger.forEach(([s, h], i) => {
      sill(i + 1 + 'L', -1, s, h);
      sill(i + 1 + 'R', 1, s, h);
    });
    for (const [name, side, s, h] of layout.cargo) sill(name, side, s, h);
    assert.ok(Math.abs(pos.engine_2[0] - pos.engine_1[0] - 18.79) < .001);
    assert.ok(Math.abs(pos.engine_1[1] + layout.datum - 1.97 - spec.structure.nacelle.clearance) < .001);
    assert.ok(Math.abs(pos.service_fuel_R[0] + pos.service_fuel_L[0]) < .001);
    for (const key of ['tow', 'power', 'fuel_L', 'fuel_R', 'water', 'waste']) assert.ok(pos['service_' + key]);
    for (const n of glb.nodes.filter((n) => n.name.startsWith('ctl_'))) assert.ok(Math.abs(Math.hypot(...n.extras.hinge) - 1) < 1e-5);
  }
  console.log('PASS a350' + suffix, size.map((x) => x.toFixed(3)).join(' × '), 'm XYZ,', tris, 'triangles,', draws, 'primitives');
}
