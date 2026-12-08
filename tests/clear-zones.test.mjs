// Tree clearing zones (src/world-sf/clear-zones.js): landmarks set world polygons, the city tree layer skips trees in
// them and reloads the tiles a changed zone touches; the assets' landmark JSONs that carry "clear" polygons are valid.
// Run: node tests/clear-zones.test.mjs (no browser, no network)
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createClearZones, inPoly } from '../src/world-sf/clear-zones.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

const sq = (x0, z0, s) => [[x0, z0], [x0 + s, z0], [x0 + s, z0 + s], [x0, z0 + s]];
check('inPoly: inside / outside / concave notch', inPoly(sq(0, 0, 10), 5, 5) && !inPoly(sq(0, 0, 10), 11, 5)
  && !inPoly([[0, 0], [10, 0], [10, 10], [5, 4], [0, 10]], 5, 8) && inPoly([[0, 0], [10, 0], [10, 10], [5, 4], [0, 10]], 5, 2));

const cz = createClearZones();
const seen = [];
cz.subscribe((changed) => seen.push(changed.length));
check('empty: contains nothing, no zones', !cz.contains(0, 0) && cz.zones.length === 0);
cz.set('landmarks', [sq(0, 0, 10), [[1, 1], [2, 2]]]);
check('set: degenerate polygons dropped, point tests', cz.zones.length === 1 && cz.contains(5, 5) && !cz.contains(-1, 5), JSON.stringify(cz.zones.length));
check('subscribers told once with the changed zones', seen.length === 1 && seen[0] === 1, JSON.stringify(seen));
cz.set('landmarks', [sq(0, 0, 10)]);
check('same zones again: no notification', seen.length === 1, JSON.stringify(seen));
cz.set('other', [sq(100, 100, 5)]);
check('sources add up; a replaced source reports old + new zones', cz.zones.length === 2 && cz.contains(102, 102) && seen[1] === 1);
cz.set('landmarks', [sq(20, 0, 10)]);
check('moved zone: old area free, new area clear, change lists both', !cz.contains(5, 5) && cz.contains(25, 5) && seen[2] === 2, JSON.stringify(seen));
check('overlaps: tile rectangles against bounds', cz.overlaps(0, 22, -5, 5) && !cz.overlaps(-50, -1, -50, -1));

// built landmark JSONs (assets/ is not in git: checked when present)
const dir = new URL('../assets/ist/landmarks/', import.meta.url);
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('index')) : [];
const bad = [];
for (const f of files) {
  const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  for (const p of d.clear || []) if (!Array.isArray(p) || p.length < 3 || !p.every((v) => v.length === 2 && v.every(Number.isFinite))) bad.push(f);
}
check(`landmark JSONs: "clear" polygons are [[x, z], ...] with >= 3 points (${files.length} files)`, !bad.length, JSON.stringify(bad));

const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
