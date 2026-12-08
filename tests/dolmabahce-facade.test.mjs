// Dolmabahçe _ty: the sea façade's wings carry the windowed palace material (a regression put the Selamlık and Harem
// wings, whose _ty eaves fall under 14 m, on the plain 'white' wall: 266 palace triangles instead of 454+).
// Checked on the built LOD0 GLB when present (assets/ is not in git). Run: node tests/dolmabahce-facade.test.mjs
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

const glb = new URL('../assets/ist/landmarks/dolmabahce_ty.glb', import.meta.url);
if (existsSync(glb)) {
  const t = trisByMaterial(readFileSync(glb));
  const palace = Object.entries(t).filter(([k]) => k.includes('palace')).reduce((s, [, v]) => s + v, 0);
  check(`dolmabahce_ty LOD0: palace façade triangles >= 400 (${palace})`, palace >= 400, JSON.stringify(t));
} else {
  check('dolmabahce_ty.glb not built (assets/ absent): skipped', true);
}

const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
