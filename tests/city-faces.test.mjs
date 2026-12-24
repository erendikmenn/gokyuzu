// The faces of the finished city tiles: the repairs of 24 December 2026, each with a limit the files before it do not keep.
//   Türkiye         road decks face up (every flyover was wound the wrong way and could not be seen from above)
//   Türkiye         one wall in one plane (2,441 towers had two or three, and flickered)
//   San Francisco   the far blocks' walls face outwards (from 3.6 km on the roofs hung in the air)
//   İstanbul        a tower that stands on a podium has windows (its walls were blank near by)
//   all             no old block in the place of a named building; nothing stops an aircraft where nobody sees anything
// Run: node tests/city-faces.test.mjs   Another assets folder: ASSETS=<folder> node tests/city-faces.test.mjs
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
const city = (map) => path.join(ASSETS, map, 'city');
const skip = (...maps) => (!tools ? 'no packages in tools/assets' : maps.some((m) => !fs.existsSync(path.join(city(m), 'index.json'))) ? 'the city tiles are not here' : false);
const layers = (map) => JSON.parse(fs.readFileSync(path.join(city(map), 'atlas/atlas.json'), 'utf8')).layers;
const m2 = (v) => Math.round(v).toLocaleString('en');
/** The tiles of a folder below city/, one after the other. */
async function* tiles(map, folder) {
  const dir = path.join(city(map), folder);
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.glb')).sort()) yield { name: name.slice(0, -4), tile: await tools.readTile(path.join(dir, name)) };
}

test('road decks of Türkiye face up', { skip: skip('tr') }, async (t) => {
  const road = new Set(layers('tr').filter((l) => ['roof_tar', 'roof_gravel'].includes(l.name)).map((l) => l.index));
  for (const level of ['l0', 'l1']) {
    let up = 0, down = 0, worst = [0];
    for await (const { name, tile } of tiles('tr', level)) {
      let here = 0;
      for (let q = 0; q < tile.count; q++) {
        const y = tile.N[q * 3 + 1];
        if (Math.abs(y) < .7 || !road.has(tile.layer(q))) continue;
        if (y > 0) up += tile.S[q]; else here += tile.S[q];
      }
      down += here;
      if (here > worst[0]) worst = [here, name];
    }
    t.diagnostic(`${level}: ${m2(down)} m² of tar and gravel look down, ${m2(up)} m² up`);
    assert.ok(up > 1e8, `${level}: ${m2(up)} m² only`);
    assert.ok(down < 5000, `${level}: ${m2(down)} m² of tar and gravel look down, ${m2(worst[0])} m² in ${worst[1]}`);
  }
});

/** Overlap in m² of two triangles in the plane of a wall. */
function overlap(A, B) {
  let R = A;
  for (let i = 0; i < 3 && R.length; i++) {
    const p = B[i], q = B[(i + 1) % 3], side = (v) => (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]), out = [];
    for (let k = 0; k < R.length; k++) {
      const a = R[k], b = R[(k + 1) % R.length], fa = side(a), fb = side(b);
      if (fa >= 0) out.push(a);
      if (fa * fb < 0) out.push([a[0] + (b[0] - a[0]) * fa / (fa - fb), a[1] + (b[1] - a[1]) * fa / (fa - fb)]);
    }
    R = out;
  }
  return R.reduce((s, a, i) => { const b = R[(i + 1) % R.length]; return s + (a[0] * b[1] - a[1] * b[0]) / 2; }, 0);
}

