// Release check of the night light map pair (docs/visual/gece.md "ground"), used by build_dist.mjs: the files as they
// are in the built dist, against the loader's contract (src/world-sf/night_pair.js), the PNG fully decoded.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { nightPairError } from '../../src/world-sf/night_pair.js';

/** '' when dist/assets/<map>/terrain/night_lights.{png,json} are regular files the game loader takes, else why not. */
export function nightDistError(dist, m) {
  const rel = `assets/${m}/terrain/night_lights`;
  try {
    const have = ['.png', '.json'].filter((e) => { try { return fs.lstatSync(path.join(dist, rel + e)).isFile(); } catch { return false; } });
    if (have.length !== 2) return `${rel}.png + .json: ${have.length ? 'only ' + have.join(' ') : 'missing'} in the build (regular files in assets/; GEO_REGION=${m} python tools/geo/night_lights.py <osm.pbf>)`;
    const meta = JSON.parse(fs.readFileSync(path.join(dist, rel + '.json'), 'utf8'));
    const png = fs.readFileSync(path.join(dist, rel + '.png'));
    const { w, h } = decodePngSize(png);
    const bad = nightPairError(meta, w, h);
    return bad ? `${rel}: ${bad}` : '';
  } catch (e) {
    return `${rel}: ${e.message}`;
  }
}
/**
 * Width / height of the PNG after checking every chunk's CRC and IHDR's methods, inflating all its image data and
 * checking every row's filter type (throws when it does not decode). The contract (src/world-sf/night_pair.js): 8-bit, non-interlaced, grey / grey+alpha / RGB / RGBA.
 */
const CRC_T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function decodePngSize(buf) {
  const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG');
  let off = 8, w = 0, h = 0, ch = 0, depth = 0, interlace = 0, seenPlte = false;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('latin1', off + 4, off + 8);
    if (off + 12 + len > buf.length) throw new Error('truncated PNG');
    const data = buf.subarray(off + 8, off + 8 + len);
    if (crc32(buf.subarray(off + 4, off + 8 + len)) !== buf.readUInt32BE(off + 8 + len)) throw new Error(`PNG ${type} chunk: bad CRC`);
    if (type === 'IHDR') {
      if (off !== 8 || len !== 13) throw new Error('PNG: IHDR is not the first 13-byte chunk');
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[data[9]] || 0; interlace = data[12];
      if (data[10] !== 0 || data[11] !== 0) throw new Error(`PNG: compression ${data[10]} / filter method ${data[11]} (must be 0 / 0)`);
    }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    // (PLTE is allowed in RGB / RGBA as a suggested palette (the indexed type itself is refused below); any other
    // unknown critical chunk (upper-case first letter) means a decoder must refuse the file)
    else if (type === 'PLTE') {
      if (ch !== 3 && ch !== 4) throw new Error('PNG: PLTE in a grey image');
      if (seenPlte || idat.length) throw new Error('PNG: PLTE repeated or after IDAT');
      if (len % 3 || len < 3 || len > 768) throw new Error(`PNG: PLTE of ${len} B (1..256 RGB entries)`);
      seenPlte = true;
    }
    // (tRNS makes an RGB / grey image transparent: the game's half-size decode is only for opaque images)
    else if (type === 'tRNS') throw new Error('PNG: tRNS (transparency) not supported');
    else if (type.charCodeAt(0) >= 65 && type.charCodeAt(0) <= 90) throw new Error(`PNG: critical chunk ${type} not supported`);
    off += 12 + len;
  }
  if (!w || !h || depth !== 8 || !ch || interlace) throw new Error(`unsupported PNG (${w}x${h}, depth ${depth}, channels ${ch}, interlace ${interlace})`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = 1 + w * ch;
  if (raw.length !== h * stride) throw new Error(`PNG data ${raw.length} B, expected ${h * stride}`);
  for (let y = 0; y < h; y++) if (raw[y * stride] > 4) throw new Error(`PNG row ${y}: filter type ${raw[y * stride]}`);
  return { w, h };
}
