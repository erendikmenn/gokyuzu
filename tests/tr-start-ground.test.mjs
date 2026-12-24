// The ground under an aircraft that waits on a runway must be the finest there is from the first moment on, however slow the line is.
// The real terrain loader on the shipped files of the Türkiye map. İstanbul's part of the pinned heights ends at İstanbul's own root
// tile; the two larger tiles above it came with the picture only, and until then its three airports stood on the ground of a 260 km
// tile (up to 39 m off): an A320 set down on it 1 m too low broke its engines when the finer ground arrived.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { net, quality } from './small-world.mjs';

const at = (p) => new URL('../' + p, import.meta.url), data = (p) => JSON.parse(readFileSync(at(p)));
if (!existsSync(at('assets/tr/terrain/packs/pins/index.json'))) { console.log('tr-start-ground: skipped (no assets)'); process.exit(0); }
const { loadRegionalTerrain } = await import('./tr-data.mjs');
const { MAPS } = await import('../src/maps/index.js'), { MAP } = await import('../src/maps/tr.js');
const { createTerrain } = await import('../src/world-sf/terrain.js');

const map = { ...MAPS.tr, ...MAP }, runways = data('data/tr/runways.json'), packs = data('assets/tr/packs.json'), finest = loadRegionalTerrain().fly;
net.delay = 1500;   // (ms an answer takes: the picture's tiles come one level after the other, the pinned heights all at once)
net.files.set('', (url) => { const f = at((/(assets|data)\/.*$/.exec(decodeURIComponent(url)) || ['-'])[0]); return existsSync(f) ? new Uint8Array(readFileSync(f)) : new Error('no ' + url); });
const renderer = { capabilities: { getMaxAnisotropy: () => 8 }, initTexture() {}, domElement: { clientHeight: 900 }, getContext: () => ({}), extensions: { has: () => false } };

for (const icao of ['LTFM', 'LTFJ', 'LTBA', 'LTAC', 'LTCE']) {
  const field = runways.airports.find((a) => a.icao === icao), e = field.runways[0].ends[0], focus = { x: e.x, z: e.z };
  const t = await createTerrain({ quality: quality('high', 5), renderer, focus, playable: false, region: {}, runways, landmarks: { landmarks: [] }, packs, assets: map.assets, map, loader: {} });
  // (now the airports, the towns and the aircraft are put on the ground)
  for (const r of field.runways) for (const end of r.ends) {
    const have = t.getHeight(end.x, end.z), want = finest(end.x, end.z);
    assert.ok(Math.abs(have - want) < 0.15, `${icao}: ground at a runway's end ${have.toFixed(2)} m instead of ${want.toFixed(2)} m (level ${t.levelAt(end.x, end.z)})`);
  }
  t.dispose?.();
  console.log(`${icao}: the finest ground under every runway end before the first frame`);
}
process.exit(0);
