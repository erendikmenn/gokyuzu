// Frame time of the F-4 against another aircraft: the pages open in one browser, all but one held still, short windows in random
// order; a page opened later measures slower, so each aircraft is open twice, in the order
// A B B A: the drift cancels in the ratio of the pairs, and A / A* shows how large it is (as tools/perf/ab-parked.mjs, which opens one aircraft in all its pages).
//   node tools/assets/f4/cost.mjs [--against f16] [--poses sfo-ground,bay-3000,cockpit] [--rounds 21] [--ms 700] [--size 1920x1080] [--quality high]
import fs from 'node:fs';
import { newSilentPage } from '../../qa/silent-page.mjs';
import { launch, openGame, attach, setPose, settle, measure, arg, sleep } from '../../perf/lib.mjs';
import { median } from '../../perf/ab-stats.mjs';

const other = arg('--against', 'f16'), ids = [other, 'f4', 'f4*', other + '*'], poses = arg('--poses', 'sfo-ground,bay-3000,cockpit').split(','), rounds = +arg('--rounds', 21), ms = +arg('--ms', 700);
const [width, height] = arg('--size', '1920x1080').split('x').map(Number), base = arg('--base', 'http://localhost:5182/');
const { browser } = await launch({ width, height, gl: 'off' });
const probe = fs.readFileSync(new URL('../../perf/probe.js', import.meta.url), 'utf8'), pages = [];
const only = async (page) => { for (const p of pages) await p.page.evaluate((on) => window.__perf.hold(on), p.page !== page); };
try {
  for (const id of ids) {
    const page = await newSilentPage(await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 }));
    await page.addInitScript((code) => { window.__PERF_CFG = { gl: 'off', clock: 'real' }; try { localStorage.setItem('gokyuzu.settings', JSON.stringify({ tutorial: false, muted: true, radio: 'off' })); } catch { /* private */ } (0, eval)(code); }, probe);
    await only(null);
    await openGame(page, { aircraft: id.replace('*', ''), quality: arg('--quality', 'high'), base, extra: '&telemetry=0' });
    await page.waitForFunction(() => !window.__game.rig.object.userData.lod && window.__game.rig.cockpitReady, null, { timeout: 90000 });
    await attach(page, { gpu: true, subs: true });
    pages.push({ id, page });
  }
  for (const pose of poses) {
    for (const { page } of pages) { await only(page); await setPose(page, pose); await settle(page, { minMs: 2000, maxMs: 20000 }); }
    const rows = Object.fromEntries(ids.map((id) => [id, []]));
    for (let r = 0; r < rounds; r++) {
      for (const { id, page } of [...pages].sort(() => Math.random() - .5)) {
        await only(page); await sleep(250);
        const m = await measure(page, ms);
        rows[id].push({ all: (m.gpuMs?.mean ?? NaN) + m.cpuMs.mean, gpu: m.gpuMs?.mean, cpu: m.cpuMs.mean, calls: m.info.calls, tris: m.info.triangles });
      }
    }
    // (the lower quarter: what the machine's other work adds is never negative)
    const at = (id, k, q) => { const s = rows[id].map((x) => x[k]).filter(Number.isFinite).sort((a, b) => a - b); return s[Math.floor(q * (s.length - 1))]; };
    for (const id of ids) console.log(`${pose.padEnd(12)} ${id.padEnd(5)} gpu ${at(id, 'gpu', .25)?.toFixed(2)} (${at(id, 'gpu', .5)?.toFixed(2)}) ms  cpu ${at(id, 'cpu', .25)?.toFixed(2)} (${at(id, 'cpu', .5)?.toFixed(2)}) ms  draws ${at(id, 'calls', .5)}  triangles ${at(id, 'tris', .5)}`);
    const pair = (a, b, q) => at(a, 'all', q) + at(b, 'all', q), round = median(rows.f4.map((x, i) => (x.all + rows['f4*'][i].all) / (rows[other][i].all + rows[other + '*'][i].all)).filter(Number.isFinite));
    console.log(`${pose.padEnd(12)} f4 / ${other}: lower quarter ×${(pair('f4', 'f4*', .25) / pair(other, other + '*', .25)).toFixed(3)}, median of rounds ×${round?.toFixed(3)}   (${other}* / ${other} ×${(at(other + '*', 'all', .25) / at(other, 'all', .25)).toFixed(3)})`);
  }
} finally { await browser.close(); }
