// The terrain quadtree's index as flat arrays, with a node object only where something looks. A whole country has well over
// a hundred thousand tiles and a flight touches a few thousand of them, so nothing here may cost a JS object per tile.
//
//   parseTree(buffer) / treeFromRecords(header, records)   index.bin (both layouts) or index.json -> tree
//   setImageLevels(tree, normal, inset)                    the level the quality presets count an imagery tile as
//   createNodes(tree, make)                                { root, get(key), values() }: node objects on first use
//   highGround(tree, level)                                highest ground of every square of a level (route planning)
//
// index.bin, layout 1: deflated u32 header length, header JSON, 12 bytes per tile (L, i, j, flags, error, bounds).
// Layout 2 ("tree": 2, tools/geo/tr/treeindex.py): breadth first, the four children of a tile side by side in the order of
// their parents, so level and position follow from the order. Columns of one byte per tile: flags (1 children, 2 imagery,
// 4 mixed water, 8 all water), error (sixteenths of an octave above 0.1 m), and the two bytes each of how far the lowest /
// highest point lies above / below the parent's (metres). levelBase: file level of the root (-1: the files kept their
// numbers when the tree grew by a level on top).
import { terrainKey } from './terrain-address.js';

const allocate = (count) => ({
  count, L: new Uint8Array(count), i: new Uint16Array(count), j: new Uint16Array(count), err: new Float32Array(count),
  hmin: new Float32Array(count), hmax: new Float32Array(count), water: new Uint8Array(count), img: new Uint8Array(count),
  parent: new Int32Array(count).fill(-1), first: new Int32Array(count).fill(-1), kids: new Uint8Array(count), rank: new Uint32Array(count),
});

export const errorOf = (code) => (2 ** (code / 16) - 1) / 10;

function finish(header, t) {
  t.header = header;
  t.base = header.levelBase || 0;
  t.imageLevel = Uint8Array.from(t.L);
  return t;
}

/** Inflated index.bin -> tree. */
export function parseTree(buf) {
  const dv = new DataView(buf), length = dv.getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, length)));
  const n = header.nodeCount, start = 4 + length;
  if (header.tree !== 2) {
    const units = header.boundsPerMeter || 10, records = new Array(n);
    for (let k = 0, o = start; k < n; k++, o += 12) {
      const f = dv.getUint8(o + 5);
      records[k] = [dv.getUint8(o), dv.getUint16(o + 1, true), dv.getUint16(o + 3, true), f & 1, dv.getUint16(o + 6, true) / 100,
        dv.getInt16(o + 8, true) / units, dv.getInt16(o + 10, true) / units, (f >> 2) & 3, (f >> 1) & 1];
    }
    return treeFromRecords(header, records);
  }
  if (buf.byteLength !== start + 6 * n) throw new Error('terrain index: wrong length');
  const col = Array.from({ length: 6 }, (_, c) => new Uint8Array(buf, start + c * n, n));
  const [flags, error, minLo, minHi, maxLo, maxHi] = col, t = allocate(n);
  t.hmin[0] = -(minLo[0] | minHi[0] << 8); t.hmax[0] = maxLo[0] | maxHi[0] << 8;
  let next = 1;
  for (let k = 0; k < n; k++) {
    const f = flags[k], p = t.parent[k];
    if (p >= 0) {
      t.hmin[k] = t.hmin[p] + (minLo[k] | minHi[k] << 8);
      t.hmax[k] = t.hmax[p] - (maxLo[k] | maxHi[k] << 8);
    }
    t.err[k] = errorOf(error[k]); t.img[k] = (f >> 1) & 1; t.water[k] = f >> 2;
    if (!(f & 1)) continue;
    t.kids[k] = 1; t.first[k] = next;
    for (let q = 0; q < 4; q++, next++) {
      t.L[next] = t.L[k] + 1; t.i[next] = 2 * t.i[k] + (q & 1); t.j[next] = 2 * t.j[k] + (q >> 1); t.parent[next] = k;
    }
  }
  if (next !== n) throw new Error('terrain index: broken tree');
  return finish(header, t);
}

