// Dolmabahçe _ty: the sea façade's wings carry the windowed palace material (a regression put the Selamlık and Harem
// wings, whose _ty eaves fall under 14 m, on the plain 'white' wall).
// Checked on the built LOD0-2 GLBs when present (SKIP when absent) (assets/ is not in git). Run: node tests/dolmabahce-facade.test.mjs
import { readFileSync, existsSync } from 'node:fs';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

/** Triangles per material name of a GLB (JSON chunk only: index accessor counts, Draco or not). */
export function trisByMaterial(buf) {
  const n = buf.readUInt32LE(12);
  const j = JSON.parse(buf.subarray(20, 20 + n).toString('utf8'));
  const t = {};
  for (const m of j.meshes || []) {
    for (const p of m.primitives) {
      const name = p.material != null ? j.materials[p.material].name : '';
      t[name] = (t[name] || 0) + (p.indices != null ? j.accessors[p.indices].count / 3 : 0);
    }
  }
  return t;
}

// palacety_emit (the _ty bay texture) carries every _ty wall: 714 tris at each LOD today. The Selamlık wing (w175516451,
// 32-point outline) adds 64 of them, the Harem wing (w263949137, 62 points) 124: either one back on the plain wall
// drops the count to 650 / 590, so 690 catches each wing on its own (and the old fallback, 526).
const MIN_TY = 690;
let skipped = 0;
for (const [lod, f] of [[0, 'dolmabahce_ty.glb'], [1, 'dolmabahce_ty_lod1.glb'], [2, 'dolmabahce_ty_lod2.glb']]) {
  const glb = new URL(`../assets/ist/landmarks/${f}`, import.meta.url);
  if (!existsSync(glb)) { skipped++; console.log(`SKIP  ${f} not built`); continue; }
  const t = trisByMaterial(readFileSync(glb));
  const ty = Object.entries(t).filter(([k]) => k.endsWith('palacety_emit')).reduce((s, [, v]) => s + v, 0);
  check(`dolmabahce_ty LOD${lod}: _ty bay façade triangles >= ${MIN_TY} (${ty}): both wings windowed`, ty >= MIN_TY, JSON.stringify(t));
}

if (!rows.length) {
  process.exit(0);
}
const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
