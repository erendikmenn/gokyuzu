// What stops an aircraft over a city can be seen there: the collision rasters (assets/<map>/city/obst) against the near tiles and the landmark models.
// Run: node tests/city-ghosts.test.mjs   Another assets folder: ASSETS=<folder> node tests/city-ghosts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), ASSETS = path.resolve(process.env.ASSETS || path.join(ROOT, 'assets'));
let tools = null;
try { tools = await import('../tools/assets/lib/city-blocks.mjs'); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
const has = (...f) => fs.existsSync(path.join(ASSETS, ...f));
const skip = (...maps) => (!tools ? 'no packages in tools/assets' : maps.some((m) => !has(m, 'city/index.json')) ? 'the city tiles are not here' : maps.some((m) => !has(m, 'landmarks')) ? 'the landmarks are not here' : false);
const scan = (map, assets) => spawnSync(process.execPath, [path.join(ROOT, 'tools/assets/city-ghosts.mjs'), '--map', map, '--assets', assets, '--check'], { encoding: 'utf8', maxBuffer: 1 << 26 });
// Three towers whose near tile lacks a wing: the solid is right and the drawing is not. The repaired tiles of Türkiye draw the wings; then this list goes.
const WINGS = ['tr -144_289 ', 'tr 313_105 ', 'tr 314_336 '];
const rasters = (map) => JSON.parse(fs.readFileSync(path.join(ASSETS, map, 'city/index.json'), 'utf8')).obstacles.tiles.length;

for (const map of ['sf', 'ist', 'tr']) {
  test(`nothing unseen stops an aircraft: ${map}`, { skip: skip(map, 'ist') }, (t) => {
    const run = scan(map, ASSETS), lines = run.stdout.trim().split('\n'), all = lines.filter((l) => /^(invisible|partly) /.test(l)), found = all.filter((l) => !WINGS.some((w) => l.startsWith(`partly ${w}`)));
    t.diagnostic(lines.at(-1));
    assert.equal(Number(/(\d+) rasters/.exec(lines.at(-1))?.[1]), rasters(map) - (map === 'tr' ? rasters('ist') : 0), `every raster was looked at ${run.stderr.slice(-800)}`);       // (Türkiye's index names İstanbul's too, looked at with İstanbul)
    assert.ok(all.length <= WINGS.length && !found.length, `${found.length} solids nobody draws: ${found.slice(0, 4).join('; ')}`);
    assert.equal(run.status, all.length ? 1 : 0, run.stderr.slice(-800));
  });
}

test('without the near tiles nothing is called unseen', { skip: skip('sf') }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'city-ghosts-'));
  try {
    fs.mkdirSync(path.join(dir, 'sf/city'), { recursive: true });
    for (const f of ['landmarks', 'terrain', 'city/index.json', 'city/obst']) fs.symlinkSync(path.join(ASSETS, 'sf', f), path.join(dir, 'sf', f));
    const run = scan('sf', dir);
    assert.equal(run.status, 2, run.stdout.slice(-300)); assert.match(run.stderr, /are not here/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
