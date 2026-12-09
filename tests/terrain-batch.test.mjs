// Terrain batch placement (src/world-sf/terrain-batch.js tilePlacement, terrain.js buildNode / processBuilt): a built
// tile goes to a geometry slot, or, when the atlas is full, becomes a tile mesh (sampling its imagery source's texture
// array layer, or its 2D texture); the build queue never waits for a slot, so finer tiles replace their coarse parents
// even when every slot is held by tiles in use. Run: node tests/terrain-batch.test.mjs
// (Browser check of the same path: ?terrainslots=<n> caps the atlas; terrain api batchMeshLayer() counts those meshes.)
import { readFileSync } from 'node:fs';
import { tilePlacement } from '../src/world-sf/terrain-batch.js';

const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

const batchWith = (free) => ({ slotsFree: () => free });
const pooled = { bimgOwn: { chunk: {}, layer: 5 }, tex: null };
const own2d = { bimgOwn: null, tex: {} };

check('no batch: mesh', tilePlacement(null, pooled) === 'mesh');
check('free slot, pooled imagery source: batch', tilePlacement(batchWith(3), pooled) === 'batch');
check('free slot, no imagery source: batch (layer 0)', tilePlacement(batchWith(1), null) === 'batch');
check('imagery source kept a 2D texture: mesh, even with free slots', tilePlacement(batchWith(10), own2d) === 'mesh');
check('atlas full, pooled imagery source: mesh on the array layer', tilePlacement(batchWith(0), pooled) === 'mesh-layer');
check('atlas full, no imagery source: plain mesh', tilePlacement(batchWith(0), null) === 'mesh');
check('atlas full, 2D imagery source: plain mesh', tilePlacement(batchWith(0), own2d) === 'mesh');

// the build queue: processBuilt must not stop on a full atlas (the stall this replaced: every slot in use, eviction
// frees nothing, the player keeps seeing coarse parents), and buildNode must route through tilePlacement
const src = readFileSync(new URL('../src/world-sf/terrain.js', import.meta.url), 'utf8');
const pb = src.slice(src.indexOf('function processBuilt('), src.indexOf('function evict('));
check('processBuilt does not wait for batch slots', pb.length > 0 && !/slotsFree|addGeometry/.test(pb), pb.length ? '' : 'processBuilt not found');
const bn = src.slice(src.indexOf('function buildNode('), src.indexOf('function processBuilt('));
check('buildNode places tiles with tilePlacement', /tilePlacement\(batch, src\)/.test(bn));
check('buildNode builds the array-layer mesh material', /mesh-layer[\s\S]*uImgArr[\s\S]*uImgLayer/.test(bn));

let fail = 0;
for (const r of results) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  ' + r.detail : ''}`); }
console.log(`\nterrain-batch: ${results.length - fail}/${results.length} passed`);
if (fail) process.exit(1);
