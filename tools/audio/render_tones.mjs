// Writes the cockpit's own tones (src/audio/combat-tones.js) as WAV files, to listen to and to measure:
//   node tools/audio/render_tones.mjs <folder> [name …]
import { mkdirSync, writeFileSync } from 'node:fs';
import { COMBAT_TONES, combatSamples } from '../../src/audio/combat-tones.js';
const [dir, ...names] = process.argv.slice(2), rate = 48000;
if (!dir) { console.error('node tools/audio/render_tones.mjs <folder> [name …]'); process.exit(1); }
mkdirSync(dir, { recursive: true });
for (const name of names.length ? names : Object.keys(COMBAT_TONES)) {
  let x = combatSamples(name, rate);
  if (COMBAT_TONES[name].loop) { const y = new Float32Array(x.length * 2); y.set(x); y.set(x, x.length); x = y; }      // (twice: the seam is heard)
  const b = Buffer.alloc(44 + 2 * x.length);
  b.write('RIFF'); b.writeUInt32LE(36 + 2 * x.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(2 * rate, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * x.length, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 2.4 * 32767))), 44 + 2 * i));
  writeFileSync(`${dir}/${name}.wav`, b); console.log(name, (x.length / rate).toFixed(2), 's');
}
