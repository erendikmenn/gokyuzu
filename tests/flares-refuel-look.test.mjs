// What is drawn on the aircraft in the air: the burning flares (src/app/flares.js: heads, trails, light) through random flights, and the open
// receptacle under the boom (src/refuel/receivers.js) of every jet that has one.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Canvas, seen } from './strict-canvas.mjs';
globalThis.document = { createElement: () => new Canvas() };
const { createFlares, createFlareLight, dispenserPoints, FLARE, FLARE_PRESETS } = await import('../src/app/flares.js');
const { receiverFor } = await import('../src/refuel/receivers.js');

let seed = 20261223;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, span = (a, b) => a + (b - a) * rnd();
const jet = () => { const o = new THREE.Object3D(); o.rotation.order = 'YXZ'; return o; };
const points = dispenserPoints({ length: 15, height: 4.9 });

function show(preset = 'desktop') {
  const scene = new THREE.Scene(), light = preset === 'desktop' ? createFlareLight() : null, fx = createFlares(scene, { preset, light });
  const at = fx.heads.geometry.getAttribute('aPos').array, g = fx.smoke.mesh.geometry, a = (n) => g.getAttribute(n).array;
  return { scene, light, fx, pool: FLARE_PRESETS[preset].pool,
    burning() { const r = [], from = fx.heads.position; for (let i = 0; i < at.length; i += 4) if (at[i + 3] > 0) r.push({ slot: i / 4, x: at[i] + from.x, y: at[i + 1] + from.y, z: at[i + 2] + from.z, w: at[i + 3] }); return r; },   // (from the mesh, which goes along)
    trails() { const p = a('aP0'), q = a('aP1'), t = a('aT'), c = a('aCol'), r = []; for (let i = 0; i < t.length / 2; i++) if (c[i * 4 + 3]) r.push({ long: Math.hypot(p[i * 3] - q[i * 3], p[i * 3 + 1] - q[i * 3 + 1], p[i * 3 + 2] - q[i * 3 + 2]), from: t[i * 2], to: t[i * 2 + 1] }); return r; } };
}

