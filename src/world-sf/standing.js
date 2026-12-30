// What stands still is placed once. three composes the matrix of every node in every frame, hidden ones too, unless matrixAutoUpdate is off: an airport
// (111 nodes around İstanbul, 200 around San Francisco) and the stand-ins of the shader pre-warm (63 and 81) were half of all matrices of the world.
// Airports follow the ground by their vertices and instances (airports_drape.js), never by a node's position. A node that comes later (aircraft on the
// stands, coarser props) is placed by three as usual until its field is frozen again. ?freeze=0: every frame, as before.
export const freezing = (search = typeof location === 'undefined' ? '' : location.search) => new URLSearchParams(search).get('freeze') !== '0';

/** Place everything under `root` now, and no more on its own. */
export function freeze(root, search) {
  root.updateMatrixWorld(true);
  if (freezing(search)) root.traverse((o) => { o.matrixAutoUpdate = false; });
}
