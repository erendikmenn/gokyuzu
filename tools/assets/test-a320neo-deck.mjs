// After generating the detailed deck, run node tools/assets/test-a320neo-deck.mjs [asset-root].
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';

const root = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });

async function inspect(suffix) {
  const file = path.join(root, 'assets/aircraft/a320neo', 'a320neo_cockpit' + suffix + '.glb');
  const doc = (await io.readBinary(await readFile(file))).getRoot();
  const solids = [], displays = new Map(), nodes = new Map();
  let triangles = 0, draws = 0;
  for (const node of doc.listNodes()) {
    const name = node.getName();
    nodes.set(name, node);
    for (const primitive of node.getMesh()?.listPrimitives() || []) {
      const mat = primitive.getMaterial();
      const geom = new BufferGeometry();
      geom.setAttribute('position', new BufferAttribute(primitive.getAttribute('POSITION').getArray(), 3));
      geom.setIndex(new BufferAttribute(primitive.getIndices().getArray(), 1));
      const mesh = new Mesh(geom, new MeshBasicMaterial());
      mesh.name = name;
      mesh.matrixWorld.fromArray(node.getWorldMatrix());
      draws++;
      triangles += geom.index.count / 3;
      if (name.startsWith('screen_')) {
        assert.equal(geom.index.count, 6);
        assert.equal(geom.attributes.position.count, 4);
        assert.ok(primitive.getAttribute('TEXCOORD_0'));
        displays.set(name, mesh);
      } else if (mat?.getAlphaMode() !== 'BLEND') solids.push(mesh);
    }
  }

  // Probe points near every edge of each display. The original upper bezel
  // obscured the first row even though all of the screen meshes were visible.
  const failures = [];
  const ray = new Raycaster();
  for (const side of ['capt', 'fo']) {
    for (const id of ['pfd_' + side, 'nd_' + side, 'ewd', 'sd', 'isis']) {
      const screen = displays.get('screen_' + id);
      assert.ok(screen, id);
      const pos = screen.geometry.attributes.position;
      const corners = Array.from({ length: pos.count }, (_, i) =>
        new Vector3().fromBufferAttribute(pos, i).applyMatrix4(screen.matrixWorld));
      const centre = corners.reduce((v, p) => v.add(p), new Vector3()).divideScalar(corners.length);
      const eye = new Vector3(side === 'capt' ? -.53 : .53, .66, -14.06);
      for (const p of [...corners, centre]) {
        const target = p.clone().lerp(centre, .03);
        ray.set(eye, target.clone().sub(eye).normalize());
        ray.far = eye.distanceTo(target) - .0002;
        const hit = ray.intersectObjects(solids, false)[0];
        if (hit) failures.push([side, id, p.toArray().map(t => +t.toFixed(3)), hit.object.name]);
      }
    }
  }
  console.log(file, { draws, triangles, screens: displays.size });
  assert.deepEqual(failures, []);
  assert.equal(displays.size, 7);
  assert.ok(nodes.get('interior').getExtras().parkedWipers);
  const lamps = nodes.get('light_gear_down').getMesh().listPrimitives();
  assert.equal(lamps.length, 1);
  assert.equal(lamps[0].getIndices().getCount(), 9);
  assert.ok(lamps[0].getMaterial().getEmissiveFactor()[1] > 0);
  // A horizontal probe through the headrest-to-shoulder joint used to
  // miss both seats completely when the backs and mounts tilted apart.
  for (const side of [-1, 1]) {
    ray.set(new Vector3(0, .520, -13.749), new Vector3(side, 0, 0));
    ray.near = .42;
    ray.far = .50;
    assert.equal(ray.intersectObjects(solids, false)[0]?.object.name, 'ck_shell_cast', 'headrest support');
  }
  ray.near = 0;
  // The parked wipers should stay below the view, including the captain's
  // approach centreline. Probe a fan from level flight down to 6 degrees.
  for (const x of [-.53, .53]) {
    for (let i = -12; i <= 12; i++) {
      for (const slope of [0, .053, .105]) {
        ray.set(new Vector3(x, .66, -14.06), new Vector3(i / 100, -slope, -1).normalize());
        ray.far = 1.2;
        assert.equal(ray.intersectObjects(solids, false).length, 0, 'windshield centreline');
      }
    }
  }
  // Stay below the old A320 triangle count and within the 737 draw budget.
  assert.ok(draws <= 43 && triangles <= 103001);
  for (const n of ['ck_stick_capt', 'ck_stick_fo', 'ck_gear_lever', 'ck_sb_lever', 'ck_flap_lever',
    'ck_thr_1', 'ck_thr_2', 'ck_pedal_capt_L', 'ck_pedal_capt_R', 'ck_pedal_fo_L', 'ck_pedal_fo_R']) {
    const primitives = nodes.get(n).getMesh().listPrimitives();
    assert.equal(primitives.length, 1);
    assert.ok(primitives[0].getAttribute('COLOR_0'));
  }
}

for (const suffix of ['', '.phone']) await inspect(suffix);
