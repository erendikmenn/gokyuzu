// The puff of fuel that escapes when the nozzle leaves the receptacle: a few crossed streaks torn back by the airflow,
// gone in about a second. Two small meshes and one soft texture, made when the first boom connects.
import * as THREE from 'three';
import { uploadContext } from '../core/canvas-upload.js';

function texture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = uploadContext(c);   // (on Windows the card compiled a program of its own for these small gradients: 130 ms, in the frame that called the tanker)
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const t = rnd() ** 1.4, x = 32 + (rnd() - 0.5) * (6 + 44 * t), y = 3 + t * 236, r = 2 + 9 * t;
    const a = 0.62 * (1 - t) ** 1.1, w = g.createRadialGradient(x, y, 0, x, y, r);
    w.addColorStop(0, `rgba(255,255,255,${a})`); w.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = w; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSpray(night) {
  const material = new THREE.MeshBasicMaterial({ map: texture(), color: night ? 0x5d6b78 : 0xf4f8fb, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 });
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);    // from the nozzle straight back (+Z)
  const group = new THREE.Group();
  group.name = 'boom_spray';
  for (const a of [0, Math.PI / 3, Math.PI * 2 / 3]) { const m = new THREE.Mesh(geometry, material); m.rotation.z = a; m.renderOrder = 4; group.add(m); }
  group.visible = false;
  return {
    object: group,
    /** k: 1 at the disconnect, 0 when it is gone; tip in the rig frame. */
    update(k, tip) {
      group.visible = k > 0.01;
      if (!group.visible) return;
      const age = 1 - k;
      group.position.copy(tip);
      group.position.z += age * age * 7;
      group.scale.set(0.7 + age * 2.6, 0.7 + age * 2.6, 2.5 + age * 9);
      material.opacity = Math.min(1, k * 1.5) * 0.85;
    },
    dispose() { group.removeFromParent(); geometry.dispose(); material.map.dispose(); material.dispose(); },
  };
}