/** [level, i, j, children, error, hmin, hmax, water, img] per tile in any order (index.json, layout 1) -> tree. */
export function treeFromRecords(header, records) {
  const at = new Map(), perLevel = new Array(24).fill(0), rank = records.map((r) => perLevel[r[0]]++);
  for (let k = 0; k < records.length; k++) at.set(terrainKey(records[k][0], records[k][1], records[k][2]), k);
  const t = allocate(records.length), order = [at.get(terrainKey(0, 0, 0))];
  if (order[0] === undefined) throw new Error('terrain index: no root');
  for (let k = 0; k < order.length; k++) {
    const [L, i, j, kids, err, hmin, hmax, water, img] = records[order[k]];
    t.L[k] = L; t.i[k] = i; t.j[k] = j; t.err[k] = err; t.hmin[k] = hmin; t.hmax[k] = hmax; t.water[k] = water; t.img[k] = img ? 1 : 0;
    t.rank[k] = rank[order[k]]; t.kids[k] = kids ? 1 : 0;
    if (!kids) continue;
    const four = [0, 1, 2, 3].map((q) => at.get(terrainKey(L + 1, 2 * i + (q & 1), 2 * j + (q >> 1))));
    if (four.some((c) => c === undefined)) continue;   // an incomplete group is never refined
    t.first[k] = order.length;
    for (const c of four) { t.parent[order.length] = k; order.push(c); }
  }
  return finish(header, t);
}

// A compact high-resolution survey can go beyond the normal imagery pyramid. Apply the quality reduction relative to its
// own finest texel, only along branches reaching the extra detail. A neighbouring branch keeps its budget.
export function setImageLevels(t, normal, inset) {
  for (let k = 0; k < t.count; k++) {
    if (inset && t.L[k] >= inset.level && t.i[k] >> (t.L[k] - inset.level) === inset.i && t.j[k] >> (t.L[k] - inset.level) === inset.j) {
      t.imageLevel[k] = t.L[k] + normal - (inset.level + inset.imageLevel);
    } else if (t.img[k] && t.L[k] > normal) {
      const extra = t.L[k] - normal;
      for (let p = k; p >= 0 && t.imageLevel[p] > t.L[p] - extra; p = t.parent[p]) t.imageLevel[p] = Math.max(0, t.L[p] - extra);
    }
  }
}

/**
 * Node objects over a tree. make(k) returns the fields of tile k; the node adds `k`, `parent` and `children` (null at a leaf;
 * reading it creates the four objects), `kids` (the children if they exist already, for code that only looks after them) and
 * `splits` (has it children at all? creates none: a flight asks this of every tile it draws and goes below few of them).
 */
export function createNodes(t, make) {
  const known = new Map();
  class TerrainNode {
    constructor(k, parent) {
      this.k = k; this.parent = parent; this.kids = t.first[k] < 0 ? null : undefined;
      Object.assign(this, make(k));
      known.set(terrainKey(t.L[k], t.i[k], t.j[k]), this);
    }
    get splits() { return this.kids !== null; }
    get children() {
      if (this.kids === undefined) this.kids = [0, 1, 2, 3].map((q) => new TerrainNode(t.first[this.k] + q, this));
      return this.kids;
    }
  }
  const root = new TerrainNode(0, null);
  return {
    root,
    get size() { return known.size; },
    values: () => known.values(),
    get(key) {
      const node = known.get(key);
      if (node || !(key >= 0)) return node;
      const L = Math.floor(key / 67108864), i = Math.floor(key / 8192) % 8192, j = key % 8192;
      let n = root;
      for (let l = L - 1; n && l >= 0; l--) n = n.children && n.children[(j >> l & 1) * 2 + (i >> l & 1)];
      return n && n.L === L && n.i === i && n.j === j ? n : undefined;
    },
  };
}

/** Highest ground (m) of every square of `level`, row by row from the north-west: known without loading a tile. */
export function highGround(t, level) {
  const n = 1 << level, out = new Int16Array(n * n).fill(-32768);
  for (let k = 0; k < t.count; k++) {
    const d = t.L[k] - level, h = Math.ceil(t.hmax[k]);
    if (d >= 0) {
      const at = (t.j[k] >> d) * n + (t.i[k] >> d);
      if (h > out[at]) out[at] = h;
    } else if (t.first[k] < 0) {
      const s = 1 << -d;
      for (let j = t.j[k] * s, end = j + s; j < end; j++) out.fill(h, j * n + t.i[k] * s, j * n + (t.i[k] + 1) * s);
    }
  }
  return out;
}