test('no two walls of a building in Türkiye lie in one plane', { skip: skip('tr') }, async (t) => {
  for (const level of ['l0', 'l1']) {
    const places = new Map();
    for await (const { tile } of tiles('tr', level)) {
      const { N, S } = tile, lines = new Map();
      for (let q = 0; q < tile.count; q++) {
        if (Math.abs(N[q * 3 + 1]) > .02 || S[q] < 1.5) continue;
        const [nx, nz] = [N[q * 3], N[q * 3 + 2]], c = tile.corners(q), d = c[0][0] * nx + c[0][2] * nz;
        const flat = c.map(([x, y, z]) => [x * -nz + z * nx, y]), turn = (flat[1][0] - flat[0][0]) * (flat[2][1] - flat[0][1]) - (flat[2][0] - flat[0][0]) * (flat[1][1] - flat[0][1]);
        const w = { nx, nz, d, flat: turn < 0 ? flat.reverse() : flat, layer: tile.layer(q), x: c[0][0], z: c[0][2] }, key = `${Math.round(Math.atan2(nz, nx) * 60)}_${Math.round(d * 2.5)}`;
        for (const o of lines.get(key) || []) {
          if (o.layer === w.layer || Math.abs(o.d - w.d) > .004 || o.nx * nx + o.nz * nz < .99999) continue;      // (two pictures in one plane: the depth test picks another one every frame)
          const a = overlap(o.flat, w.flat), at = `${Math.round(w.x / 25)}_${Math.round(w.z / 25)}`;
          if (a > 1.5) places.set(at, (places.get(at) || 0) + a);
        }
        if (!lines.has(key)) lines.set(key, []);
        lines.get(key).push(w);
      }
    }
    const large = [...places].filter(([, a]) => a > 30).sort((a, b) => b[1] - a[1]);
    t.diagnostic(`${level}: ${large.length} places with more than 30 m² twice, ${m2(large.reduce((s, [, a]) => s + a, 0))} m² together`);
    assert.ok(large.length < 200, `${level}: ${large.length} places flicker, the largest (${large[0]?.[0].split('_').map((v) => v * 25)}) on ${m2(large[0]?.[1])} m²`);
  }
});

test('the walls of San Francisco\'s far blocks face outwards', { skip: skip('sf') }, async (t) => {
  for (const level of ['l2', 'l3']) {
    let inward = 0, outward = 0, most = 0, off = 0;
    for await (const { tile } of tiles('sf', `packs/meshopt/${level}`)) {        // the files the game loads
      const { index, P, N, S } = tile, at = (v) => `${P[v * 3].toFixed(2)},${P[v * 3 + 1].toFixed(2)},${P[v * 3 + 2].toFixed(2)}`, edge = (a, b) => [at(a), at(b)].sort().join('|'), roofs = new Map();
      for (let q = 0; q < tile.count; q++) if (N[q * 3 + 1] > .5) for (let k = 0; k < 3; k++) roofs.set(edge(index[q * 3 + k], index[q * 3 + (k + 1) % 3]), index[q * 3 + (k + 2) % 3] * 3);
      for (let q = 0; q < tile.count; q++) {
        if (Math.abs(N[q * 3 + 1]) > .5) continue;
        const v = [0, 1, 2].map((k) => index[q * 3 + k]), top = Math.max(...v.map((a) => P[a * 3 + 1])), up = v.filter((a) => top - P[a * 3 + 1] < .02), r = up.length === 2 ? roofs.get(edge(...up)) : null;
        if (r == null) continue;
        const a = up[0] * 3;
        if ((P[r] - P[a]) * N[q * 3] + (P[r + 2] - P[a + 2]) * N[q * 3 + 2] > .01) { inward++; most += S[q]; } else { outward++; off += S[q]; }
      }
    }
    t.diagnostic(`${level}: ${inward} walls face their own roof (${m2(most)} m²), ${outward} face away from it (${m2(off)} m²)`);
    assert.ok(inward + outward > 1e4, `${level}: only ${inward + outward} walls were found`);
    assert.ok(inward < outward * .002, `${level}: ${inward} of ${inward + outward} walls face inwards`);
  }
});

