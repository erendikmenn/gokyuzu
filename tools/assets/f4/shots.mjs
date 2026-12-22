// Pictures of the F-4 (or, for comparison, another aircraft) in the running game, camera placed in metres in the aircraft's
// frame, moving parts set by hand. One page load for all views.
//   node tools/assets/f4/shots.mjs --out <dir> [--views front34,rear34 | all] [--aircraft f4] [--livery id] [--night] [--extra '&k=v'] [--w 1600 --h 900]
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
  nose: { at: [-4.6, .9, -10.2], look: [0, .4, -6], fov: 46 },
  nose_r: { at: [4.6, .9, -10.2], look: [0, .4, -6], fov: 46 },
  cockpits: { at: [-3.6, 2.6, -6.6], look: [0, 1.0, -4.2], fov: 42 },
  crew: { at: [-2.4, 2.5, -2.6], look: [0, 1.0, -4.4], fov: 46, v: { canopy: 1 } },
  gear: { at: [-5.5, -1.2, -4.5], look: [0, -1, -1.5], fov: 50 },
  dirty: { at: [-9, 5, 11], look: [0, .2, 1], fov: 48, v: dirty },
  skin10: { at: [-9.5, 1.6, -1.5], look: [0, .4, -1.2], fov: 38 },
  wing: { at: [-5.5, 3.2, 5.5], look: [-2.6, -.3, 1.2], fov: 46, v: up },
  fin: { at: [-6.5, 2.2, 8.5], look: [0, 1.7, 7], fov: 46 },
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
    await sleep(+arg('--wait', 4000));
    for (const n of names) {
      const view = VIEWS[n];
      await page.evaluate((view) => {
        const g = window.__game, c = g.camera, o = g.rig.object, cr = g.cameraRig;
        g.paused = true;
        cr.update = () => {};
        const V = c.position.constructor, base = g.flight.getVisualState ? structuredClone(g.flight.getVisualState()) : {};
        const own = Object.getPrototypeOf(g.rig).update ?? (g.rig.__own ??= g.rig.update);
        const v = { ...base, onGround: true, gear: 1, ...view.v };
        g.rig.update = () => own.call(g.rig, .016, v);
        for (let i = 0; i < 90; i++) g.rig.update();
        o.updateMatrixWorld(true);
        c.up.set(0, 1, 0);
        c.position.copy(o.localToWorld(new V(...view.at)));
        c.fov = view.fov;
        c.lookAt(o.localToWorld(new V(...view.look)));
        c.updateProjectionMatrix();
        c.updateMatrixWorld();
      }, view);
      await sleep(+arg('--settle', 500));
      await page.screenshot({ path: path.join(out, `${tag}_${n}.jpg`), quality: 92, type: 'jpeg' });
    }
    const info = await page.evaluate(() => { const g = window.__game; return { calls: g.renderer?.info?.render?.calls, tris: g.renderer?.info?.render?.triangles, mats: [...new Set((() => { const s = []; g.rig.object.traverse((o) => o.isMesh && s.push([].concat(o.material).map((m) => m.name).join())); return s; })())] }; });
    console.log(JSON.stringify(info), log.errors.slice(0, 6).join('\n'));
  } finally { await browser.close(); }
}
if (process.argv[1] === new URL(import.meta.url).pathname) await main();
