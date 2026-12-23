// What a look costs on the GPU, measured so that it holds on a busy machine: every variant is a page of its own, parked at the same
// place; they draw the same still frame in short bursts, in random order, and the fast quarter of the draws is compared
// (other programs only ever add time). The first variant is loaded twice: its two pages against each other are the noise.
//   PERF_BASE=http://localhost:5197/ node tools/visual/cost.mjs --map ist --places ist-500,ist-2k --variants 'old=&lookfx=0;new=' [--preset high | --class phone]
//     [--size 1920x1080] [--dpr 1] [--rounds 30] [--burst 8] [--page index.html] [--common '&look=cinema'] [--old-base http://localhost:5297/]
//     (--old-base: where the variant called old is served from, e.g. an earlier commit in a folder of its own; any variant: name=@http://localhost:5299/&x=1)
// "pairs": each round's fastest draw against the first variant's fastest of the same round, median over the rounds, with the middle half
// of them. Load that comes and goes over seconds falls out, so on a busy machine read this column first.
// Main pass only (the shadow maps are not drawn again), so a percentage here is the most it can be of a whole frame.
import { launch, openGame, setPose, settle, sleep, arg } from '../perf/lib.mjs';
import { CLASSES } from './places.mjs';

const cls = CLASSES[arg('--class', '')];   // (a device class of places.mjs: its size, pixel ratio, touch and preset)
const map = arg('--map', 'ist'), places = arg('--places', 'ist-500').split(','), [width, height] = cls ? [cls.width, cls.height] : arg('--size', '1920x1080').split('x').map(Number);
const rounds = Number(arg('--rounds', 30)), burst = Number(arg('--burst', 8)), preset = cls ? cls.quality : arg('--preset', 'high'), base = process.env.PERF_BASE || 'http://localhost:5197/';
const variants = arg('--variants', 'old=&lookfx=0;new=').split(';').map((s) => { const i = s.indexOf('='); return { name: s.slice(0, i), extra: s.slice(i + 1), base: i && arg('--old-base', '') && s.startsWith('old=') ? arg('--old-base', '') : base }; });
for (const v of variants) { const m = /^@(\S+?\/)(&.*|$)/.exec(v.extra); if (m) { v.base = m[1]; v.extra = m[2]; } }
variants.push({ ...variants[0], name: variants[0].name + ' again' });
const at = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const open = [];
try {
  for (const v of variants) {
    const { browser, page } = await launch({ width, height, dpr: cls ? cls.dpr : Number(arg('--dpr', 1)), hasTouch: cls && cls.touch, isMobile: cls && cls.mobile, gl: 'light', clock: 'real' }); open.push(browser); v.page = page;
    await openGame(page, { spawn: { sf: 'KSFO-28R', ist: 'LTFM-35L', tr: 'TR-LTAC-03R' }[map], quality: preset, pageName: arg('--page', 'index.html'), base: v.base, extra: `&map=${map}&ground=1&telemetry=0${arg('--common', '&look=cinema')}${(cls && cls.extra) || ''}${v.extra}` });
    await page.evaluate(() => {
      const r = window.__game.renderer, gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), wait = (ms) => new Promise((f) => setTimeout(f, ms));
      window.__cost = async (n) => {
        const q = [], g = window.__game, out = [], cpu = [];
        g.world.update(0, g.camera);   // (a page that stands still for 400 ms goes back to tiles for every direction)
        for (let i = 0; i < n; i++) { const k = gl.createQuery(); const t0 = performance.now(); if (i) g.world.update(0.001, g.camera); gl.beginQuery(ext.TIME_ELAPSED_EXT, k); r.render(g.scene, g.camera); gl.endQuery(ext.TIME_ELAPSED_EXT); cpu.push(performance.now() - t0); gl.flush(); q.push(k); }
        for (let t = 0; t < 400 && !gl.getQueryParameter(q[n - 1], gl.QUERY_RESULT_AVAILABLE); t++) await wait(5);
        const bad = gl.getParameter(ext.GPU_DISJOINT_EXT);
        for (const k of q) { if (!bad && gl.getQueryParameter(k, gl.QUERY_RESULT_AVAILABLE)) out.push(gl.getQueryParameter(k, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(k); }
        const auto = r.info.autoReset; r.info.autoReset = false; r.info.reset(); g.world.update(0, g.camera); r.render(g.scene, g.camera); r.info.autoReset = auto;
        return { ms: out.slice(1), cpu: cpu.slice(1), calls: r.info.render.calls, triangles: r.info.render.triangles, tiles: g.scene.getObjectByName('sf-terrain').children.reduce((a, m) => a + (/^terrain batch/.test(m.name) && m.visible ? m.count : 0), 0), at: `${g.camera.position.toArray().map(Math.round)} far ${Math.round(g.camera.far / 1000)} km` };   // (the first of a burst wakes the page)
      };
    });
    await page.evaluate(() => window.__perf.hold(true));
  }
  for (const place of places) {
    for (const v of variants) {
      v.ms = []; v.cpu = []; v.best = []; await v.page.evaluate(() => window.__perf.hold(false)); await setPose(v.page, place);
      await settle(v.page, { minMs: 3000, maxMs: 30000 }); await v.page.evaluate(() => window.__perf.hold(true));
    }
    await sleep(300);
    for (let i = 0; i < rounds; i++) for (const v of [...variants].sort(() => Math.random() - 0.5)) { const r = await v.page.evaluate((n) => window.__cost(n), burst); v.ms.push(...r.ms); v.best.push(r.ms.length ? Math.min(...r.ms) : NaN); v.cpu.push(...r.cpu); v.info = r; }
    const b = variants[0];
    for (const v of variants) {
      const pair = v.best.map((x, i) => (x / b.best[i] - 1) * 100).filter(Number.isFinite), q = (p) => at(pair, p).toFixed(1).padStart(6);
      const pct = (p) => (((at(v.ms, p) / at(b.ms, p)) - 1) * 100).toFixed(1).padStart(6) + ' %';
      console.log(`${place.padEnd(13)} ${arg('--class', preset)} ${v.name.padEnd(12)} n ${String(v.ms.length).padStart(4)}  p5 ${at(v.ms, 0.05).toFixed(3)}  p25 ${at(v.ms, 0.25).toFixed(3)}  p50 ${at(v.ms, 0.5).toFixed(3)} ms | ${pct(0.05)} ${pct(0.25)} ${pct(0.5)} | pairs ${q(0.5)} % (${q(0.25)} to ${q(0.75)}) | cpu ${at(v.cpu, 0.25).toFixed(3)} ms | ${v.info.calls} calls ${v.info.triangles} triangles ${v.info.tiles} tiles at ${v.info.at}`);
    }
  }
} finally { for (const b of open) await b.close(); }
