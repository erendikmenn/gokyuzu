import * as THREE from 'three';
import { paintMap } from './airfield-material.js';

function board(gate) {
  return paintMap(512, 192, c => {
    c.fillStyle = '#101920';
    c.fillRect(0, 0, 512, 192);
    c.fillStyle = '#ffce31';
    c.fillRect(7, 7, 498, 178);
    c.fillStyle = '#101920';
    c.fillRect(13, 13, 486, 166);
    c.fillStyle = '#ffce31';
    c.font = '900 122px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText(gate.label, 256, 136, 445);
  });
}

function guidancePaint(gate, base = false) {
  // World metres on the pad, -Z towards the terminal. Keep the nose bar
  // separate: docking assistance supplies its own aircraft-specific stop.
  const reach = gate.link ? 132 : 65;
  const width = base ? 256 : 512;
  const map = paintMap(width, 2 * width, c => {
    c.scale(width / 88, 2 * width / (reach + 48));
    c.translate(44, 48);
    if (base && gate.mapped) {
      c.fillStyle = '#999990';
      c.fillRect(-35, -32, 70, 70);
      c.fillRect(-12, 38, 24, 27);
    } else if (base) {
      c.fillStyle = '#827f77';
      c.fillRect(-44, -48, 88, 104);
      for (let x = -44; x < 44; x += 8) for (let z = -48; z < 56; z += 8) {
        c.fillStyle = (x * 7 + z * 3) % 5 ? '#a7a59d' : '#9f9d95';
        c.fillRect(x, z, 7.86, 7.86);
      }
      c.fillStyle = '#55595b';
      c.fillRect(-14, 56, 28, reach - 56);
      c.fillStyle = '#edb836';
      for (const s of [-1, 1]) c.fillRect(s * 12, 56, .3, reach - 56);
      c.fillStyle = '#b63731';
      for (const s of [-1, 1]) c.fillRect(s * 40, -39, .45, 79);
      c.fillRect(-40, -39, 80, .45);
    }
    if (base) return;
    c.fillStyle = '#27251f';
    c.fillRect(-.64, -25, 1.28, reach + 25);
    c.fillStyle = '#ffd034';
    c.fillRect(-.33, -25, .66, reach + 25);
    for (const z of [11, 26, 41]) {
      for (const s of [-1, 1]) {
        c.save();
        c.translate(0, z);
        c.rotate(-s * .78);
        c.fillRect(-.27, 0, .54, 3.5);
        c.restore();
      }
    }
    c.fillStyle = '#172029';
    c.fillRect(-7, 46, 14, 6.8);
    c.fillStyle = '#ffcf27';
    c.font = 'bold 5px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText(gate.label, 0, 51, 13);
  });
  const material = new THREE.MeshStandardMaterial({ map, alphaTest: .42, roughness: .87 });
  const paint = new THREE.Mesh(new THREE.PlaneGeometry(88, reach + 48).rotateX(-Math.PI / 2), material);
  paint.receiveShadow = true;
  // Real apron and taxi meshes always cover the provisional pad. Keep
  // only the thin gameplay lead-in and text above surveyed pavement.
  paint.renderOrder = base ? 3.5 : 6;
  paint.position.set(0, base ? -.095 : -.018, (reach - 48) / 2);
  paint.name = base ? 'gate-underlay' : 'gate-lead-in';
  return paint;
}

// A field-local fixture, attached to the first strip for the same lifetime,
// plus a camera-facing locator that yields to the physical sign up close.
export function installGateSign(strip, gate, detailed = false) {
  const root = new THREE.Group();
  root.name = 'world-gate-' + gate.icao;
  root.position.set(gate.x - strip.position.x, 0, gate.z - strip.position.z);
  root.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), -strip.rotation.y);
  root.rotation.y = -gate.heading - strip.rotation.y;
  strip.add(root);
  const map = board(gate);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 3.6),
    new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false }));
  sign.name = gate.label;
  sign.position.set(0, 8.1, -42);
  const support = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ color: 0x30353b, roughness: .68 }), 3);
  const mat = new THREE.Matrix4();
  support.setMatrixAt(0, mat.makeScale(9.85, 3.85, .38).setPosition(0, 8.1, -42.21));
  for (let i = 1; i <= 2; i++) support.setMatrixAt(i, mat.makeScale(.32, 6.8, .32).setPosition(i === 1 ? -3 : 3, 3, -42.2));
  support.castShadow = true;
  const locator = new THREE.Group();
  locator.name = 'gate-locator';
  const plate = sign.clone();
  plate.position.set(0, 3.5, 0);
  const arrow = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',
    new THREE.Float32BufferAttribute([-1.4, 1.4, 0, 0, 0, 0, 1.4, 1.4, 0], 3)),
    new THREE.MeshBasicMaterial({ color: 0xffce31, toneMapped: false, fog: false }));
  locator.add(plate, arrow);
  if (!detailed) root.add(guidancePaint(gate, true));
  root.add(guidancePaint(gate), support, sign, locator);
  return p => {
    const dx = p.x - gate.x, dz = p.z - gate.z, d = Math.hypot(dx, dz);
    root.visible = d < 3300;
    locator.visible = d > 160 && d < 3200;
    sign.visible = support.visible = !locator.visible;
    if (!locator.visible) return;
    const s = THREE.MathUtils.clamp(d / 193, .85, 13);
    locator.scale.setScalar(s);
    locator.rotation.y = gate.heading + Math.atan2(dx, dz);
    locator.position.y = 14 + 3 * s;
  };
}
