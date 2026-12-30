#!/usr/bin/env node
// How late a warning is heard when it is asked for in the first seconds of a flight: the sounds are decoded in turn then
// (src/audio/index.js), and one that is played must go first. Every voice is asked for once, each at another moment.
//   node tools/perf/sound-delay.mjs [--map ist] [--spawn LTBA-05] [--aircraft f16] [--preset low] [--base url] [--tag name]
import { launch, openGame, sleep, arg, save, BASE } from './lib.mjs';

const map = arg('--map', 'ist'), spawn = arg('--spawn', 'LTBA-05'), aircraft = arg('--aircraft', 'f16'), preset = arg('--preset', 'low'), base = arg('--base', BASE), tag = arg('--tag', `sound-${aircraft}`);
const AT = [0, 100, 250, 500, 1000, 1500, 2000, 3000, 5000];
const { browser, page, log } = await launch({ width: 1920, height: 1080, gl: 'light' });
try {
  await page.addInitScript((AT) => {
    const A = BaseAudioContext.prototype, dec = A.decodeAudioData, start = AudioBufferSourceNode.prototype.start, R = (window.__sound = { decoded: [], asked: [], began: [] });
    A.decodeAudioData = function (b, ...r) { const t = performance.now(), p = dec.call(this, b, ...r); p.then(() => R.decoded.push([t, performance.now()]), () => {}); return p; };
    AudioBufferSourceNode.prototype.start = function (...a) { if (!this.loop) R.began.push([performance.now(), this.buffer?.duration]); return start.apply(this, a); };
    const wait = setInterval(() => {
      const g = window.__game; if (!g?.readyAt) return; clearInterval(wait);
      fetch('assets/audio/manifest.json').then((r) => r.json()).then((m) => {
        const id = g.aircraftId || new URLSearchParams(location.search).get('aircraft'), v = Object.keys(m).filter((k) => k.startsWith(id + '/v_'));
        R.voices = v.length;
        AT.forEach((ms, i) => { const name = v[v.length - 1 - i * 2]; if (name) setTimeout(() => {   // (from the end of the turn: the ones that would be decoded last)
          const t = performance.now(), n = R.began.length, row = { name, at: Math.round(t - g.readyAt), ms: null }; R.asked.push(row); g.audio.play(name);
          const look = () => { if (R.began.length > n) row.ms = +(R.began[n][0] - t).toFixed(1); else if (performance.now() - t < 1500) setTimeout(look, 1); }; look();
        }, Math.max(0, ms - (performance.now() - g.readyAt))); });
      });
    }, 5);
  }, AT);
  const load = await openGame(page, { aircraft, spawn, quality: preset, extra: `&map=${map}&telemetry=0`, base });
  await sleep(8000);
  const r = await page.evaluate(() => ({ ...window.__sound, m0: window.__game.readyAt }));
  const out = { load: +load.toFixed(1), voices: r.voices, asked: r.asked, decoded: r.decoded.length, inFlight: r.decoded.filter((d) => d[1] > r.m0).length, last: Math.round(Math.max(...r.decoded.map((d) => d[1])) - r.m0), longest: Math.round(Math.max(...r.decoded.map((d) => d[1] - d[0]))) };
  save(`${tag}.json`, out);
  console.log(`${tag}: ${out.decoded} ses çözüldü (${out.inFlight} uçuşta, sonuncusu @${out.last} ms)`); for (const a of out.asked) console.log(`  @${a.at} ms ${a.name}: ${a.ms === null ? 'ÇALMADI' : a.ms + ' ms sonra'}`);
  if (log.errors.length) console.log('HATA', log.errors.slice(0, 5));
} finally { await browser.close(); }
