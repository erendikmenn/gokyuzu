// Generated exterior only. Exercise the actual parent chains, even behind closed doors.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Box3, Group, Vector3 } from 'three';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { bindGear } from '../src/aircraft/a350/gear.js';
import layout from '../src/aircraft/a350/layout.json' with { type: 'json' };
import { model } from '../src/aircraft/a350/model.js';
import spec from '../src/aircraft/a350/spec.js';

// Read just the Draco POSITION streams using Three's bundled glTF decoder.
async function decode(file) {
  const lib = (name) => readFileSync(new URL(import.meta.resolve('three/addons/libs/draco/gltf/' + name)));
  const createDecoder = runInNewContext(lib('draco_wasm_wrapper.js') + ';DracoDecoderModule', { TextDecoder });
  const draco = await createDecoder({ wasmBinary: lib('draco_decoder.wasm') });
  const bytes = readFileSync(file);
  const glb = glbJson(bytes);
  const decoder = new draco.Decoder();
  function points(primitive) {
    const ext = primitive.extensions.KHR_draco_mesh_compression;
    const view = glb.bufferViews[ext.bufferView];
    const start = 28 + bytes.readUInt32LE(12) + (view.byteOffset ?? 0);
    const mesh = new draco.Mesh();
    const status = decoder.DecodeArrayToMesh(bytes.subarray(start, start + view.byteLength), view.byteLength, mesh);
    if (!status.ok()) throw Error(status.error_msg());
    const positions = decoder.GetAttributeByUniqueId(mesh, ext.attributes.POSITION);
    const array = new draco.DracoFloat32Array();
    assert.ok(decoder.GetAttributeFloatForAllPoints(mesh, positions, array));
    const result = [];
    for (let i = 0; i < array.size(); i += 3) {
      result.push(new Vector3(array.GetValue(i), array.GetValue(i + 1), array.GetValue(i + 2)));
    }
    draco.destroy(array);
    draco.destroy(mesh);
    return result;
  }
  const scene = new Group();
  const parts = glb.nodes.map((node) => {
    const part = new Group();
    assert.ok(!node.matrix && !node.rotation && !node.scale, node.name + ' neutral axes');
    part.name = node.name;
    if (node.translation) part.position.fromArray(node.translation);
    if (node.mesh != null && /^(gear_|wheel_|truck_|oleo_|damper_|brace_|torque_)/.test(node.name)) {
      part.points = glb.meshes[node.mesh].primitives.flatMap(points);
    }
    return part;
  });
  draco.destroy(decoder);
  glb.nodes.forEach((node, i) => node.children?.forEach((j) => parts[i].add(parts[j])));
  for (const i of glb.scenes[glb.scene].nodes) scene.add(parts[i]);
  sweep(scene);
}

// Projection intervals over the decoded vertices bound every triangle, even
// where a door crosses a tyre between vertices. Any separating axis proves a
// lower bound on clearance. Use a full cylinder per tyre for *all* spin angles.
function project(shape, axes) {
  const part = shape.wheel ?? shape;
  const m = part.matrixWorld;
  const origin = new Vector3().setFromMatrixPosition(m);
  const inverse = m.clone().invert();
  return axes.map((axis) => {
    const local = axis.clone().transformDirection(inverse);
    const offset = origin.dot(axis);
    if (shape.wheel) {
      const centre = offset + local.x * shape.x;
      const extent = Math.abs(local.x) * shape.half + Math.hypot(local.y, local.z) * shape.radius;
      return [centre - extent, centre + extent];
    }
    let min = Infinity, max = -Infinity;
    for (const p of part.points) {
      const s = p.dot(local);
      min = Math.min(min, s);
      max = Math.max(max, s);
    }
    return [offset + min, offset + max];
  });
}

function tyres(wheel, nose) {
  return [-1, 1].map((side) => {
    const points = wheel.points.filter((p) => p.x * side > 0);
    const { min, max } = new Box3().setFromPoints(points);
    const radius = Math.max(...points.map((p) => Math.hypot(p.y, p.z)));
    const x = (min.x + max.x) / 2;
    assert.ok(Math.abs(x * side * 2 - (nose ? layout.nosePair : layout.mainPair)) < .001);
    assert.ok(Math.abs(radius - (nose ? layout.noseRadius : layout.mainRadius)) < .001);
    return { wheel, x, half: (max.x - min.x) / 2, radius };
  });
}

const minima = new Map();
function check(label, a, b, gear, limit = .025) {
  let gap = -Infinity;
  for (let i = 0; i < a.length; i++) gap = Math.max(gap, a[i][0] - b[i][1], b[i][0] - a[i][1]);
  assert.ok(gap > limit, label + ' gear=' + gear + ' gap=' + gap);
  minima.set(label, Math.min(minima.get(label) ?? Infinity, gap));
}

