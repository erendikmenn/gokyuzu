// Check the actual gear-door frames. The F-16 door turns local +Y down,
// and a new Three SpotLight starts one metre above its parent by default.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { parseSkeleton } from '../src/app/aircraft-lod.js';

const ink = new Proxy({}, { get: (_, k) => /Gradient$/.test(k) ? () => ({ addColorStop() {} }) : () => {} });
globalThis.document = { createElement: () => ({ style: {}, getContext: () => ink }) };
for (const id of ['nf5','f16']) {
  const { createRig } = await import('../src/aircraft/'+id+'/model.js');
  for (const suffix of ['', '.phone']) {
    const file = new URL('../assets/aircraft/'+id+'/'+id+suffix+'.glb', import.meta.url);
    if (!existsSync(file)) { console.log('SKIP missing model', id, suffix); continue; }
    const body = await parseSkeleton(glbJson(readFileSync(file)), { preload() {} });
    const rig = createRig(body), lamps = [];
    rig.object.traverse(o => { if (o.isSpotLight) lamps.push(o); });
    assert.equal(lamps.length, 1);
    const [beam] = lamps;
    const world = node => node.getWorldPosition(new THREE.Vector3());
    const update = (lights, gear = 1) => {
      rig.update(1/30, { gear, onGround: gear === 1, lights, engines: [{},{}] });
      assert.ok(!beam.castShadow);
      return beam.intensity;
    };
    for (const heading of [0, Math.PI/2, Math.PI, -Math.PI/2]) {
      rig.object.rotation.y = -heading;
      rig.object.position.set(1234567, 97, -7654321);
      for (const landing of [false,true,false]) {
        const power = update({ taxi: true, landing });
        assert.ok(power > 0);
        const source = body.getObjectByName(id === 'f16' && landing ? 'light_landing' : 'light_taxi');
        assert.ok(world(beam).distanceTo(world(source)) < .001, id+' socket');
        const d = world(beam.target).sub(world(beam)).normalize();
        assert.ok(d.y < -.04 && d.y > -.08, id+' beam must depress with gear down');
        assert.ok(d.x*Math.sin(heading)-d.z*Math.cos(heading) > .995);
      }
      assert.equal(update({}), 0);
      assert.equal(update({ taxi: true, landing: true }, .7), 0);
      assert.equal(update({ landing: true }, 0), 0);
    }
    console.log('PASS', id+suffix, 'single light, socket alignment, four headings, stow and redeploy');
  }
}
