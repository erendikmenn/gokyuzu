import * as THREE from 'three';

// Metres in the assigned stand frame. The parked head stays left of the
// fuselage and in front of the wing. Only the moving sleeve belongs to F8.
const side = -17, front = -31, floor = 3.8;

// Intersect all four corners of the tunnel with real, currently resident
// walls. A low shed, a hole between buildings or a distant concourse leaves
// the stand on stairs. This runs on survey replacement, never every frame.
function attachment(stand, walls) {
  const ray = new THREE.Raycaster();
  const hits = [];
  stand.updateWorldMatrix(true, false);
  ray.ray.direction.set(0, 0, -1).transformDirection(stand.matrixWorld);
  ray.far = 58;
  // A city tile keeps its later buildings in child meshes. Do not search
  // recursively: rooftop equipment is a child as well.
  const solid = [];
  for (const wall of walls) {
    wall.updateWorldMatrix(true, true);
    solid.push(wall, ...wall.children.filter(part => part.name === 'world-city-part'));
  }
  const owner = ({ object }) => object.name === 'world-city-part' ? object.parent : object;
  let mesh, near = Infinity, far = 0;
  for (const dx of [-1.4, 1.4]) for (const dy of [.15, 2.7]) {
    ray.ray.origin.set(side + dx, floor + dy, front).applyMatrix4(stand.matrixWorld);
    hits.length = 0;
    ray.intersectObjects(solid, false, hits);
    const first = hits[0];
    if (!first || first.distance < 9 || (mesh && owner(first) !== mesh)) return null;
    near = Math.min(near, first.distance);
    far = Math.max(far, first.distance);
    mesh = owner(first);
  }
  if (far - near > 2.8) return null;
  return { mesh, depth: far + .32 };
}

// One instanced draw per contact stand. All windows, expansion collars,
// the wheeled bogie and the support posts share the same geometry.
function parkedHead(depth) {
  const boxes = [];
  const part = (color, x, y, z, w, h, d) => boxes.push({ color, x, y, z, w, h, d });
  const steel = 0x52616a, shell = 0xe8eeec, glass = 0x334e60, tyre = 0x222832;
  const amber = 0xffb21b, trim = 0x8a9ca5;
  const middle = -depth / 2;
  part(shell, 0, 5.1, middle, 2.74, 2.8, depth);
  part(glass, 0, 5.36, middle, 2.79, 1.26, depth);
  part(trim, 0, 6.58, middle, 2.98, .18, depth);
  part(steel, 0, 3.59, middle, 2.89, .26, depth);
  for (let d = 2; d < depth; d += 2.2) part(shell, 0, 5.36, -d, 2.86, 1.32, .11);
  for (let d = 6.5; d < depth; d += 12) {
    part(trim, 0, 5.1, -d, 3.02, 3.18, .26);
    part(steel, 0, 1.71, -d, .65, 3.66, .65);
    part(trim, 0, .17, -d, 1.6, .56, 1.6);
    part(amber, 0, 1.16, -d, .68, .27, .68);
  }
  part(steel, 0, .48, 0, 3.2, .44, 1.25);
  for (const s of [-1, 1]) {
    part(tyre, s * 1.35, .34, 0, .46, .83, 1.47);
    part(trim, s * 1.06, 2.02, 0, .32, 2.95, .38);
    part(amber, s * 1.06, 1.23, 0, .35, .32, .4);
  }
  part(shell, 0, 5.1, 0, 3.6, 3.2, 3.65);
  part(glass, 0, 5.34, 0, 3.65, 1.22, 3.71);
  part(steel, 0, 3.53, 0, 3.7, .21, 3.76);
  part(trim, 0, 6.73, 0, 3.87, .17, 3.89);
  part(amber, 0, 6.19, 0, 3.68, .16, 3.74);
  for (let i = 0; i < 4; i++) part(i % 2 ? tyre : steel, 1.86 + i * .13, 5.1, 0, .14, 2.73, 2.94);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ roughness: .62, metalness: .21 }), boxes.length);
  head.name = 'gate-fixed-bridge';
  head.castShadow = head.receiveShadow = true;
  head.position.set(side, 0, front);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  boxes.forEach(({ color: c, x, y, z, w, h, d }, i) => {
    head.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
    head.setColorAt(i, color.setHex(c));
  });
  return head;
}

export function gateBridge(strip, gate) {
  if (!gate?.mapped || !gate.label.startsWith('Kapı ')) return null;
  const stand = strip.getObjectByName('world-gate-' + gate.icao);
  const s = Math.sin(gate.heading), c = Math.cos(gate.heading);
  let arm, wall;
  const cab = {
    x: gate.x + c * side - s * front, z: gate.z + s * side + c * front, floor,
    active() {
      if (!arm?.parent || !wall?.parent || !stand.visible) return false;
      for (let p = wall; p; p = p.parent) if (!p.visible) return false;
      return true;
    },
  };
  function clear() {
    if (!arm) return;
    arm.removeFromParent();
    arm.geometry.dispose();
    arm.material.dispose();
    arm.dispose();
    arm = wall = null;
  }
  return {
    get cab() { return cab.active() ? cab : null; },
    connect(walls) {
      if (wall && walls.includes(wall)) return;
      clear();
      if (!walls.length) return;
      const link = attachment(stand, walls);
      if (!link) return;
      wall = link.mesh;
      arm = parkedHead(link.depth);
      stand.add(arm);
    },
    update() { if (arm) arm.visible = cab.active(); },
    dispose: clear,
  };
}
