// Airport geometry in a form that compresses (tools/assets/airport_pack.mjs → assets/<map>/airports/packs/<icao>.bin, listed
// in packs.json as airports.geo): byte for byte the arrays of <icao>.bin, about 40 % smaller on the line (LTFM 1.83 → 1.12 MB).
// Every array holds, instead of its values, the difference to the value `stride` places back (as integers, also the floats:
// neighbouring vertices share their upper bits), sign folded into the lowest bit, and the bytes of equal weight together.
//
//   u32 magic, u32 bytes of the original, u32 number of arrays, u8 stride per array (0: values as they are), then per array
//   (in the order of meta.arrays) its byte planes, lowest first.
import { drain } from '../core/slices.js';

export const MAGIC = 0x31504147;   // "GAP1"
const SIZE = { f32: 4, u32: 4, u16: 2, i16: 2, u8: 1 };
const lists = Object.values;

/** Bytes the arrays of <icao>.json end at. */
export const arraysEnd = (meta) => lists(meta.arrays).reduce((m, [off, n, t]) => Math.max(m, off + n * SIZE[t]), 0);

/**
 * An airport's layout and its arrays, read by read(init) → { meta, buf }. Of two different releases (one of them still in a cache on the
 * way, just after a deploy) they do not fit: too short is a RangeError, too long is drawn as nonsense. Then both are asked for once more,
 * past the browser's cache. If they still do not fit, the old one is in a cache further away: the error is marked (mixed) for the caller to
 * try again later, like a lost connection.
 */
export async function matched(read) {
  let f = await read();
  if (f.buf.byteLength !== arraysEnd(f.meta)) f = await read({ cache: 'reload' });
  if (f.buf.byteLength !== arraysEnd(f.meta)) throw Object.assign(new Error('layout and arrays of two different releases'), { mixed: true });
  return f;
}

/** The original <icao>.bin. Throws when the pack does not belong to this meta (the caller then takes the original). */
export const unpackArrays = (meta, packed) => drain(unpackSteps(meta, packed));

const STEP = 1 << 16;   // values between two places to stop (İstanbul's field in one go: 17 ms on a laptop)
/** unpackArrays as a generator (src/core/slices.js). */
export function* unpackSteps(meta, packed) {
  const dv = new DataView(packed), arrays = lists(meta.arrays), count = arrays.length;
  const total = arrays.reduce((s, [, n, t]) => s + n * SIZE[t], 0);
  if (dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) < arraysEnd(meta) || dv.getUint32(8, true) !== count
    || packed.byteLength !== 12 + count + total) throw new Error('airport pack does not match its layout');
  const src = new Uint8Array(packed), out = new ArrayBuffer(dv.getUint32(4, true));
  let at = 12 + count;
  for (let i = 0; i < count; i++) {
    const [off, n, t] = arrays[i], size = SIZE[t], stride = src[12 + i];
    // (integers of the array's width; the sums wrap as they did when the differences were taken)
    const a = size === 4 ? new Int32Array(out, off, n) : size === 2 ? new Int16Array(out, off, n) : new Int8Array(out, off, n);
    for (let k = 0; k < n; k++) {
      let z = src[at + k];
      if (size > 1) z |= src[at + n + k] << 8;
      if (size > 2) z |= src[at + 2 * n + k] << 16 | src[at + 3 * n + k] << 24;
      a[k] = stride ? ((z >>> 1) ^ -(z & 1)) + (k >= stride ? a[k - stride] : 0) : z;
      if (k % STEP === STEP - 1) yield;
    }
    at += n * size;
    yield;
  }
  return out;
}

/** The reverse (tools, tests). strides: one per array. */
export function packArrays(meta, bin, strides) {
  const arrays = lists(meta.arrays), total = arrays.reduce((s, [, n, t]) => s + n * SIZE[t], 0);
  const out = new Uint8Array(12 + arrays.length + total), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, bin.byteLength, true); dv.setUint32(8, arrays.length, true);
  let at = 12 + arrays.length;
  arrays.forEach(([off, n, t], i) => {
    const size = SIZE[t], stride = out[12 + i] = strides[i], shift = 32 - 8 * size;
    const a = size === 4 ? new Int32Array(bin, off, n) : size === 2 ? new Int16Array(bin, off, n) : new Int8Array(bin, off, n);
    for (let k = 0; k < n; k++) {
      let z = a[k];
      if (stride) { const d = ((z - (k >= stride ? a[k - stride] : 0)) << shift) >> shift; z = (d << 1) ^ (d >> 31); }
      for (let p = 0; p < size; p++) out[at + p * n + k] = z >>> (8 * p);
    }
    at += n * size;
  });
  return out;
}
