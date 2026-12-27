// Metres throughout. Group origin = first recorded end, -Z along the strip.
import * as THREE from 'three';
import { fieldMaterial, grainMap } from './airfield-material.js';
import { groundMap, layoutFor } from './airfield-ground.js';
import { pavement } from './airfield-pavement.js';

export function runwaySurface(strip) {
  const { width, length, margin, extension } = strip;
  const root = new THREE.Group();
  root.position.y = strip.elevation;
  root.rotation.y = -strip.heading;
  const plan = layoutFor(strip), grain = grainMap(strip);

  function plane(w, l, y, map, layout) {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2),
      fieldMaterial(map, grain, w, l, layout));
    surface.position.set(0, y, -length / 2);
    if (y < 0) surface.renderOrder = -1;
    surface.receiveShadow = true;
    root.add(surface);
  }

  plane(width + 2 * margin, length + 2 * extension, -.08, groundMap(strip, plan), plan);
  plane(width, length, 0, pavement(strip, plan));

  // Edge, threshold and short approach lights share one draw.
  const lamps = [], n = Math.ceil(length / 60);
  for (const side of [-1, 1]) {
    for (let i = 1; i < n; i++) lamps.push([side * (width / 2 + 1), -length * i / n, 0xfff4d6]);
    for (let i = 1; i <= 8; i++) {
      lamps.push([side * width * i / 16, 0, 0x51ffac], [side * width * i / 16, -length, 0xff3921]);
    }
    for (let i = 1; i <= 9; i++) lamps.push([side * 1.5, 30 * i, 0xfff2d1]);
  }
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .45, .7),
    new THREE.MeshBasicMaterial({ toneMapped: false }), lamps.length);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  lamps.forEach(([x, z, rgb], i) => {
    lights.setMatrixAt(i, matrix.makeTranslation(x, .16, z));
    lights.setColorAt(i, color.setHex(rgb));
  });
  root.add(lights);
  return root;
}
