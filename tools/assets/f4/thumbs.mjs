// Menu pictures of the F-4, one per paint, photographed in the running game:
//   node tools/assets/f4/thumbs.mjs [--only panterler,nato70] [--base http://localhost:5182/]
// → renders/aircraft/f4/thumb.jpg (the default paint) and thumb_<id>.jpg, 800 × 450
import fs from 'node:fs';
import path from 'node:path';
import { launch, openGame, sleep, arg } from '../../perf/lib.mjs';

const OUT = 'renders/aircraft/f4', index = JSON.parse(fs.readFileSync('assets/aircraft/f4/liveries.json', 'utf8'));
const only = arg('--only', '').split(',').filter(Boolean), ids = Object.keys(index).filter((id) => !only.length || only.includes(id));
// camera and what it looks at, in metres in the aircraft's frame; the paints with their art on the right side are seen from there
const RIGHT = new Set(['50yil', 'ataturk']);
const AT = [-14.5, 1.5, -15.5], LOOK = [0, .15, -1.1], FOV = 27.5, SUN = 62, HEADING = 297.9;       // SUN: degrees the sun stands off the nose, on the camera's side

fs.mkdirSync(OUT, { recursive: true });
for (const id of ids) {
  const { browser, page, log } = await launch({ width: 1600, height: 900, gl: 'off' });
  try {
    await openGame(page, { aircraft: 'f4', spawn: 'KSFO-28R', base: arg('--base', 'http://localhost:5182/'), quality: 'high', pr: 1, extra: `&livery=${id}&telemetry=0&sunEl=32&sunAz=${(HEADING + (RIGHT.has(id) ? SUN : -SUN)) % 360}` });
    await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
    await page.waitForFunction(() => !window.__game.rig.object.userData.lod && !document.querySelector('.loading'), null, { timeout: 60000 });
    await sleep(3000);
    await page.evaluate(([at, look, fov, side]) => {
      const g = window.__game, c = g.camera, o = g.rig.object, V = c.position.constructor;
      g.paused = true;
      g.cameraRig.update = () => {};
      o.updateMatrixWorld(true);
      c.up.set(0, 1, 0);
      c.position.copy(o.localToWorld(new V(side * at[0], at[1], at[2])));
      c.fov = fov;
      c.lookAt(o.localToWorld(new V(side * look[0], look[1], look[2])));
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
    }, [AT, LOOK, FOV, RIGHT.has(id) ? -1 : 1]);
    await sleep(1500);
    const png = (await page.screenshot({ type: 'png' })).toString('base64');
    const jpg = await page.evaluate(async (b64) => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + b64;
      await im.decode();
      const cv = Object.assign(document.createElement('canvas'), { width: 800, height: 450 }), g = cv.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, 0, 0, 800, 450);
      return cv.toDataURL('image/jpeg', .88).split(',')[1];
    }, png);
    for (const name of [`thumb_${id}.jpg`, ...(index[id].default ? ['thumb.jpg'] : [])]) {
      const file = path.join(OUT, name);
      fs.writeFileSync(file + '.new', Buffer.from(jpg, 'base64'));
      fs.renameSync(file + '.new', file);
      console.log(name, fs.statSync(file).size, log.errors.slice(0, 3).join(' '));
    }
  } finally { await browser.close(); }
}
