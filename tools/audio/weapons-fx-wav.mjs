// The weapon effects' sounds as WAV files, as they are heard 50 m, 1 km and 5 km away and in the cockpit (src/weapons/fx/sound.js through
// an OfflineAudioContext in Chromium), with their figures: peak, clipped samples, when it arrives, how long the event lasts (90 % of
// its energy), the strongest third-octave band and the frequency under which 90 % of the energy lies.
//   node tools/audio/weapons-fx-wav.mjs [--base http://localhost:5173/] [--out renders/weapons/fx]
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('--base', 'http://localhost:5173/'), out = arg('--out', 'renders/weapons/fx'), RATE = 48000;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(), page = await browser.newPage();
await page.goto(new URL('dev/weapons-fx.html?t=0&play=rack', base).href); await page.waitForFunction(() => window.ready);
/** One piece at a distance; loops sound for two seconds. */
const render = (piece, far, inside) => page.evaluate(async ([piece, far, inside, RATE]) => {
  const { createFxSound } = await import('/src/weapons/fx/sound.js'), late = far / 343, c = new OfflineAudioContext(1, Math.ceil(RATE * (late + 6)), RATE), s = createFxSound({ context: c, out: c.destination }); await s.ready;
  const e = new Float32Array(16); e[0] = e[5] = e[10] = e[15] = 1; const cam = { matrixWorld: { elements: e } }; s.update(cam, null, inside, 0);
  const p = { x: 0, y: 0, z: -far }, v = { x: 0, y: 0, z: 0 };
  const h = piece === 'explosion' || piece === 'clunk' ? null : s[piece](); if (h) h.move(p, v, 1); else s[piece](p, 1);
  // sixty times a second, as in the game: the player times nothing in advance
  for (let i = 1; i / 60 < late + 5.9; i++) c.suspend(i / 60).then(() => { if (i <= 120) h?.move(p, v, 1); else if (i === 121) h?.end(); s.update(cam, null, inside, 1 / 60); return c.resume(); });
  const x = (await c.startRendering()).getChannelData(0); let b = ''; const u = new Uint8Array(x.buffer); for (let i = 0; i < u.length; i += 32768) b += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(b);
}, [piece, far, inside, RATE]).then((b) => { const u = Buffer.from(b, 'base64'); return new Float32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.length)); });
function wav(x) {
  const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2); return b;
}
function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let L = 2; L <= n; L <<= 1) for (let i = 0, w = -2 * Math.PI / L; i < n; i += L) for (let k = 0; k < L / 2; k++) { const c = Math.cos(w * k), s = Math.sin(w * k), a = i + k, b = a + L / 2, r = re[b] * c - im[b] * s, m = re[b] * s + im[b] * c; re[b] = re[a] - r; im[b] = im[a] - m; re[a] += r; im[a] += m; }
}
function figures(x) {
  let peak = 0, clipped = 0, from = -1, sum = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); peak = Math.max(peak, a); if (a >= 0.999) clipped++; sum += a * a; } for (let i = 0; i < x.length && from < 0; i++) if (Math.abs(x[i]) > peak * 0.02) from = i;
  let e = 0, a = 0, b = 0; for (let i = 0; i < x.length; i++) { e += x[i] * x[i]; if (!a && e > sum * 0.05) a = i; if (!b && e > sum * 0.95) b = i; }
  let n = 1; while (n < x.length) n <<= 1; const re = new Float64Array(n), im = new Float64Array(n); re.set(x); fft(re, im);
  const hz = RATE / n, P = (i) => re[i] * re[i] + im[i] * im[i]; let all = 0, run = 0, under = 0; for (let i = 1; i < n / 2; i++) all += P(i); for (let i = 1; i < n / 2 && !under; i++) if ((run += P(i)) > all * 0.9) under = i * hz;
  let band = 0, most = 0; for (let f = 10; f < 16000; f *= Math.cbrt(2)) { let p = 0; for (let i = Math.ceil(f * 0.891 / hz); i < f * 1.122 / hz; i++) p += P(i); if (p > most) { most = p; band = f; } }
  return { peak: 20 * Math.log10(peak), clipped, from: from / RATE, lasts: (b - a) / RATE, band, under };
}
console.log('piece        where     peak dB  clipped  arrives s  90 % in s  strongest band Hz  90 % under Hz');
for (const piece of ['explosion', 'motor', 'cannon', 'clunk']) for (const [name, far, inside] of piece === 'clunk' ? [['5m', 5, false], ['cockpit', 5, true]] : [['50m', 50, false], ['1km', 1000, false], ['5km', 5000, false], ['cockpit', 50, true]]) {
  const x = await render(piece, far, inside), F = figures(x); writeFileSync(join(out, `${piece}-${name}.wav`), wav(x));
  console.log(piece.padEnd(12), name.padEnd(8), F.peak.toFixed(1).padStart(7), String(F.clipped).padStart(8), F.from.toFixed(2).padStart(10), F.lasts.toFixed(2).padStart(10), F.band.toFixed(0).padStart(18), F.under.toFixed(0).padStart(14));
}
await browser.close();
