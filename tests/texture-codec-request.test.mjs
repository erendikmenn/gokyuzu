// A GLB may ask for the codec of one of its images (image.extras.colour, written by blender/common/livery_glb.py --colour):
// tools/assets/textures.mjs follows it for that image only; the others keep the policy's own choice.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let sharp;
try { sharp = createRequire(path.join(root, 'tools/assets/textures.mjs'))('sharp'); } catch { console.log('SKIP texture codec request: tools/assets is not set up'); process.exit(0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codec-'));
try {
  const to = path.join(dir, 'assets/aircraft/x'), jpg = path.join(dir, 'a.jpg');
  fs.mkdirSync(to, { recursive: true });
  await sharp({ create: { width: 256, height: 256, channels: 3, background: '#c02020' } }).jpeg().toFile(jpg);
  const pack = (name, ...more) => execFileSync('python3', [path.join(root, 'blender/common/livery_glb.py'), path.join(to, name), `skin=${jpg}`, ...more]);
  pack('x_livery_plain.glb'); pack('x_livery_small.glb', '--colour', 'etc1s');
  const plan = execFileSync('node', [path.join(root, 'tools/assets/textures.mjs'), '--root', dir, '--dry'], { encoding: 'utf8' });
  const codec = (name) => plan.split(`${name}.glb`)[1]?.match(/256x256→256x256 color (\w+)/)?.[1];
  assert.equal(codec('x_livery_small'), 'etc1s');
  assert.equal(codec('x_livery_plain'), 'auto', 'without a request the quality gate decides');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
console.log('PASS texture codec request');
