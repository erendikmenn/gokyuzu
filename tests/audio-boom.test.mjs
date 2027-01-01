// The sonic boom (src/audio/index.js) with the game's own cameras (src/ui/camera.js): once for a jet that passes a camera that stands, once for one that
// breaks Mach 1 in a view that rides along, and never because the camera was changed, turned or came out of the cockpit.
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { ctx, flight, listen, sources, wait } from './small-audio.mjs';
const { createCameraRig } = await import('../src/ui/camera.js');

const spec = (await import('../src/aircraft/f16/spec.js')).default, SOUND = 340;
const world = { getGroundHeight: () => 0, getObstacleHeight: () => -Infinity, isWater: () => false, isOnRunway: () => false, runways: { airports: [] } };
const dom = { clientWidth: 1600, clientHeight: 900, parentElement: { appendChild() {}, addEventListener() {} }, addEventListener() {}, setPointerCapture() {}, releasePointerCapture() {} };

/** A flight at 1500 m, `hz` pictures a second. fly(s, mach or (t) => mach, eye): eye(position) places the camera by hand, otherwise the view does. */
async function scene(hz, z = 0) {
  const a = await listen('f16'), camera = new PerspectiveCamera(58, 16 / 9, 0.5, 2e5), cam = createCameraRig(camera, dom, world), from = sources.length, dt = 1 / hz;
  await wait(30);      // (the boom's file is there)
  const f = flight(spec, { engines: [{ n1: 1 }], agl: 1500, altitude: 1500, position: new Vector3(0, 1500, z), velocity: new Vector3() });
  cam.setAircraft({ object: null, bounds: { length: 15, span: 10, height: 4.9, radius: 7.5 }, eye: { pilot: new Vector3(0, 1, -5) } }, { id: 'f16', spec });
  const fly = async (s, mach, eye, see) => {
    for (let i = 0; i < s * hz; i++) {
      const m = typeof mach === 'function' ? mach(i * dt) : mach, v = m * SOUND;
      f.mach = m; f.airspeed = v; f.velocity.set(0, 0, -v); f.position.z -= v * dt;
      if (eye) camera.position.copy(eye(f.position)); else cam.update(dt, f);
      camera.updateMatrixWorld(); see?.(camera.position, f.position); ctx.currentTime += dt; a.update(dt, f, { view: cam.view, camera, world });
      if (i % 5 === 0) await new Promise(setImmediate);
    }
    await wait(2);
  };
  return { cam, fly, a,  booms: () => sources.slice(from).filter((x) => /sonic_boom/.test(x.buffer?.file || '')).length };
}
const none = async (what, hz, mach, run) => { const s = await scene(hz); await run(s, mach); assert.equal(s.booms(), 0, `${what}, Mach ${mach}, ${hz} pictures a second`); };

for (const hz of [20, 30, 60]) {
  const stands = () => new Vector3(300, 1400, 0);
  for (const mach of [1.05, 1.3, 2]) { const s = await scene(hz, 3000); s.cam.setMode('chase'); await s.fly(16, mach, stands); assert.equal(s.booms(), 1, `a jet passes at Mach ${mach}, ${hz} pictures a second`); }
  { const s = await scene(hz, 4000); s.cam.setMode('chase'); await s.fly(16, (t) => Math.min(1.3, 0.9 + t * 0.05), stands); assert.equal(s.booms(), 1, 'one that breaks Mach 1 on the way to the camera'); }
  { const s = await scene(hz, -500); s.cam.setMode('chase'); await s.fly(8, (t) => 0.9 + t * 0.05, stands); assert.equal(s.booms(), 0, 'one that breaks it going away'); }
  for (const mach of [1.02, 1.05, 1.12, 1.2, 1.3, 1.6, 2]) {
    for (const [from, to] of [['wing', 'orbit'], ['wing', 'chase'], ['cockpit', 'chase'], ['cockpit', 'wing'], ['birdseye', 'chase'], ['flyby', 'chase'], ['flyby', 'orbit']]) await none(`${from} to ${to}`, hz, mach, async (s) => { s.cam.setMode(from); await s.fly(from === 'flyby' ? 0.4 : 1.5, mach); s.cam.setMode(to); await s.fly(1.5, mach); });
    await none('a look back', hz, mach, async (s) => { s.cam.setMode('chase'); await s.fly(1, mach); s.cam.lookBack(true); await s.fly(2, mach); s.cam.lookBack(false); await s.fly(2, mach); });
  }
  await none('slower in the cockpit, then outside', hz, 1.3, async (s, m) => { s.cam.setMode('cockpit'); await s.fly(3, m); await s.fly(3, 0.9); s.cam.setMode('chase'); await s.fly(2, 0.9); });
  await none('slower beside the wing', hz, 1.3, async (s, m) => { s.cam.setMode('wing'); await s.fly(3, m); await s.fly(3, 0.9); });
}
for (const mach of [1.1, 1.5]) {      // ---- the game's fly-by view: one boom for each pass
  const s = await scene(30); s.cam.setMode('flyby'); let passes = 0, ahead = false;
  await s.fly(20, mach, null, (camera, jet) => { const now = camera.z < jet.z; if (ahead && !now) passes++; ahead = now; });
  assert.ok(passes >= 2 && Math.abs(s.booms() - passes) <= 1, `${s.booms()} booms in ${passes} passes at Mach ${mach}`);
}
{ // ---- near Mach 1 in rough air on the way to a camera that stands: only the pass is heard
  const s = await scene(30, 4500); s.cam.setMode('chase'); await s.fly(12, (t) => 1 + 0.02 * Math.sin(t * 1.3), () => new Vector3(300, 1400, 0)); assert.equal(s.booms(), 0, 'not there yet');
}
for (const [up, n] of [[2000, 1], [5000, 0]]) {      // ---- Mach 1 seen from above, by a camera that rides along: heard up to 3 km away
  const s = await scene(30); await s.fly(6, (t) => 0.9 + t * 0.04, (jet) => new Vector3(jet.x, jet.y + up, jet.z)); assert.equal(s.booms(), n, `${up} m above`);
}
{ // ---- the edge of the cone trembles over a camera far beside the track: one boom, not one for every gust
  const s = await scene(30, 1500); s.cam.setMode('chase'); await s.fly(20, (t) => 1.015 + 0.02 * Math.sin(t * 3), () => new Vector3(4000, 1400, 0)); assert.equal(s.booms(), 1, 'rough air, 4 km aside');
}
{ // ---- Mach 1 in a view that rides along: one boom, not one for every gust, and another after it was slower
  const s = await scene(30); s.cam.setMode('chase');
  await s.fly(60, (t) => Math.min(1, 0.93 + t * 0.02) + 0.02 * Math.sin(t)); assert.equal(s.booms(), 1);
  await s.fly(3, 0.9); await s.fly(3, 1.1); assert.equal(s.booms(), 2);
  s.cam.setMode('cockpit'); await s.fly(3, 0.9); await s.fly(3, 1.1); s.cam.setMode('chase'); await s.fly(3, 0.98); await s.fly(3, 1.1); assert.equal(s.booms(), 2, 'broken in the cockpit');
  await s.fly(3, 0.9); s.a.setVolumes({ master: 0 }); await s.fly(3, 1.3); s.a.setVolumes({ master: 1 }); await wait(5); await s.fly(3, 1.3); assert.equal(s.booms(), 2, 'broken with the sound off');
}
console.log('PASS sonic boom: a jet that passes and Mach 1 once, no camera');
process.exit();