test('İstanbul\'s towers have windows near by', { skip: skip('ist') }, async (t) => {
  const blank = new Set(layers('ist').filter((l) => l.name.startsWith('blank')).map((l) => l.index)), found = [];
  for await (const { name, tile } of tiles('ist', 'l0')) {
    const by = new Map();
    for (let q = 0; q < tile.count; q++) {
      const at = tile.anchor(q).map((v) => v.toFixed(1)).join(), b = by.get(at) || by.set(at, { name, at, top: 0, walls: [] }).get(at), c = tile.corners(q);
      b.top = Math.max(b.top, ...c.map((p) => p[1]));
      if (Math.abs(tile.N[q * 3 + 1]) < .1) b.walls.push([(c[0][1] + c[1][1] + c[2][1]) / 3, tile.S[q], blank.has(tile.layer(q))]);
    }
    for (const b of by.values()) {
      if (b.top < 60) continue;
      const high = b.walls.filter(([y]) => y > 25), area = high.reduce((s, w) => s + w[1], 0);        // (above the podiums and the neighbours)
      if (area > 500) found.push({ ...b, share: high.reduce((s, w) => s + (w[2] ? w[1] : 0), 0) / area });
    }
  }
  const bare = found.filter((b) => b.share > .9);
  t.diagnostic(`${bare.length} of ${found.length} towers over 60 m are blank above 25 m`);
  assert.ok(found.length > 300, `only ${found.length} towers`);
  assert.ok(bare.length < 20, `${bare.length} blank towers, for example ${bare.slice(0, 5).map((b) => `(${b.at})`).join(' ')}`);
});

for (const map of ['sf', 'ist', 'tr']) {
  test(`no old block in the place of a named building: ${map}`, { skip: skip(map, 'sf', 'ist') }, (t) => {
    const run = spawnSync(process.execPath, [path.join(ROOT, 'tools/assets/city-leftovers.mjs'), '--map', map, '--assets', ASSETS, '--check'], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const found = run.stdout.split('\n').filter((l) => l.startsWith('leftover')).map((l) => l.slice(9));
    t.diagnostic(`${found.length} old blocks`);
    assert.ok(run.status === 0, `${found.length} old blocks: ${found.slice(0, 4).join('; ')} ${run.stderr.slice(-800)}`);
  });
}

for (const map of ['sf', 'ist', 'tr']) {
  test(`nothing unseen stops an aircraft: ${map}`, { skip: skip(map, 'ist') || (fs.existsSync(path.join(ASSETS, map, 'landmarks')) ? false : 'the landmarks are not here') }, (t) => {
    const run = spawnSync(process.execPath, [path.join(ROOT, 'tools/assets/city-ghosts.mjs'), '--map', map, '--assets', ASSETS, '--check'], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const lines = run.stdout.trim().split('\n'), found = lines.filter((l) => /^(invisible|partly) /.test(l));
    t.diagnostic(lines.at(-1));
    const looked = Number(/(\d+) rasters/.exec(lines.at(-1))?.[1]), count = (m) => JSON.parse(fs.readFileSync(path.join(city(m), 'index.json'), 'utf8')).obstacles.tiles.length;
    assert.equal(looked, count(map) - (map === 'tr' ? count('ist') : 0), 'every raster was looked at');       // (Türkiye's index names İstanbul's too, looked at with İstanbul)
    assert.ok(run.status === 0, `${found.length} solids nobody draws: ${found.slice(0, 4).join('; ')} ${run.stderr.slice(-800)}`);
  });
}

test('without the near tiles nothing is called unseen', { skip: skip('sf') || (fs.existsSync(path.join(ASSETS, 'sf/landmarks')) ? false : 'the landmarks are not here') }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'city-ghosts-'));
  try {
    fs.mkdirSync(path.join(dir, 'sf/city'), { recursive: true });
    for (const f of ['landmarks', 'terrain', 'city/index.json', 'city/obst']) fs.symlinkSync(path.join(ASSETS, 'sf', f), path.join(dir, 'sf', f));
    const run = spawnSync(process.execPath, [path.join(ROOT, 'tools/assets/city-ghosts.mjs'), '--map', 'sf', '--assets', dir, '--check'], { encoding: 'utf8' });
    assert.equal(run.status, 2, run.stdout.slice(-300)); assert.match(run.stderr, /are not here/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
