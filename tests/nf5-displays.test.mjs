import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createRig, model } from '../src/aircraft/nf5/model.js';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { createFlightState, DEG, readFlight } from '../src/avionics/core.js';
import { createCameraRig } from '../src/ui/camera.js';

test('late attachment derives planar glass UVs, registers both screens and reuses them on the full rig', () => {
  const rig = createRig(new THREE.Group());
  assert.deepEqual(model.displays, { screen_hud: 'nf5.hud', screen_instruments: 'nf5.instruments' });
  assert.deepEqual(rig.screens, {});
  rig.setView('cockpit');
  const interior = new THREE.Group(); interior.name = 'interior';
  const outline = [[-73, 0], [73, 0], [84, 12], [84, 97], [70, 112], [-70, 112], [-84, 97], [-84, 12]];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(
    outline.flatMap(([x, h]) => [x / 1000, 0.83 + h / 1000, -3.386 - 0.52 * h / 1000]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
  const glass = new THREE.Mesh(geo); glass.name = 'hud_glass';
  const lenses = new THREE.Mesh(); lenses.name = 'gauge_glass';
  interior.add(glass, lenses);
  const scene = new THREE.Group(); scene.add(interior);
  rig.attachCockpit(scene);
  assert.ok(rig.cockpitReady && interior.visible);
  const { screen_hud: hud, screen_instruments: panel } = rig.screens;
  assert.deepEqual(Object.keys(rig.screens).sort(), Object.keys(model.displays).sort());
  assert.equal(hud.parent, glass);
  assert.equal(glass.geometry.attributes.uv, undefined);
  assert.deepEqual(hud.geometry.index.array, geo.index.array);
  const uv = hud.geometry.attributes.uv;
  for (const [i, [x, h]] of outline.entries()) {
    assert.ok(Math.abs(uv.getX(i) - (x + 84) / 168) < 1e-6);
    assert.ok(Math.abs(uv.getY(i) - h / 112) < 1e-6);
  }
  assert.equal(panel.geometry.index.count, 12);   // panel plane + the standby compass face (one mesh, one draw)
  assert.equal(panel.parent, interior);
  const full = createRig(new THREE.Group());
  full.attachCockpit(scene);
  assert.equal(full.screens.screen_hud, hud);
  assert.equal(full.screens.screen_instruments, panel);
  const visibleScreens = () => {
    const names = [];
    full.object.traverseVisible(o => { if (Object.hasOwn(model.displays, o.name)) names.push(o.name); });
    return names.sort();
  };
  assert.deepEqual(visibleScreens(), []);
  full.setView('cockpit');
  assert.deepEqual(visibleScreens(), Object.keys(model.displays).sort());
});

// Record actual drawing commands, rejecting non-finite coordinates and unbalanced canvas state.
function draw(type, changes, { night = 0, flight, render } = {}) {
  const def = DISPLAY_SPECS[type], ops = [], g = {};
  let depth = 0;
  for (const op of ['beginPath', 'moveTo', 'lineTo', 'closePath', 'clip', 'fill', 'stroke', 'arc',
    'fillText', 'fillRect', 'rect', 'translate', 'scale', 'rotate', 'save', 'restore']) {
    g[op] = (...args) => {
      if (op === 'save') depth++;
      if (op === 'restore') assert.ok(--depth >= 0);
      assert.ok(args.every(v => typeof v !== 'number' || Number.isFinite(v)), op);
      ops.push([op, ...args]);
    };
  }
  const world = { environment: { night } };
  const state = createFlightState();
  if (flight) readFlight(state, flight, world, 1 / 30);
  const renderFrame = render ?? def.create({ ...def, opts: {} });
  renderFrame(g, Object.assign(state, changes), { world, flight });
  assert.equal(depth, 0);
  return ops;
}

const fpm = ops => ops.find(([op, , , r]) => op === 'arc' && r === 4.2);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} should equal ${b}`);
const pilotEye = new THREE.Vector3(0, 0.905, -2.62);
const glassPlane = new THREE.Plane().setFromCoplanarPoints(
  new THREE.Vector3(-0.073, 0.83, -3.386), new THREE.Vector3(0.073, 0.83, -3.386),
  new THREE.Vector3(0.070, 0.942, -3.44424));

function glassPoint(eye, direction) {
  const hit = new THREE.Ray(eye, direction.clone().normalize()).intersectPlane(glassPlane, new THREE.Vector3());
  return [84 + hit.x * 1000, (0.942 - hit.y) * 1000];
}

test('HUD projects flight path at the narrow glass scale, and signals an off-glass path', () => {
  const type = 'nf5.hud', def = DISPLAY_SPECS[type];
  const elevation = (y, z) => Math.atan2(y - 0.905, -2.62 - z) * 180 / Math.PI;
  assert.ok(Math.abs(def.fovDeg - (elevation(0.942, -3.44424) - elevation(0.83, -3.386))) < 0.02);
  assert.ok(Math.abs(def.boresight - (0.942 - 0.905) / 0.112) < 0.001);
  const level = fpm(draw(type, {}));
  const climb = fpm(draw(type, { pitch: 2, vz: -100, vy: 100 * Math.tan(DEG) }));
  assert.equal(level[1], def.vw / 2);
  assert.equal(level[2], def.vh * def.boresight);
  near(climb[2], glassPoint(pilotEye, new THREE.Vector3(0, -Math.tan(DEG), -1))[1]);
  const banked = fpm(draw(type, { pitch: 2, vz: -100, vy: 100 * Math.tan(DEG), roll: 90 }, { night: 1 }));
  assert.ok(banked[1] > level[1]);
  assert.equal(banked[2], level[2]);
  for (const vx of [-100, 100]) {
    const offGlass = draw(type, { vx });
    assert.equal(fpm(offGlass), undefined);
    const edgeX = vx < 0 ? 12 : def.vw - 12;
    assert.ok(offGlass.some(([op, x, y]) => op === 'translate' && x === edgeX && y === level[2]));
  }
});

test('body-relative FPM stays on the same side through both verticals and the inverted top of a loop', () => {
  for (const sideways of [-3, 3]) {
    const bodyVelocity = new THREE.Vector3(3 * sideways, -12, -240);
    const [x, y] = glassPoint(pilotEye, bodyVelocity);
    for (const pitch of [89, 90, 91, 180, 269, 270, 271]) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * DEG, -42 * DEG, -17 * DEG, 'YXZ'));
      const angles = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      const flight = { quaternion: q, velocity: bodyVelocity.clone().applyQuaternion(q),
        pitch: angles.x / DEG, heading: -angles.y / DEG, roll: -angles.z / DEG };
      const marker = fpm(draw('nf5.hud', {}, { flight }));
      assert.ok(marker, `FPM missing at ${pitch}°`);
      near(marker[1], x); near(marker[2], y);
    }
  }
});

test('NF-5 horizon and flight path follow the actual cockpit eye as the camera spring settles at 4 G', () => {
  const camera = new THREE.PerspectiveCamera();
  const rig = createCameraRig(camera, null, null);
  rig.setAircraft({ eye: { pilot: pilotEye } }, { category: 'fighter' });
  rig.setMode('cockpit');
  const flight = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(),
    velocity: new THREE.Vector3(1, 0, -100), gForce: 1 };
  const def = DISPLAY_SPECS['nf5.hud'];
  const render = def.create({ ...def, opts: { eyeOffset: rig.cockpitEyeOffset } });
  function checkFrame() {
    rig.update(1 / 60, flight);
    const ops = draw('nf5.hud', {}, { render, flight });
    const inverse = flight.quaternion.clone().invert();
    const [x, y] = glassPoint(camera.position.clone().sub(flight.position).applyQuaternion(inverse),
      flight.velocity.clone().applyQuaternion(inverse));
    const marker = fpm(ops);
    near(marker[1], x); near(marker[2], y);
    // A horizontal ground-velocity ray must lie on the drawn horizon, including when the aircraft banks.
    const rung = ops.findIndex(([op, x]) => op === 'moveTo' && x === 24);
    assert.ok(rung >= 0);
    const origin = ops.slice(0, rung).findLast(([op]) => op === 'translate');
    const [, angle] = ops.slice(0, rung).findLast(([op]) => op === 'rotate');
    near(-(x - origin[1]) * Math.sin(angle) + (y - origin[2]) * Math.cos(angle), ops[rung][2]);
    return y;
  }
  const oneG = checkFrame();
  flight.gForce = 4;
  const transient = checkFrame();
  assert.ok(transient > oneG && transient < oneG + 33);
  for (let i = 0; i < 180; i++) rig.update(1 / 60, flight);
  assert.ok(Math.abs(checkFrame() - oneG - 33) < 0.01);
  flight.quaternion.setFromEuler(new THREE.Euler(2 * DEG, 0, -31 * DEG, 'YXZ'));
  flight.velocity.set(3, 0, -120);
  checkFrame();  // lateral and fore/aft spring displacement as well
});

test('seven analog faces fit on one 10 Hz texture and each instrument responds to its flight input', () => {
  const type = 'nf5.instruments', def = DISPLAY_SPECS[type];
  assert.equal(def.hz, 10);
  assert.ok(def.size <= 512);
  const level = draw(type, {});
  for (const [field, value] of Object.entries({ ias: 160, pitch: 4, roll: 15, alt: 3210, hdgMag: 42, vs: -1500, aoa: 6, g: 2.5 })) {
    assert.notDeepEqual(draw(type, { [field]: value }), level, field);
  }
  assert.equal(level.filter(([op]) => op === 'scale').length, 7);
  assert.ok(draw(type, { alt: 3210 }, { night: 1 }).some(([op, s]) => op === 'fillText' && s === '03210'));
});

test('airspeed needle follows the baked graduations, then flags readings above 550 KIAS', () => {
  for (const ias of [275, 549, 550, 550.1, 679]) {
    const ops = draw('nf5.instruments', { ias });
    const labels = ops.filter(([op]) => op === 'fillText').map(([, label]) => label);
    near(ops.find(([op]) => op === 'rotate')[1], Math.min(ias, 550) / 550 * 330 * DEG);
    assert.ok(labels.includes('550'));
    assert.equal(labels.includes('550+'), ias > 550);
    assert.equal(labels.includes(Math.round(ias) + ' KT'), ias > 550);
  }
});

test('ADI pitch marks scroll continuously to both poles inside the aperture', () => {
  for (const sign of [-1, 1]) {
    for (const pitch of [55, 56, 65, 79, 80, 88.5, 90]) {
      const ops = draw('nf5.instruments', { pitch: sign * pitch });
      for (const [angle, width] of [[80, 26], [90, 14]]) {
        const expected = sign * (pitch - angle) * 2.6;
        const rung = ops.find(([op, x, y], i) => op === 'moveTo' && x === -width &&
          Math.abs(y - expected) < 1e-6 && ops[i + 1]?.[0] === 'lineTo' && ops[i + 1][1] === width);
        assert.ok(rung, `missing ${sign * angle}° mark at ${sign * pitch}° pitch`);
      }
    }
  }
});

test('parked: residual creep (1.7e-6 m/s) keeps the FPM centred, not an off-glass arrow', () => {
  const level = fpm(draw('nf5.hud', {}));
  const creep = fpm(draw('nf5.hud', { vx: 1.7e-6, vy: 0, vz: 0, onGround: true }));
  assert.ok(creep, 'FPM must stay on the glass');
  near(creep[1], level[1]); near(creep[2], level[2]);
});

test('ADI ball is continuous through the vertical: pitch 91 equals pitch 89 rolled 180°', () => {
  const marks = (ops, roll) => {
    const out = [];
    let rot = 0, inBall = false;
    for (let i = 0; i < ops.length; i++) {
      const [op, a, b] = ops[i];
      if (op === 'rotate' && !inBall && Math.abs(a + roll * DEG) < 1e-9) { rot = a; inBall = true; }
      if (op === 'restore' && inBall) break;   // the rolled ball only, not the fixed aircraft symbol or bank ticks
      if (!inBall) continue;
      if (op === 'moveTo' && ops[i + 1]?.[0] === 'lineTo' && Math.abs(b) <= 100 && ops[i + 1][2] === b && ops[i + 1][1] === -a) out.push([Math.abs(a), b]);
    }
    return { rot, out };
  };
  const over = marks(draw('nf5.instruments', { pitch: 91, roll: 30 }), 30);
  const flipped = marks(draw('nf5.instruments', { pitch: 89, roll: 210 }), 210);
  assert.ok(over.out.length >= 5, 'ADI marks found');
  // a 180° extra roll mirrors the drawing through the dial centre: each mark at y in one is at -y in the other
  const key = (list, s) => list.map(([w, y]) => `${w}:${(s * y).toFixed(3)}`).sort().join(' ');
  assert.equal(key(flipped.out, -1), key(over.out, 1));
});

test('standby magnetic compass card turns with the heading (the baked "33 N 03" card is covered)', () => {
  const labels = (hdgMag) => draw('nf5.instruments', { hdgMag }).filter(([op]) => op === 'fillText').map(([, t]) => t);
  const at = (hdgMag) => {
    const ops = draw('nf5.instruments', { hdgMag });
    const start = ops.findIndex(([op, , , w, h]) => op === 'rect' && Math.abs(w - 72) < 1e-9 && Math.abs(h - 25.5) < 1e-9);
    assert.ok(start >= 0, 'compass window drawn');
    return ops.slice(start).filter(([op]) => op === 'fillText').map(([, t, x]) => [t, x]);
  };
  const north = at(0), east = at(90), half = at(100);
  assert.deepEqual(north.find(([t]) => t === 'N'), ['N', 0]);
  assert.deepEqual(east.find(([t]) => t === 'E'), ['E', 0]);
  assert.ok(!east.some(([t]) => t === 'N'), 'N leaves the window at 090');
  assert.deepEqual(half.find(([t]) => t === 'E'), ['E', -5]);   // 10° right of E: the card moves 5 mm left
  assert.ok(labels(0).length > 0);
});

test('stick, throttles, pedals, gear handle and the pilot\'s arms follow the controls, in one draw per material', () => {
  const interior = new THREE.Group(); interior.name = 'interior';
  const metal = new THREE.MeshStandardMaterial({ name: 'ck_metal' }), crew = new THREE.MeshStandardMaterial({ name: 'crew' });
  const node = (name, at, parent = interior) => {
    const o = new THREE.Group(); o.name = name; o.position.set(...at); parent.add(o); return o;
  };
  const mesh = (name, mat, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(.02, .02, .02), mat); m.name = name; parent.add(m); return m; };
  const c = {
    stick: node('cockpit_stick', [0, 0, -2.85]), throttle: node('cockpit_throttle', [-.3, .2, -2.86]),
    left: node('cockpit_pedal_L', [-.157, -.09, -3.28]), right: node('cockpit_pedal_R', [.157, -.09, -3.28]),
    gear: node('cockpit_gear', [-.296, .48, -3.24]),
  };
  for (const [k, n] of Object.entries(c)) mesh(k + '_metal', metal, n);
  const wrist = node('wrist_R', [0, .4, .05], c.stick);
  mesh('hand_R', crew, c.stick);
  const sleeve = mesh('sleeve_R', crew, interior);
  sleeve.position.set(.15, .44, -2.63);
  const scene = new THREE.Group(); scene.add(interior);
  const rig = createRig(new THREE.Group());
  rig.attachCockpit(scene);
  const batches = [];
  interior.traverse((o) => { if (o.isBatchedMesh) batches.push(o); });
  assert.deepEqual(batches.map((b) => b.name).sort(), ['moving_ck_metal', 'moving_crew']);
  const pose = (v) => { for (let i = 0; i < 40; i++) rig.update(1 / 30, { gear: 1, engines: [{ throttle: 0 }], lights: {}, ...v }); interior.updateMatrixWorld(true); };
  const tip = (n, y = .4) => n.localToWorld(new THREE.Vector3(0, y, 0));
  const cuff = () => sleeve.localToWorld(new THREE.Vector3(0, 0, -reach));
  const reach = wrist.getWorldPosition(new THREE.Vector3()).distanceTo(sleeve.getWorldPosition(new THREE.Vector3()));
  // outside the cockpit view nothing in there moves
  pose({ elevator: 1 });
  assert.equal(c.stick.rotation.x, 0);
  rig.setView('cockpit');
  pose({});
  const rest = { stick: tip(c.stick), throttle: tip(c.throttle), left: tip(c.left), right: tip(c.right), gear: c.gear.localToWorld(new THREE.Vector3(0, 0, .06)) };
  pose({ elevator: 1, aileron: 1, rudder: 1, engines: [{ throttle: 1 }], gear: 0 });
  assert.ok(tip(c.stick).z > rest.stick.z + .05, 'nose up: the stick comes back');
  assert.ok(tip(c.stick).x > rest.stick.x + .05, 'right roll: the stick goes right');
  assert.ok(tip(c.throttle).z < rest.throttle.z - .15, 'power: the throttles go forward');
  assert.ok(tip(c.right).z < rest.right.z - .04 && tip(c.left).z > rest.left.z + .04, 'right rudder: the right pedal goes forward');
  assert.ok(c.gear.localToWorld(new THREE.Vector3(0, 0, .06)).y > rest.gear.y + .03, 'gear up: the handle is up');
  assert.ok(cuff().distanceTo(wrist.getWorldPosition(new THREE.Vector3())) < 1e-6, 'the sleeve ends at the cuff of the hand');
  // the full model takes the cockpit over in its loaded pose: the same batches, and the sleeve follows again
  sleeve.quaternion.identity(); sleeve.scale.setScalar(1);
  const full = createRig(new THREE.Group());
  full.attachCockpit(scene);
  full.setView('cockpit');
  full.update(1 / 30, { gear: 1, engines: [{ throttle: 0 }], lights: {}, elevator: 1, aileron: 1 });
  interior.updateMatrixWorld(true);
  assert.ok(cuff().distanceTo(wrist.getWorldPosition(new THREE.Vector3())) < 1e-6);
  let n = 0; interior.traverse((o) => { if (o.isBatchedMesh) n++; });
  assert.equal(n, 2);
});
