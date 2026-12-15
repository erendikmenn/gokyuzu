#!/usr/bin/env node
// Run node tools/serve.mjs and pass the aircraft ID and local server port.
// These are real game views with only the surrounding DOM controls hidden.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../qa/lib.mjs';

const id = process.argv[2] ?? 'kaan';
if (!['kaan','f35'].includes(id)) throw new Error('Expected kaan or f35');
const port = Number(process.argv[3] ?? 5173);
if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('Expected a local port number');
const out = fileURLToPath(new URL('../../../renders/aircraft/'+id+'/', import.meta.url));
fs.mkdirSync(out, { recursive: true });

const { browser, page, log } = await launch({ width: 1920, height: 1080 });
try {
  for (const [night, shots] of [
    [false, [['cockpit', 0, 0], ['ck_front', 0, 16], ['ck_controls', 0, 39],
      ['ck_left', -41, 36], ['ck_right', 41, 36], ['ck_up', 0, -32]]],
    [true, [['ck_night', 0, 0], ['ck_lamps', -16, 27]]],
  ]) {
    const url = new URL('http://127.0.0.1:' + port + '/index.html');
    url.search = new URLSearchParams({
      aircraft: id, view: 'cockpit', map: 'ist', spawn: 'IST-AIR-BOGAZ',
      quality: 'ultra', night: night ? '1' : '0', telemetry: '0',
    });
    await page.goto(url.href);
    await page.waitForFunction(({ id, night }) => {
      const g = window.__game;
      return g?.readyAt && g.aircraftId === id && !!g.night === night &&
        g.rig?.cockpitReady && g.displays?.length === (id==='kaan'?2:1) && g.displays.every(d=>d.display.draws>0);
    }, {id, night}, { timeout: 60000 });
    // Give the terrain streamer a chance to paint the scene outside the glass.
    await page.waitForTimeout(2200);
    await page.evaluate(() => {
      let n = window.__game.renderer.domElement;
      while (n !== document.body) {
        for (const sibling of n.parentElement.children) {
          if (sibling !== n) sibling.style.setProperty('visibility', 'hidden', 'important');
        }
        n = n.parentElement;
      }
    });
    for (const [name, dx, dy] of shots) {
      await page.evaluate(([dx, dy]) => {
        const { renderer, cameraRig, camera } = window.__game;
        const el = renderer.domElement;
        // Each view begins from the in-game head rest angle. Look around
        // through the normal mouse handler, respecting head motion limits.
        cameraRig.select('chase');
        cameraRig.select('cockpit');
        const scale = el.clientHeight * Math.PI / 180 / (1.9 * camera.fov / 70);
        function send(type, x = 0, y = 0) {
          el.dispatchEvent(new PointerEvent(type, { button: 0, pointerId: 722, clientX: x, clientY: y }));
        }
        send('pointerdown');
        send('pointermove', dx * scale, dy * scale);
        send('pointerup');
        cameraRig.reset();
      }, [dx, dy]);
      await page.waitForTimeout(420);
      await page.screenshot({ path: path.join(out, name + '.jpg'), quality: 94, type:'jpeg' });
      console.log('Captured', name);
    }
  }
  if (log.errors.length) throw new Error(log.errors.join('\n'));
} finally {
  await browser.close();
}
