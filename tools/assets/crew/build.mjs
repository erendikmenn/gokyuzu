#!/usr/bin/env node
// Writes the crew library for the Blender builds: blender/common/crew_kit.glb (tracked: those builds run without Node).
//   node tools/assets/crew/build.mjs [out.glb]
// Nodes, each at the origin of its own frame (hand.mjs, cloth.mjs), side L or R:
//   hand_<look>_<grip>_<side> with the empties wrist_… and elbow_<look>_<grip>_<side> (0.27 m along the way the cuff points)
//   sleeve_ · upper_ · thigh_ · shin_ · boot_<look>_<side>, the boot with the empty ankle_<look>_<side>
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Airframe } from '../lib/airframe.mjs';
import { readGlb, writeFileAtomic, writeGlb } from '../lib/glb.mjs';
import { ANKLE, LENGTH, LIBRARY, LOOKS, crewMaterial, parts, whole } from './kit.mjs';
import { hand } from './hand.mjs';

export async function library() {
  const a = new Airframe('crew');
  crewMaterial(a);
  const put = (node, g, colour) => a.add(node, 'crew', (p, i) => colour[i], g);
  for (const [name, grips] of Object.entries(LIBRARY)) {
    const look = LOOKS[name];
    for (const [tag, side] of [['L', -1], ['R', 1]]) {
      for (const grip of grips) {
        const h = await hand(grip, { side, paint: look.hand }), node = a.node(`hand_${name}_${grip}_${tag}`);
        put(node, h.geometry, h.colour);
        a.node(`wrist_${name}_${grip}_${tag}`, h.wrist, node);
        a.node(`elbow_${name}_${grip}_${tag}`, h.wrist.map((v, k) => v + LENGTH.sleeve * h.elbow[k]), node);
      }
      for (const [kind, make] of Object.entries(parts)) {
        const node = a.node(`${kind}_${name}_${tag}`);
        put(node, ...whole(await make(look, { side, length: LENGTH[kind] })));
        if (kind === 'boot') a.node(`ankle_${name}_${tag}`, ANKLE, node);
      }
    }
  }
  return a;
}

/** Fingerprint of the sources, kept in the file: tests/crew-kit.test.mjs tells when the library has to be written again. */
export function stamp() {
  const h = createHash('sha256');
  for (const f of ['surface', 'hand', 'cloth', 'kit']) h.update(fs.readFileSync(new URL(f + '.mjs', import.meta.url)));
  return h.digest('hex').slice(0, 12);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../blender/common/crew_kit.glb'));
  const { triangles } = await (await library()).save(out), glb = readGlb(fs.readFileSync(out));
  glb.json.asset.extras = { crewKit: stamp() };
  const file = writeGlb(glb.json, glb.bin);
  writeFileAtomic(out, file);
  console.log(`${out}: ${triangles} triangles, ${file.length} bytes`);
}
