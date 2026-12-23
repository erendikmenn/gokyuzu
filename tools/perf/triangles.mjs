#!/usr/bin/env node
// Which parts of the scene do a frame's triangles go to? Every draw call of one frame is counted (triangles times instances), main pass and shadow
// pass apart, by layer and by mesh name. No timing: it may run on the processor alone (default: SwiftShader) while a card is measured elsewhere.
//   node tools/perf/triangles.mjs [--base http://localhost:5320/] [--places sf_merkez,ist_eminonu] [--cams chase] [--quality medium] [--aircraft f16] [--top 14] [--gpu] [--extra '&x=1'] [--json <file>]
import { launch, openGame, settle, holdAt, arg, flag, sleep } from './lib.mjs';
import fs from 'node:fs';
const PLACES = (0, eval)('(' + /export const PLACES = (\{[\s\S]*?\n\});/.exec(fs.readFileSync(new URL('./survey-plans.mjs', import.meta.url), 'utf8'))[1] + ')');
const { browser, page, log } = await launch({ width: 1920, height: 1080, gl: 'off', extraArgs: flag('--gpu') ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
page.setDefaultTimeout(240000); const rows = []; let map = null; const quality = arg('--quality', 'medium'), aircraft = arg('--aircraft', 'f16'), top = +arg('--top', 14);
try {
  for (const id of arg('--places', 'sf_merkez,ist_eminonu').split(',')) {
    const P = PLACES[id];
    if (P.map !== map) { map = P.map; await openGame(page, { aircraft, spawn: P.spawn, quality, base: arg('--base', 'http://localhost:5320/'), extra: `&map=${map}&telemetry=0&pr=0.1&look=cinema&device=integrated${arg('--extra', '')}`, timeout: 240000 }); }   // (a tenth of the resolution to be quick. device=integrated: the software renderer would get a lighter class of its own)
    for (const cam of arg('--cams', 'chase').split(',')) {
      await holdAt(page, P, cam);
      await settle(page, { minMs: 6000, maxMs: 90000, quietMs: 4000 }); await sleep(500);
      const r = await page.evaluate(() => {
        const g = window.__game, r = g.renderer, scene = g.scene, D = r.renderBufferDirect, sm = r.shadowMap, SR = sm.render, by = {}, sum = { main: [0, 0], shadow: [0, 0] }; let shadow = false;
        const group = (o) => { let t = o; while (t.parent && t.parent !== scene) t = t.parent; return t.name || t.type; };
        r.renderBufferDirect = function (cam, s, geo, m, o, gr) {
          const c = gr ? gr.count : geo.index ? Math.min(geo.index.count, geo.drawRange.count) : Math.min(geo.attributes.position?.count ?? 0, geo.drawRange.count); let n = o.isInstancedMesh ? o.count : geo.isInstancedBufferGeometry ? (Number.isFinite(geo.instanceCount) ? geo.instanceCount : 1) : 1, t = c / 3 * n;
          if (o.isBatchedMesh) { t = 0; for (let i = 0; i < o._multiDrawCount; i++) t += o._multiDrawCounts[i] / 3; n = o._multiDrawCount; }
          const w = shadow ? 'shadow' : 'main', k = [w, group(o), (o.name || o.parent?.name || o.type).replace(/[_-]?\d+/g, '#'), m.name || m.type].join('|'), e = (by[k] ||= [0, 0, 0]); e[0] += t; e[1]++; e[2] += n; sum[w][0] += t; sum[w][1]++;
          return D.apply(this, arguments);
        };
        sm.render = function () { shadow = true; try { return SR.apply(this, arguments); } finally { shadow = false; } };
        try { sm.needsUpdate = true; r.render(scene, g.camera); } finally { r.renderBufferDirect = D; sm.render = SR; }
        return { by, sum, info: r.info.render.triangles };
      });
      const L = Object.entries(r.by).map(([k, v]) => [...k.split('|'), ...v]), layers = {}; for (const [w, l, , , t, d] of L) { const e = (layers[`${w} ${l}`] ||= [0, 0]); e[0] += t; e[1] += d; }
      const k = (x) => (x / 1000).toFixed(0).padStart(5);
      console.log(`\n${id} ${cam} ${quality} ${aircraft}: main ${k(r.sum.main[0])} thousand triangles in ${r.sum.main[1]} draws, shadow ${k(r.sum.shadow[0])} in ${r.sum.shadow[1]}`);
      console.log('  ' + Object.entries(layers).sort((a, b) => b[1][0] - a[1][0]).slice(0, 9).map(([n, [t, d]]) => `${n} ${k(t).trim()} (${d})`).join('   '));
      for (const [w, l, n, m, t, d, i] of L.sort((a, b) => b[4] - a[4]).slice(0, top)) console.log(`  ${k(t)}  ${String(d).padStart(3)} draws ${String(i).padStart(6)} pieces  ${w} ${l} / ${n} / ${m}`);
      rows.push({ id, cam, quality, aircraft, sum: r.sum, by: r.by });
    }
  }
  if (log.errors.length) console.log('errors:', log.errors.slice(0, 5));
  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(rows));
} finally { await browser.close(); }