function sweep(scene) {
  const find = (name) => scene.getObjectByName(name);
  const update = bindGear(find);
  const directions = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1]]
    .map((v) => new Vector3(...v).normalize());
  const legs = ['nose', 'main_L', 'main_R'].map((key) => {
    const nose = key === 'nose', kind = nose ? 'nose' : 'main';
    const upper = find('brace_' + key + '_upper'), lower = find('brace_' + key + '_lower');
    const leg = find('gear_' + key), pin = find('brace_' + key + '_pin');
    const truck = find('truck_' + key), oleo = find('oleo_' + key);
    const inboard = pin.position.clone().setY(0).normalize();
    const first = lower.position.clone().sub(upper.position);
    const second = pin.position.clone().add(leg.position).sub(lower.position);
    const axles = (nose ? [''] : ['_F', '_A']).map((end) => find('wheel_' + key + end));
    if (!nose) assert.ok(Math.abs(axles[0].position.distanceTo(axles[1].position) - layout.axleSpacing) < .001);
    const wheels = axles.flatMap((axle) => tyres(axle, nose));
    const doors = ['L', 'R'].map((side) => find('gear_door_' + kind + '_' + side));
    const scissor = find('torque_' + key + '_upper');
    const struts = [leg, oleo, scissor, find('torque_' + key + '_lower')];
    if (!nose) struts.push(find('damper_' + key + '_body'), find('damper_' + key + '_rod'));
    return (gear) => {
      const angle = Math.abs(nose ? leg.rotation.x : leg.rotation.z);
      if (gear >= .87) assert.equal(angle, 0);
      if (gear <= .16) assert.ok(Math.abs(angle - (nose ? 95 : 90) * Math.PI / 180) < 1e-6);
      const knee = upper.localToWorld(first.clone());
      const end = lower.localToWorld(second.clone());
      assert.ok(knee.distanceTo(lower.position) < 1e-5, key + ' knee');
      assert.ok(end.distanceTo(pin.getWorldPosition(new Vector3())) < 1e-5, key + ' lug');
      assert.ok(leg.worldToLocal(knee).dot(inboard) > .49, key + ' fold');
      for (const p of [leg, upper, lower]) assert.equal(p.visible, gear > .16);
      for (const p of doors) {
        if (gear === 0 || gear === 1) assert.equal(Math.abs(p.rotation.z), 0);
        if (gear >= .16 && gear <= .87) assert.equal(Math.abs(p.rotation.z), Math.PI / 2);
      }
      const axes = directions.concat(directions.slice(0, 3).map((v) => v.clone().transformDirection(leg.matrixWorld)),
        new Vector3(1, 0, 0).transformDirection(truck.matrixWorld),
        new Vector3(0, 0, 1).transformDirection(truck.matrixWorld));
      const volumes = new Map();
      const volume = (p) => {
        if (!volumes.has(p)) volumes.set(p, project(p, axes));
        return volumes.get(p);
      };
      const separate = (label, a, b, limit) => check(kind + ' ' + label, volume(a), volume(b), gear, limit);
      separate('doors', doors[0], doors[1]);
      for (const door of doors) {
        for (const p of wheels) separate('tyre-door', p, door);
        separate('truck-door', truck, door);
        for (const p of [...struts, upper, lower]) separate('leg-door', p, door);
      }
      for (const [i, tyre] of wheels.entries()) {
        for (const other of wheels.slice(i + 1)) separate('tyres', tyre, other, nose ? .35 : .54);
        for (const p of [...struts, upper, lower]) separate('tyre-leg', tyre, p);
      }
      for (const p of [upper, lower]) {
        separate('brace-truck', p, truck);
        separate('brace-oleo', p, oleo);
      }
      separate('upper brace-strut', upper, leg);
      separate('strut-truck', leg, truck);
      separate('strut-truck', scissor, truck);
      // The lower link meets the lug by design. Check against a 250 mm
      // radius around the shaft, including its collars, up to that joint.
      const normal = inboard.clone().transformDirection(leg.matrixWorld);
      const centre = leg.position.dot(normal);
      check(kind + ' lower brace-barrel', project(lower, [normal]), [[centre - .25, centre + .25]], gear);
      // The aircraft X span includes tyres, brake packs and axle ends.
      const spans = [truck, ...wheels].map((p) => volume(p)[0]);
      return [Math.min(...spans.map((p) => p[0])), Math.max(...spans.map((p) => p[1]))];
    };
  });
  // Compare every moving frame except wheel spin, which keeps advancing.
  const frames = [];
  scene.traverse((p) => {
    if (p.points && !p.name.startsWith('wheel_')) frames.push(p);
  });
  const outbound = [];
  for (let i = 0; i <= 400; i++) {
    const gear = Math.abs(200 - i) / 200;
    update(.02, { gear, wheelSpeed: 7 });
    scene.updateMatrixWorld();
    const pose = frames.flatMap((p) => p.matrixWorld.elements);
    if (i <= 200) outbound.push(pose);
    else assert.deepEqual(pose, outbound[400 - i], 'return path at ' + gear);
    const [, left, right] = legs.map((measure) => measure(gear));
    check('opposite trucks', [left], [right], gear, 1.2);
  }
  // Check the nose scissors through the full taxi steering range at static load.
  for (let degrees = -spec.gear.steerMax; degrees <= spec.gear.steerMax; degrees++) {
    update(0, { gear: 1, onGround: true, steer: degrees * Math.PI / 180 });
    scene.updateMatrixWorld();
    legs[0](1);
  }
  console.log('PASS A350 retract/extend, 401 poses + taxi steering, minimum projected gaps (m)',
    Object.fromEntries([...minima].map(([k, v]) => [k, v.toFixed(3)])));
}

const file = new URL(model.url);
if (existsSync(file)) await decode(file);
else console.log('SKIP A350 clearance sweep (build the exterior first)');
