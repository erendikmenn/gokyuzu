// node tools/perf/world-plan.mjs high [base|alpine|abba] [URL] > plan.json
// Pass the resulting plan to survey.mjs. Use one dedicated profile per GPU, one process at a time.
import { SIGHTS } from '../../src/maps/tr-starts.js';
import { pathToFileURL } from 'node:url';

export function worldPlan(gpu, mode = 'base', base = 'http://localhost:5819/') {
  if (!['low', 'high'].includes(gpu)) throw Error('expected low or high');
  const runs = { base: ['A'], alpine: ['B'], abba: ['A', 'B', 'B', 'A'] }[mode];
  if (!Array.isArray(runs)) throw Error('expected base, alpine or abba');
  const pages = [];
  function page(id, map, spawn, x, z, hdg, height) {
    for (const [i, variant] of runs.entries()) {
      const exp = variant === 'B' ? '&terrainExp=alpine' : '';
      pages.push({
        id: id + '-' + (i + 1) + variant, map, spawn, aircraft: 'a320neo',
        quality: gpu === 'low' ? 'low' : 'high', w: 1920, h: 1080, dpr: 1, pr: 1,
        extra: '&fps=0&telemetry=0' + exp,
        poses: [{ id: 'chase', x, z, hdg, ...height, v: 130, min: 4500, ms: 12000, burst: 0, gpu: 0 }],
      });
    }
  }
  page('sf', 'sf', 'AIR-CITY', -1800, -16500, 345, { agl: 300 });
  for (const id of ['ERCIYES', 'KACKAR']) {
    const [, , , x, z, heading, altitude] = SIGHTS.find(row => row[0] === id);
    page(id.toLowerCase(), 'tr', 'TR-AIR-' + id, x, z, heading, { alt: altitude });
  }
  return { label: 'world-' + gpu + '-' + mode, gpu, base, browser: { channel: 'chrome' }, pages };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(worldPlan(...process.argv.slice(2)), null, 2));
}
