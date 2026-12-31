// Is the Windows computer free to measure on? The sensors of side.ps1 (side.jsonl) say how long nobody has touched it, whether the
// screen is locked and whether it is on mains. survey.mjs asks before every page, lib.mjs before every browser. Elsewhere: at once.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** The nearest side.jsonl above this file: the tools lie in bin/ or in a measured version further down. */
const above = (d) => { const f = path.join(d, 'side.jsonl'), up = path.dirname(d); return fs.existsSync(f) || up === d ? f : above(up); };
export const SIDE = process.platform === 'win32' ? above(path.dirname(fileURLToPath(import.meta.url))) : '';
/** The last n readings. */
export const side = (n = 1, file = SIDE) => { try { const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, len = Math.min(size, 1500 * n), b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, size - len); fs.closeSync(fd);
  return b.toString('utf8').split('\n').map((l) => { try { return JSON.parse(l.replace(/^\uFEFF/, '')); } catch { return null; } }).filter(Boolean).slice(-n); } catch { return []; } };
/** Returns once nobody is at the computer, it is unlocked and on mains. */
export async function free(minIdle = 45, file = SIDE) {
  if (!file) return; let told = '';
  for (;;) {
    const s = side(1, file)[0], old = !s || Date.now() - s.t > 30000, why = old ? 'no sensor data' : s.locked ? 'screen locked' : s.mains === false ? 'on battery' : s.idle < minIdle ? 'somebody uses the computer' : '';
    if (!why) return; if (why !== told) { console.log(new Date().toLocaleTimeString('sv'), 'waiting:', why); told = why; } await sleep(5000);
    if (why.startsWith('somebody')) minIdle = 180;
  }
}
