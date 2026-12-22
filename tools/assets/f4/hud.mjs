// The head-up display against the world behind it, in the running game: a ray from the pilot's eye at each angle meets the glass
// where the symbols draw that angle (PASS within 0.2°), and a picture of the approach, zoomed in on the glass.
//   node tools/assets/f4/hud.mjs [--out dir] [--extra '&device=phone'] [--w 1600 --h 900]
import fs from 'node:fs';
import path from 'node:path';
import { launch, openGame, sleep, arg } from '../../perf/lib.mjs';
import { hudView } from '../../../src/aircraft/f4/instruments.js';

const out = path.resolve(arg('--out', 'renders/aircraft/f4/flight'));
fs.mkdirSync(out, { recursive: true });
const { browser, page } = await launch({ width: +arg('--w', 1600), height: +arg('--h', 900), gl: 'off' });
try {
  await openGame(page, { aircraft: 'f4', spawn: 'AIR-SFO-FINAL', base: arg('--base', 'http://localhost:5182/'), quality: 'high', pr: 1, extra: '&telemetry=0&sim=thread&lod=0' + arg('--extra', '') });
  await page.evaluate(() => { const g = window.__game, l = g.loadCockpit; if (l) { g.loadCockpit = null; l(); } });      // (phones load it on entry)
  await page.waitForFunction(() => window.__game.rig.cockpitReady, null, { timeout: 90000 });
  await page.evaluate(() => window.__game.cameraRig.setMode('cockpit'));
  await sleep(4000);
  const rows = await page.evaluate(async (view) => {
    const THREE = await import('three'), { rig } = window.__game, mesh = rig.screens.screen_hud, eye = rig.eye.pilot.clone(), q = new THREE.Quaternion(), ray = new THREE.Raycaster(), res = [];
    rig.object.updateWorldMatrix(true, true); rig.object.getWorldQuaternion(q); eye.applyMatrix4(rig.object.matrixWorld);
    mesh.geometry.computeBoundingSphere(); mesh.geometry.computeBoundingBox();
    for (const up of [1.5, 0, -3, -6, -9, -12, -13.5]) for (const side of [-6, 0, 6]) {
      const u = Math.tan(up * Math.PI / 180), s = Math.tan(side * Math.PI / 180);
      ray.set(eye, new THREE.Vector3(s, u, -1).normalize().applyQuaternion(q));
      const h = ray.intersectObject(mesh, false)[0];
      res.push([up, side, h ? view.top - (mesh.material.map.flipY ? 1 - h.uv.y : h.uv.y) * view.height : null, h ? (h.uv.x - .5) * view.width : null]);
    }
    // every screen the right way up: the top of its picture at the top of the glass
    for (const [name, m] of Object.entries(rig.screens)) {
      const { position: p, uv } = m.geometry.attributes, y = (i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).y;
      const t = m.geometry.index, all = [t.getX(0), t.getX(1), t.getX(2)].sort((i, j) => y(i) - y(j));
      const down = uv.getY(all[0]), up = uv.getY(all[2]);
      if ((up > down) !== m.material.map.flipY) res.push([name, 0, null, null]);
    }
    return res;
  }, hudView);
  const bad = rows.filter(([a, b, x, y]) => x == null || Math.abs(x - a) > .2 || Math.abs(y - b) > .2);
  for (const r of rows) if (typeof r[0] === 'string') console.log(`${r[0]} is upside down`);
    else if (r[1] === 0 || bad.includes(r)) console.log(`eye ${r[0]}° / ${r[1]}°  picture ${r[2]?.toFixed(2)}° / ${r[3]?.toFixed(2)}°`);
  const c = page.viewportSize();
  await page.screenshot({ path: path.join(out, 'hud.png'), clip: { x: c.width * .36, y: c.height * .36, width: c.width * .28, height: c.height * .28 } });
  await page.screenshot({ path: path.join(out, 'hud_full.jpg'), type: 'jpeg', quality: 92 });
  // the stick follows the pilot in flight
  const stick = () => page.evaluate(() => window.__game.rig.object.getObjectByName('cockpit_stick').quaternion.toArray());
  const rest = await stick();
  await page.keyboard.down('ArrowRight'); await sleep(700);        // (assisted flight holds the elevator back)
  const pull = await stick();
  await page.keyboard.up('ArrowRight');
  const moved = pull.some((x, i) => Math.abs(x - rest[i]) > .01);
  console.log(moved ? 'PASS stick' : 'FAIL stick does not move');
  console.log(await page.evaluate(() => { const f = window.__game.flight; return `pitch ${f.pitch.toFixed(1)} aoa ${f.aoa.toFixed(1)} fov ${window.__game.camera.fov.toFixed(1)}`; }));
  console.log(bad.length ? 'FAIL head-up display' : 'PASS head-up display: a degree is a degree');
  process.exitCode = bad.length || !moved ? 1 : 0;
} finally { await browser.close(); }
