// Metres throughout. Group origin = first recorded end, -Z along the strip.
import * as THREE from 'three';
import { fieldMaterial, grainMap } from './airfield-material.js';
import { groundMap, layoutFor } from './airfield-ground.js';
import { airfieldLights } from './airfield-lights.js';
import { pavement } from './airfield-pavement.js';

export function runwaySurface(strip) {
  const { width, length, margin, extension } = strip;
  const root = new THREE.Group();
  root.position.y = strip.elevation;
  root.rotation.y = -strip.heading;
  const plan = layoutFor(strip), grain = strip.grain ?? grainMap(strip);

  function plane(w, l, y, map, layout) {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2),
      fieldMaterial(map, grain, w, l, layout));
    surface.position.set(0, y, -length / 2);
    // Both floors must contribute before the feathered verge, including
    // the route relief (order 2). Pavement always wins at equal depth.
    surface.renderOrder = y < 0 ? 3 : 5;
    surface.receiveShadow = true;
    root.add(surface);
  }

  plane(width + 2 * margin, length + 2 * extension, -.08, groundMap(strip, plan), plan);
  plane(width, length, 0, pavement(strip, plan));

  root.add(airfieldLights(strip, plan));
  return root;
}
