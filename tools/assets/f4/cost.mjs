// Drawing time of the F-4 against another aircraft, on the graphics card. Both stand in one page at the same place, in the same
// light, and every round draws the frame five times in random order: neither aircraft, each of the two, and each once more (the
// same aircraft twice = the noise). The machine's other work, the order of the pages and the scene therefore hit both alike.
//   node tools/assets/f4/cost.mjs [--against f16] [--poses sfo-ground,bay-3000,cockpit] [--rounds 300] [--size 1920x1080] [--quality high]
import { launch, openGame, setPose, settle, arg } from '../../perf/lib.mjs';

const other = arg('--against', 'f16'), [width, height] = arg('--size', '1920x1080').split('x').map(Number);
const { browser, page, log } = await launch({ width, height, gl: 'off', uncapped: true });
try {
  await openGame(page, { aircraft: 'f4', quality: arg('--quality', 'high'), base: arg('--base', 'http://localhost:5182/'), extra: '&telemetry=0' });
  await page.waitForFunction(() => !window.__game.standIn && window.__game.rig.cockpitReady, null, { timeout: 90000 });
  await page.evaluate(async (other) => {
    const g = window.__game, { loadAircraftDefinition } = await import('/src/aircraft/registry.js'), { createAssetLoader } = await import('/src/core/assets.js');
    const def = await loadAircraftDefinition(other), loader = createAssetLoader(g.renderer), rig = def.createRig((await loader.loadGLTF(def.model.url)).scene);
    rig.attachCockpit((await loader.loadGLTF(def.model.cockpitUrl)).scene);
    rig.object.traverse((o) => { if (o.isMesh) { o.castShadow = !!o.customDepthMaterial || ![].concat(o.material).some((m) => m.transparent || m.transmission > 0 || m.blending === 2); o.receiveShadow = true; } });
    rig.shadowProxies?.(); rig.cockpitShadowProxies?.();
    g.scene.add(rig.object);
    g.__rigs = [g.rig, rig];
  }, other);
  for (const pose of arg('--poses', 'sfo-ground,bay-3000,cockpit').split(',')) {
    await setPose(page, pose); await settle(page, { minMs: 3000, maxMs: 20000 });
    const r = await page.evaluate(async ([rounds, inside]) => {
      const g = window.__game, R = g.renderer, gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), frame = () => new Promise((ok) => requestAnimationFrame(ok));
      const [mine, guest] = g.__rigs, camera = g.camera.clone(), state = structuredClone(g.flight.getVisualState());
      for (const rig of g.__rigs) {
        rig.object.position.copy(g.flight.position); rig.object.quaternion.copy(g.flight.quaternion);
        for (let i = 0; i < 90; i++) rig.update(.016, state);
        rig.setView(inside ? 'cockpit' : 'exterior');
        rig.object.updateMatrixWorld(true);
      }
      const parts = g.__rigs.map((rig) => { const l = []; rig.object.traverse((o) => { if (o.material) l.push([o, (o.__mask ??= o.layers.mask)]); }); return l; });
      const show = (k) => parts.forEach((l, i) => l.forEach(([o, m]) => { o.layers.mask = i === k ? m : 0; }));     // (layers, not `visible`: the number of lights stays)
      const ORDER = [-1, 0, 1, 0, 1], rows = [], open = [], info = {};
      const draw = (i, row) => {
        show(ORDER[i]);
        if (inside) { const rig = g.__rigs[Math.max(ORDER[i], 0)]; camera.position.copy(rig.object.localToWorld(rig.eye.pilot.clone())); camera.quaternion.copy(rig.object.quaternion); camera.updateMatrixWorld(); }
        R.shadowMap.needsUpdate = true;
        const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); R.render(g.scene, camera); gl.endQuery(ext.TIME_ELAPSED_EXT);
        info[i] = [R.info.render.calls, R.info.render.triangles];
        if (row) open.push([q, row, i]);
      };
      const poll = () => { const bad = gl.getParameter(ext.GPU_DISJOINT_EXT); while (open.length && gl.getQueryParameter(open[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [q, row, i] = open.shift(); row[i] = bad ? NaN : gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); } };
      for (let n = -20; n < rounds; n++) {
        const row = n < 0 ? null : []; if (row) rows.push(row);
        for (const i of [0, 1, 2, 3, 4].sort(() => Math.random() - .5)) draw(i, row);
        await frame(); poll();
        while (open.length > 40) { await frame(); poll(); }
      }
      for (let n = 0; open.length && n < 200; n++) { await frame(); poll(); }
      parts.flat().forEach(([o, m]) => { o.layers.mask = m; });
      guest.setView('exterior'); mine.setView(g.cameraRig.view === 'cockpit' ? 'cockpit' : 'exterior');
      return { rows: rows.filter((x) => x.length === 5 && x.every((v) => v > 0)), info };
    }, [+arg('--rounds', 300), pose.includes('cockpit')]);
    const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))], col = (f) => r.rows.map(f), half = r.rows.length / 2;
    const ratio = (f) => { const a = col(f), s = [...a].sort((x, y) => x - y), w = .98 * Math.sqrt(a.length); return `×${q(a, .5).toFixed(3)} (95 %: ${s[Math.max(0, Math.floor(half - w))].toFixed(3)} to ${s[Math.min(a.length - 1, Math.ceil(half + w))].toFixed(3)})`; };
    console.log(`${pose}: ${r.rows.length} rounds, whole frame without either ${q(col((x) => x[0]), .5).toFixed(2)} ms, f4 ${q(col((x) => (x[1] + x[3]) / 2), .5).toFixed(2)}, ${other} ${q(col((x) => (x[2] + x[4]) / 2), .5).toFixed(2)}; draws / triangles f4 ${r.info[1].join(' / ')}, ${other} ${r.info[2].join(' / ')}`);
    console.log(`  f4 / ${other} ${ratio((x) => (x[1] + x[3]) / (x[2] + x[4]))}   the same twice: f4 ${ratio((x) => x[3] / x[1])}, ${other} ${ratio((x) => x[4] / x[2])}`);
  }
  if (log.errors.length) console.log(log.errors.slice(0, 3).join('\n'));
} finally { await browser.close(); }
