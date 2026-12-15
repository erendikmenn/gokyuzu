#!/usr/bin/env node
// Source server on PERF_BASE. Compare loaded meshes to a complete recomposition
// at every pose, including the separately attached cockpit and hidden parts.
import { strict as assert } from 'node:assert';
import { launch, openGame } from './lib.mjs';

const { browser, page, log } = await launch({ gl: 'off', width: 1280, height: 760 });
try {
  for (const aircraft of ['a320neo', 'b737']) {
    await openGame(page, { aircraft, spawn: 'IST-AIR-LTFJ-FINAL', extra: '&map=ist&view=cockpit&telemetry=0' });
    await page.waitForFunction(() => window.__game.rig.cockpitReady && !window.__game.standIn);
    const result = await page.evaluate(() => {
      const rig = window.__game.rig;
      const root = rig.object;
      const nodes = [], rigid = [];
      root.traverse(o => {
        nodes.push({ o, matrix: o.matrixWorld.clone() });
        if (!o.matrixAutoUpdate && o.isMesh) rigid.push(o);
      });
      for (let i = 0; i <= 96; i++) {
        const t = i / 96, k = Math.sin(2 * Math.PI * t);
        const gear = Math.min(1, Math.max(0, 1.5 - 5 * Math.min(t, 1-t)));
        const engine = { n1: .71 + k * .27, throttle: .65, reverser: Math.max(0,-k) };
        rig.setView(i % 37 < 15 ? 'exterior' : 'cockpit');
        rig.update(1/30, { gear, pitch: k, aileron: -k, rudder: k, elevator: k, steer: k,
          speedbrake: .5 + k/2, flaps: t, slats: t, spoilers: 1-t,
          wheelSpeed: gear * 50, onGround: gear === 1, gearCompression: [t, t/2, 1-t],
          engines: [engine, engine], lights: { nav: true, strobe: true, landing: true } });
        root.position.x += t;
        root.rotation.y = k;
        root.updateMatrixWorld(true);
        for (const { o, matrix } of nodes) matrix.copy(o.matrixWorld);
        for (const part of rigid) part.matrixAutoUpdate = true;
        root.updateMatrixWorld(true);
        for (const { o, matrix } of nodes) if (!matrix.equals(o.matrixWorld)) {
          throw Error('Unexpected transform change on ' + o.name + ' at frame ' + i);
        }
        for (const part of rigid) part.matrixAutoUpdate = false;
      }
      return { nodes: nodes.length, cached: rigid.length };
    });
    assert.ok(result.cached > 30, JSON.stringify(result));
    console.log(aircraft, result, '97 matching poses');
  }
  assert.deepEqual(log.errors, []);
} finally {
  await browser.close();
}
