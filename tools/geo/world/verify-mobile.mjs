// Offline, in-memory build and lookup check. No browser, renderer or game.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';
import { buildSync, version } from 'esbuild';
import { TARGET } from '../../build/bundle.mjs';
import { createWorldAirports, runwayStart } from '../../../src/maps/world-airports/index.js';
import { regionCatalog } from '../../../src/maps/world/region-grid.js';

const entry = 'src/maps/world-airports/index.js';
const options = { entryPoints: [entry], platform: 'browser', target: [...TARGET, 'ios16.4'],
  bundle: true, minify: true, write: false };
const split = buildSync({ ...options, format: 'esm', splitting: true, metafile: true, outdir: 'memory' });
const chunks = Object.entries(split.metafile.outputs);
const [, main] = chunks.find(([, c]) => c.entryPoint === entry);
const [local] = chunks.find(([, c]) => c.inputs['data/world/airfield-aip.json']);
assert.ok(main.imports.some(i => i.path === local && i.kind === 'dynamic-import'));
assert.ok(!main.imports.some(i => i.path === local && i.kind === 'import-statement'));
assert.ok(!Object.keys(split.metafile.inputs).some(p => p.startsWith('data/tr/') || p.startsWith('node_modules/')));
const size = f => ({ bytes: f.contents.length, gzip: gzipSync(f.contents).length });
console.log('esbuild', version, options.target, split.outputFiles.map(f => [basename(f.path), size(f)]));

// A single-file bundle also has to resolve the data without a JSON fetch.
// Chrome 89 predates Object.hasOwn. Only the isolated context lacks it.
function bundled(path) {
  const [script] = buildSync({ ...options, entryPoints: [path], format: 'iife', globalName: 'api' }).outputFiles;
  console.log(path, size(script));
  return runInNewContext('Object.hasOwn = undefined;\n' + script.text + '\napi');
}
const mobile = bundled(entry);
const region = bundled('src/maps/world/region-grid.js');
assert.equal(region.primaryRegion('KSFO'), 'sf');
assert.equal(region.primaryRegion('LTFM'), 'ist');
const baseURL = '.cache/world-airports/';
const loadJSON = path => JSON.parse(readFileSync(path));
const source = createWorldAirports({ baseURL, loadJSON });
const bundle = mobile.createWorldAirports({ baseURL, loadJSON });
const native = regionCatalog({ loadJSON }), projected = region.regionCatalog({ loadJSON });
const index = await source.manifest();
let count = 0;
for (const key of index.countries.TR) {
  for (const f of loadJSON(baseURL + index.revision + '/tiles/' + key + '.json')) {
    if (f.country !== 'TR') continue;
    const expected = await source.get(f.id), actual = await bundle.get(f.id);
    assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, f.id);
    if (actual.provenance.aipOwner) {
      const aligned = await projected.align(actual);
      assert.deepEqual(JSON.parse(JSON.stringify(aligned)), await native.align(expected), f.id);
    }
    for (const end of ['a', 'b']) {
      const start = mobile.runwayStart(actual, 'airliner', end);
      assert.deepEqual(JSON.parse(JSON.stringify(start)), runwayStart(expected, 'airliner', end), f.id);
    }
    count++;
  }
}
assert.equal(count, 397);
assert.equal((await bundle.search('İzmir'))[0].id, 'LTBJ');
assert.equal((await bundle.search('LTFL'))[0].id, 'TR-0028');
console.log('PASS', count, 'Türkiye rows, regional grids, headings, names and aliases in browser bundles');
