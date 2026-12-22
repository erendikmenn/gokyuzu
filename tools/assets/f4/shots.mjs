// Pictures of the F-4 (or, for comparison, another aircraft) in the running game, camera placed in metres in the aircraft's
// frame, moving parts set by hand. One page load for all views.
//   node tools/assets/f4/shots.mjs --out <dir> [--views front34,rear34 | all] [--aircraft f4] [--livery id] [--night] [--turn degrees] [--extra '&k=v'] [--w 1600 --h 900]
import path from 'node:path';
import fs from 'node:fs';
import { launch, openGame, sleep, arg, flag } from '../../perf/lib.mjs';

const up = { gear: 0, onGround: false, gearCompression: [0, 0, 0] }, dirty = { flaps: 1, speedbrake: 1, canopy: 1, aileron: -.8, elevator: .6, rudder: .6 };
export const VIEWS = {
  front34: { at: [-8, 2.2, -12], look: [0, .2, -1], fov: 42 },
  rear34: { at: [8.5, 2.6, 15], look: [0, .3, 2], fov: 42 },
  side: { at: [-24, 1, 0], look: [0, .4, 0], fov: 40 },
  chase: { at: [0, 4.2, 24], look: [0, .8, -6], fov: 55, v: up },
  tail: { at: [2.6, .9, 14.5], look: [0, .4, 7], fov: 42, v: up },
  tail_ab: { at: [3.6, 1.6, 16], look: [0, .2, 6], fov: 42, v: { ...up, engines: [{ n1: 1, throttle: 1, afterburner: 1 }, { n1: 1, throttle: 1, afterburner: 1 }] } },
  top: { at: [-3, 17, 6], look: [0, 0, .5], fov: 58, v: up },
  below: { at: [5, -12, -7], look: [0, 0, 0], fov: 60, v: up },
  belly: { lift: 120, at: [-6.5, -7.5, -3], look: [-.9, -.6, -.6], fov: 50, v: up },
  nose: { at: [-4.6, .9, -10.2], look: [0, .4, -6], fov: 46 },
  nose_r: { at: [4.6, .9, -10.2], look: [0, .4, -6], fov: 46 },
  cockpits: { at: [-3.6, 2.6, -6.6], look: [0, 1.0, -4.2], fov: 42 },
  crew: { at: [-2.4, 2.5, -2.6], look: [0, 1.0, -4.4], fov: 46, v: { canopy: 1 } },
  gear: { at: [-5.5, -1.2, -4.5], look: [0, -1, -1.5], fov: 50 },
  nose_gear: { at: [-5, -1.0, -6.1], look: [0, -1.0, -6.0], fov: 26 },
  dirty: { at: [-9, 5, 11], look: [0, .2, 1], fov: 48, v: dirty },
  skin10: { at: [-9.5, 1.6, -1.5], look: [0, .4, -1.2], fov: 38 },
  wing: { at: [-5.5, 3.2, 5.5], look: [-2.6, -.3, 1.2], fov: 46, v: up },
  kc_skin10: { kc: 1, at: [-11.5, 1.2, -6], look: [0, .6, -5.5], fov: 38 },
  kc_chase: { kc: 1, at: [-22, 6, 22], look: [0, 1, 0], fov: 50 },
  f4_chase: { at: [-13, 4.5, 16], look: [0, .6, 0], fov: 50, v: up },
  fin: { at: [-6.5, 2.2, 8.5], look: [0, 1.7, 7], fov: 46 },
  // as the reference photographs of the paints were taken (lift: metres above the runway)
  tank_l: { at: [-14, -1.5, -1.2], look: [-3.35, -.8, -1.2], fov: 26 },
  ph_left: { at: [-21, .5, -1.5], look: [0, .35, 0], fov: 42 },
  ph_left_open: { at: [-21, .5, -1.5], look: [0, .35, 0], fov: 42, v: { canopy: 1 } },
  ph_right_open: { at: [20, .5, -4.5], look: [0, .35, -.3], fov: 42, v: { canopy: 1 } },
  ph_front_r: { at: [10, -.1, -15], look: [0, .4, -1.2], fov: 40, v: { canopy: 1 } },
  ph_under: { lift: 120, at: [-8.5, -4.6, -20], look: [0, -.1, 0], fov: 36, v: { onGround: false, gearCompression: [0, 0, 0], flaps: 1 } },
  ph_climb: { lift: 120, at: [-21, -1.4, -1.5], look: [0, .2, 0], fov: 42, v: { onGround: false, gearCompression: [0, 0, 0], gear: .55, flaps: 1 } },
  chute: { at: [-26, 2.5, 6], look: [0, .6, 9], fov: 50, before: [{ ...up, airspeed: 80 }, 6], v: { airspeed: 75, wheelSpeed: 75, engines: [{ throttle: 0 }, { throttle: 0 }] } },
  // from the pilot's eye: yaw and pitch in degrees, + = right, up
  eye: { eye: [0, 0], fov: 100, v: { ...up, aileron: .3, elevator: .2, engines: [{ n1: .9, throttle: .8, afterburner: 0 }, { n1: .9, throttle: .8, afterburner: 0 }] } },
  eye_down: { eye: [0, -38], fov: 90 },
  eye_left: { eye: [-55, -42], fov: 80 },
  eye_right: { eye: [55, -42], fov: 80 },
  eye_panel: { eye: [0, -34], fov: 52 },
  eye_back: { eye: [155, -8], fov: 90 },
};

