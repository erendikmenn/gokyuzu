// Height data, colour tiles and the navigation chart share the same tree.
// Reserve 12 bits per coordinate. The regional L11 extends past i or j = 1023.
export const terrainKey = (L, i, j) => (L * 4096 + i) * 4096 + j;

/** An inset is an existing terrain tree whose root is a node of the regional tree.
 * Its coordinates change for streaming and physics, its URLs and HTTP cache do not. */
export function insetTile(inset, L, i, j) {
  if (!inset || L < inset.level) return null;
  const l = L - inset.level;
  if ((i >> l) !== inset.i || (j >> l) !== inset.j) return null;
  return { L: l, i: i - (inset.i << l), j: j - (inset.j << l), base: inset.base };
}

export function imageryUrl(base, n) {
  const t = n.inset || n;
  return (t.base || base) + 'img/' + t.L + '/' + t.i + '_' + t.j + '.webp';
}

// A compact high-resolution survey can go beyond the normal imagery pyramid.
// Apply the quality reduction relative to its own finest texel, only along
// branches reaching the extra detail. A neighbouring branch keeps its budget.
// Run once after the parent links are set. Children may arrive in any order.
export function setImageLevels(nodes, normal, inset) {
  for (const n of nodes.values()) {
    if (n.inset) {
      n.imageLevel = n.L + normal - (inset.level + inset.imageLevel);
    } else if (n.img && n.L > normal) {
      const extra = n.L - normal;
      for (let p = n; p && p.imageLevel > p.L - extra; p = p.parent) p.imageLevel = Math.max(0, p.L - extra);
    }
  }
}
