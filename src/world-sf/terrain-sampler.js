// W1: terrain height / water queries over the streaming quadtree's decoded height tiles (moved out of terrain.js so the
// sim worker's world mirror, src/sim/world-query.js, samples with the same code). No three.js here.
//
// A node: { L, i, j, x0, z0, size, children (4 nodes in (dj, di) order) | null, heights (Uint16Array NS*NS) | null,
// hBase, hScale, wbits (packbits water, NS*NS) }. h = hBase + heights[k] * hScale.

export const Q = 64, NS = 67;   // quads per edge, samples per edge (1 border)

/** Height at (x, z) inside node n: the rendered triangles' surface (diagonal split as terrain.js' shared index). */
export function sampleNode(n, x, z) {
  const d = n.size / Q;
  let fx = (x - n.x0) / d, fz = (z - n.z0) / d;
  fx = Math.min(Math.max(fx, 0), Q); fz = Math.min(Math.max(fz, 0), Q);
  const i = Math.min(Math.floor(fx), Q - 1), j = Math.min(Math.floor(fz), Q - 1);
  const u = fx - i, v = fz - j;
  const h = n.heights, s = (j + 1) * NS + (i + 1), b = n.hBase, k = n.hScale;
  const h00 = b + h[s] * k, h10 = b + h[s + 1] * k, h01 = b + h[s + NS] * k, h11 = b + h[s + NS + 1] * k;
  return v >= u ? h00 + v * (h01 - h00) + u * (h11 - h01) : h00 + u * (h10 - h00) + v * (h11 - h10);
}

/**
 * Queries over the tree under `root` (root square: minimum corner RX, RZ, edge ROOT):
 * { nodeAt(x, z), getHeight(x, z), isWater(x, z) }.
 */
export function createHeightSampler(root, RX, RZ, ROOT) {
  // deepest node whose height data is loaded: identical to the rendered surface near the camera (the rendered cut is
  // the finest data there), and the full-resolution surface wherever finer data is cached or pinned
  // Height data along any root path is a prefix (a tile is requested only below a ready parent, a parent is evicted only
  // after its children, pins cover whole chains), so the answer is the deepest node with heights: the walk may start at
  // the previous answer when it still has heights and contains the point (city placement, trees and draping query
  // thousands of neighbouring points in a row: ~1 step instead of 8-10 from the root).
  let lastNode = null;
  function nodeAt(x, z) {
    if (!root.heights) return null;
    const lx = (x - RX) / ROOT, lz = (z - RZ) / ROOT;
    if (lx < 0 || lz < 0 || lx >= 1 || lz >= 1) return null;
    let n = lastNode;
    if (!n || !n.heights || Math.floor(lx * (1 << n.L)) !== n.i || Math.floor(lz * (1 << n.L)) !== n.j) n = root;
    for (;;) {
      // (terrain-tree.js makes children on demand: where none were made, none has heights)
      const kids = n.splits === undefined ? n.children : n.kids;
      if (!kids) break;
      const s = 1 << (n.L + 1);
      const ci = Math.floor(lx * s) - 2 * n.i, cj = Math.floor(lz * s) - 2 * n.j;
      const c = kids[cj * 2 + ci];
      if (!c || !c.heights) break;
      n = c;
    }
    lastNode = n;
    return n;
  }
  function getHeight(x, z) {
    const n = nodeAt(x, z);
    return n ? sampleNode(n, x, z) : 0;
  }
  function isWater(x, z) {
    const n = nodeAt(x, z);
    if (!n) return true;
    const d = n.size / Q;
    const i = Math.min(Math.max(Math.round((x - n.x0) / d), 0), Q), j = Math.min(Math.max(Math.round((z - n.z0) / d), 0), Q);
    const b = (j + 1) * NS + (i + 1);
    return (n.wbits[b >> 3] >> (7 - (b & 7)) & 1) === 1;
  }
  return { nodeAt, getHeight, isWater };
}

// ---- the sim worker's world mirror (src/sim/world-query.js) --------------------------------------------------------
/** A node's height tile as a message (copies: the tile's own buffer may be released right after). */
export function exportNode(n) {
  return { t: 'tn', L: n.L, i: n.i, j: n.j, hBase: n.hBase, hScale: n.hScale, heights: n.heights.slice(), wbits: n.wbits.slice() };
}
export function dropNode(n) { return { t: 'tn', L: n.L, i: n.i, j: n.j, drop: true }; }

/**
 * The same quadtree rebuilt from exportNode / dropNode messages: nodes are created on first use and changed in place
 * (the sampler's cached last node keeps its identity, as on the page). { apply(msg), getHeight, isWater, nodeAt }.
 */
export function createTreeMirror(RX, RZ, ROOT) {
  const mk = (L, i, j) => { const size = ROOT / (1 << L); return { L, i, j, size, x0: RX + i * size, z0: RZ + j * size, children: null, heights: null, hBase: 0, hScale: 0, wbits: null }; };
  const root = mk(0, 0, 0);
  function node(L, i, j) {
    let n = root;
    for (let l = 1; l <= L; l++) {
      const ci = (i >> (L - l)) - 2 * n.i, cj = (j >> (L - l)) - 2 * n.j;
      if (!n.children) n.children = [mk(l, 2 * n.i, 2 * n.j), mk(l, 2 * n.i + 1, 2 * n.j), mk(l, 2 * n.i, 2 * n.j + 1), mk(l, 2 * n.i + 1, 2 * n.j + 1)];
      n = n.children[cj * 2 + ci];
    }
    return n;
  }
  const sampler = createHeightSampler(root, RX, RZ, ROOT);
  return {
    root, ...sampler,
    apply(m) {
      const n = node(m.L, m.i, m.j);
      if (m.drop) { n.heights = null; n.wbits = null; return; }
      n.hBase = m.hBase; n.hScale = m.hScale; n.heights = m.heights; n.wbits = m.wbits;
    },
  };
}