async function main() {
  const out = path.resolve(arg('--out', 'renders/aircraft/f4/game')), id = arg('--aircraft', 'f4'), want = arg('--views', 'all');
  const names = want === 'all' ? Object.keys(VIEWS) : want.split(',');
  fs.mkdirSync(out, { recursive: true });
  const { browser, page, log } = await launch({ width: +arg('--w', 1600), height: +arg('--h', 900), gl: 'off' });
  const livery = arg('--livery', ''), tag = arg('--tag', livery || id);
  try {
    const map = flag('--night') ? '&map=ist&night=1' : '';
    await openGame(page, { aircraft: id, spawn: map ? 'LTFM-35L' : 'KSFO-28R', base: arg('--base', 'http://localhost:5182/'), quality: arg('--quality', 'high'), pr: 1,
      extra: `${map}${livery ? `&livery=${livery}` : ''}&telemetry=0${arg('--extra', '')}` });
    await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
    await page.waitForFunction(() => !window.__game.rig.object.userData.lod && !document.querySelector('.loading'), null, { timeout: 60000 });
    const inside = names.some((n) => VIEWS[n].eye);
    if (inside) await page.evaluate(() => { const g = window.__game, l = g.loadCockpit; if (l) { g.loadCockpit = null; l(); } });      // (phones load it on entry)
    if (inside && id === 'f4') await page.waitForFunction(() => window.__game.rig.cockpitReady, null, { timeout: 60000 });
    await sleep(+arg('--wait', 4000));
    if (flag('--kc135')) await page.evaluate(async () => {     // the tanker's skin is the bar: same place, same light, 60 m to the right
      const g = window.__game, { loadTanker } = await import('/src/refuel/kc135-rig.js'), { createAssetLoader } = await import('/src/core/assets.js');
      const t = await loadTanker(createAssetLoader(g.renderer)), o = t.object ?? t.root ?? t;
      g.scene.add(o);
      o.position.copy(g.rig.object.localToWorld(new g.camera.position.constructor(60, 4, 0)));
      o.quaternion.copy(g.rig.object.quaternion);
      g.__tanker = o;
    });
    for (const n of names) {
      const view = VIEWS[n];
      await page.evaluate(([view, turn]) => {
        const g = window.__game, c = g.camera, cr = g.cameraRig;
        let o = g.rig.object;
        g.paused = true;
        if (turn && !g.__turned) { g.__turned = true; o.rotateY(turn * Math.PI / 180); g.flight.quaternion.copy(o.quaternion); }     // the sun on the side one wants
        cr.update = () => {};
        g.flight.position.y += (view.lift ?? 0) - (g.__lift ?? 0); g.__lift = view.lift ?? 0;
        o.position.copy(g.flight.position);
        if (view.kc) { o = g.__tanker; o.children[0].visible = true; o.children[1].visible = false; }
        const V = c.position.constructor, base = g.flight.getVisualState ? structuredClone(g.flight.getVisualState()) : {};
        const own = Object.getPrototypeOf(g.rig).update ?? (g.rig.__own ??= g.rig.update);
        const v = { ...base, onGround: true, gear: 1, ...view.v };
        g.rig.update = () => own.call(g.rig, .016, v);
        if (view.before) for (let t = 0; t < view.before[1]; t += .05) own.call(g.rig, .05, { ...v, ...view.before[0] });
        for (let i = 0; i < 90; i++) g.rig.update();
        o.updateMatrixWorld(true);
        c.up.set(0, 1, 0);
        const setView = (g.rig.__setView ??= g.rig.setView);
        g.rig.setView = () => {};                                // (the game would turn it back to the view of its own camera)
        setView.call(g.rig, view.eye ? 'cockpit' : 'exterior');
        const at = view.eye ? g.rig.eye.pilot.clone() : new V(...view.at);
        const look = view.eye ? at.clone().add(new V(0, 0, -1).applyAxisAngle(new V(1, 0, 0), view.eye[1] * Math.PI / 180).applyAxisAngle(new V(0, 1, 0), -view.eye[0] * Math.PI / 180)) : new V(...view.look);
        g.rig.update();
        o.updateMatrixWorld(true);
        c.position.copy(o.localToWorld(at));
        c.fov = view.fov;
        c.near = view.eye ? .04 : .5;
        c.lookAt(o.localToWorld(look));
        c.updateProjectionMatrix();
        c.updateMatrixWorld();
      }, [view, +arg('--turn', 0)]);
      await sleep(+arg('--settle', 500));
      await page.screenshot({ path: path.join(out, `${tag}_${n}.jpg`), quality: 92, type: 'jpeg' });
    }
    const info = await page.evaluate(() => { const g = window.__game; return { calls: g.renderer?.info?.render?.calls, tris: g.renderer?.info?.render?.triangles, mats: [...new Set((() => { const s = []; g.rig.object.traverse((o) => o.isMesh && s.push([].concat(o.material).map((m) => m.name).join())); return s; })())] }; });
    console.log(JSON.stringify(info), log.errors.slice(0, 6).join('\n'));
  } finally { await browser.close(); }
}
if (process.argv[1] === new URL(import.meta.url).pathname) await main();