const tests = {
  'any flight: never more than the pool, every flare where it can be, the light among them and out with the last'() {
    for (const preset of ['desktop', 'phone']) for (let n = 0; n < 30; n++) {
      const s = show(preset), o = jet(), v = new THREE.Vector3(), hz = [24, 30, 60, 120, 144][n % 5];
      o.position.set(span(-6e4, 6e4), span(30, 12000), span(-6e4, 6e4));
      let time = 0, shot = 0, most = 0, speed = span(60, 600), pitch = 0, turn = 0, bank = 0;
      for (let i = 0; i < hz * 24; i++) {
        const dt = rnd() < 0.02 ? 0 : rnd() < 0.01 ? 0.25 : 1 / hz;                                      // (paused frames, a hitch)
        if (i % hz === 0) { pitch = span(-0.5, 0.5); turn = span(-0.4, 0.4); bank = span(-3, 3); }
        o.rotation.set(o.rotation.x + (pitch - o.rotation.x) * dt, o.rotation.y + turn * dt, o.rotation.z + (bank - o.rotation.z) * dt);
        v.set(0, 0, -speed).applyEuler(o.rotation); o.position.addScaledVector(v, dt);
        if (dt && i < hz * 16 && rnd() < 3 / hz) { s.fx.salvo(o, v, points); shot++; }
        time += dt; s.fx.update(dt, time);
        const b = s.burning(); most = Math.max(most, b.length);
        assert.equal(b.length, s.fx.active); assert.ok(b.length <= s.pool, `${b.length} burning`);
        assert.equal(s.fx.heads.visible, b.length > 0);
        for (const f of b) {
          assert.ok(Number.isFinite(f.x + f.y + f.z) && f.w <= 1.35, JSON.stringify(f));
          assert.ok(Math.hypot(f.x - o.position.x, f.y - o.position.y, f.z - o.position.z) < speed * 5.2 + 60, 'left behind, not lost');
        }
        if (s.light?.intensity) for (const k of ['x', 'y', 'z']) assert.ok(s.light.position[k] >= Math.min(...b.map((f) => f[k])) - 0.02 && s.light.position[k] <= Math.max(...b.map((f) => f[k])) + 0.02, 'the light is among them');
        if (s.light) { assert.ok(s.light.intensity >= 0 && s.light.intensity <= 54000); if (!b.length) assert.equal(s.light.intensity, 0); }
      }
      assert.ok(shot > 5 && most > 4, `${shot} salvos, ${most} burning`);
      assert.equal(s.fx.active, 0, 'eight seconds after the last one'); assert.equal(s.fx.pending, 0);
      const t = s.trails();
      assert.ok(t.length > 20);
      for (const x of t) { assert.ok(Number.isFinite(x.long) && x.long < 200 && x.to >= x.from && x.to - x.from < 1.6, `a trail of ${x.long} m, ${x.to - x.from} s`); }
      s.fx.clear(); assert.equal(s.trails().length, 0); assert.ok(!s.fx.smoke.mesh.visible);
      s.fx.dispose(); assert.equal(s.scene.children.length, 0);
    }
  },
  'a salvo leaves down and to both sides, falls behind, and is the same at every frame rate'() {
    const end = {};
    for (const hz of [30, 60, 144]) {
      const s = show(), o = jet(), v = new THREE.Vector3(0, 0, -200); o.position.set(0, 1000, 0);
      let time = 0; s.fx.update(0, 0); s.fx.salvo(o, v, points);
      const step = () => { const dt = 1 / hz; o.position.z -= 200 * dt; time += dt; s.fx.update(dt, time); };
      step();
      let b = s.burning(); assert.equal(b.length, 2, 'the first pair'); assert.ok(b[0].x < 0 && b[1].x > 0 && b.every((f) => f.y < 1000));
      while (time < 0.2) step();
      assert.equal(s.burning().length, 4, 'and the second');
      while (time < 3) step();
      b = s.burning();
      assert.ok(b.every((f) => f.y < 960 && f.z > o.position.z + 200), 'below and behind');
      assert.ok(b.filter((f) => f.x < -3).length === 2 && b.filter((f) => f.x > 3).length === 2, 'apart');
      end[hz] = { y: b.reduce((n, f) => n + f.y, 0) / 4, z: b.reduce((n, f) => n + f.z, 0) / 4 };
      while (time < FLARE.burn + 0.25) step();
      assert.equal(s.fx.active, 0, 'burnt out'); assert.equal(s.light.intensity, 0);
    }
    for (const hz of [30, 144]) assert.ok(Math.abs(end[hz].y - end[60].y) < 5 && Math.abs(end[hz].z - end[60].z) < 14, `${hz} Hz: ${JSON.stringify(end)}`);
  },
  'paused: nothing moves, dims or fires; a reset in the middle of a salvo leaves nothing behind'() {
    const s = show(), o = jet(), v = new THREE.Vector3(0, 0, -250); o.position.set(0, 3000, 0);
    s.fx.update(0, 5); s.fx.salvo(o, v, points); s.fx.update(1 / 60, 5 + 1 / 60);
    const now = () => JSON.stringify(s.burning().map((f) => [f.slot, ...[f.x, f.y, f.z, f.w].map((n) => n.toFixed(4))])), was = now();
    for (let i = 0; i < 600; i++) s.fx.update(0, 5 + 1 / 60);
    assert.equal(now(), was); assert.equal(s.fx.pending, 1);
    s.fx.clear(); assert.equal(s.fx.pending, 0);
    for (let i = 2; i < 60; i++) s.fx.update(1 / 60, 5 + i / 60);
    assert.equal(s.fx.active, 0); assert.ok(!s.fx.heads.visible); assert.equal(s.light.intensity, 0); assert.equal(s.trails().length, 0);
  },
  async 'the receptacle: nothing before it opens, shown when its program is ready, open doors stand up, shut again it is gone'() {
    assert.ok(['nf5', 'a320neo', 'uh60', undefined, ''].every((id) => receiverFor(id) === null));
    for (const id of ['f16', 'f22', 'f35', 'kaan']) for (const works of [true, false]) {
      const r = receiverFor(id), rig = new THREE.Group(), sheets = [];
      for (const k of [0, -1, NaN, undefined]) r.openDoor(rig, k);
      assert.equal(rig.children.length, 0, `${id}: shut`);
      for (const nobody of [null, undefined, {}]) r.openDoor(nobody, 1);
      r.openDoor(rig, 0.5);
      const g = rig.getObjectByName('receptacle'), dot = rig.children.find((c) => c.isSprite);
      assert.ok(g && dot && !g.visible, `${id}: not before its program is ready`);
      const renderer = { initTexture: (t) => sheets.push(t), compileAsync: () => (works ? Promise.resolve() : Promise.reject(new Error('no'))) };
      for (let i = 0; i < 12 && dot.parent; i++) { dot.onBeforeRender(renderer, rig, null); await new Promise((done) => setTimeout(done)); }
      assert.ok(!dot.parent && g.visible && sheets.length === 2, `${id}: ready`);
      assert.deepEqual(g.position.toArray(), r.port);
      const [bed, ...doors] = g.children; assert.equal(doors.length, id === 'f16' ? 0 : 2);
      const at = bed.geometry.getAttribute('position'), n = new THREE.Vector3(...r.normal);
      let near = 9;
      for (let i = 0; i < at.count; i++) { const p = new THREE.Vector3().fromBufferAttribute(at, i); assert.ok(Number.isFinite(p.length())); if (Math.abs(p.x) < 1e-6) { near = Math.min(near, p.length()); assert.ok(Math.abs(p.dot(n)) < 0.02, `${id}: the plate lies on the skin`); } }
      assert.ok(near < 0.06, `${id}: the port is on the plate`);
      const tip = (d) => { d.updateMatrix(); const q = d.geometry.getAttribute('position'), p = new THREE.Vector3(); let best = null; for (let i = 0; i < q.count; i++) { p.fromBufferAttribute(q, i); if (!best || Math.abs(p.x) > Math.abs(best.x)) best = p.clone(); } return best.applyMatrix4(d.matrix); };
      for (const d of doors) {                                                                                // shut they meet over the middle, open they stand outside
        const face = d.geometry.getAttribute('normal'); assert.ok(face.getY(0) > 0.99 && face.getY(4) < -0.99, `${id}: each side of a door faces out`);
        const side = Math.sign(d.position.x);
        r.openDoor(rig, 0.021); assert.ok(Math.abs(tip(d).x) < 0.01, `${id}: shut`);
        r.openDoor(rig, 1); assert.ok(tip(d).y - d.position.y > 0.06 && tip(d).x * side > d.position.x * side, `${id}: open`);
        r.openDoor(rig, 9); assert.ok(Math.abs(d.rotation.z) <= 1.92 + 1e-9);
      }
      r.openDoor(rig, 0); assert.ok(!g.visible); r.openDoor(rig, 1); assert.ok(g.visible); assert.equal(rig.children.length, 1, `${id}: one, however often it opens`);
      const other = new THREE.Group(); r.openDoor(other, 1); r.openDoor(other, 0);                            // the next aircraft; shut before it was ready
      const later = other.children.find((c) => c.isSprite);
      for (let i = 0; i < 12 && later.parent; i++) { later.onBeforeRender(renderer, other, null); await new Promise((done) => setTimeout(done)); }
      assert.equal(other.getObjectByName('receptacle').visible, false, `${id}: ready after it shut: stays hidden`);
      assert.equal(other.getObjectByName('receptacle').children[0].material, bed.material, 'one paint for all');
    }
    const f4 = receiverFor('f4'), rig = new THREE.Group(), box = new THREE.Object3D(); box.name = 'ctl_refuel_port'; box.userData.open_angle = 0.3; rig.add(box);
    f4.openDoor(rig, 0.5); assert.equal(box.rotation.x, 0.15); f4.openDoor(rig, NaN); assert.equal(box.rotation.x, 0); f4.openDoor(new THREE.Group(), 1);
    assert.ok(seen.calls > 500 && !seen.bad);
  },
};
for (const [name, f] of Object.entries(tests)) { await f(); console.log('ok  ' + name); }
