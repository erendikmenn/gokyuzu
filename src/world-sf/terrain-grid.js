// Shared topology for surveyed and streamed terrain. Each tile has a 65 by 65
// grid plus a clockwise skirt. The half grid uses alternate rows and columns.
export const Q = 64, NV = Q + 1;
let _perim = null;
export function perimeter() {
  if (_perim) return _perim;
  const p = [];
  for (let i = 0; i < Q; i++) p.push(i);                          // north edge, eastward
  for (let j = 0; j < Q; j++) p.push(j * NV + Q);                 // east edge, southward
  for (let i = Q; i > 0; i--) p.push(Q * NV + i);                 // south edge, westward
  for (let j = Q; j > 0; j--) p.push(j * NV);                     // west edge, northward
  _perim = p;
  return p;
}
