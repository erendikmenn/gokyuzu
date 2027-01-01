import * as THREE from 'three';
import { paintMap } from './airfield-material.js';
import { drain } from '../../core/slices.js';
import { tr } from '../../i18n/index.js';

function board(gate) {
  return paintMap(512, 192, c => {
    c.fillStyle = '#101920';
    c.fillRect(0, 0, 512, 192);
    c.fillStyle = '#ffce31';
    c.fillRect(7, 7, 498, 178);
    c.fillStyle = '#101920';
    c.fillRect(13, 13, 486, 166);
    c.fillStyle = '#ffce31';
    c.fillRect(13, 13, 139, 166);
    c.font = '900 144px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText(gate.id, 325, 148, 316);
    c.fillStyle = '#101920';
    c.font = 'bold 37px Arial, sans-serif';
    c.fillText(gate.icao, 82, 160, 119);
    c.fillRect(74, 39, 16, 73);
    for (const s of [-1, 1]) {
      c.save();
      c.translate(82, 35);
      c.rotate(s * Math.PI / 4);
      c.fillRect(-8, -6, 16, 54);
      c.restore();
    }
  });
}

function guidancePaint(gate, base = false, native = false) {
  // The stand frame is centred on the aircraft. These three permanent
  // nose bars follow its contacts, including before any service request.
  const reach = gate.link ? 132 : 65;
  const width = base ? 256 : 512;
  const map = paintMap(width, 2 * width, c => {
    c.scale(width / 88, 2 * width / (reach + 48));
    c.translate(44, 48);
    if (base) {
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
    }
    if (base) return;
    // Do not paint a second set of equipment limits over native markings.
    if (!native) {
      c.fillStyle = '#b7372d';
      for (const s of [-1, 1]) {
        c.fillRect(s * 37.5 - .16, -36, .32, 74);
        c.fillRect(s * 37.5 - (s > 0 ? 8 : 0), 38, 8, .32);
      }
      c.fillRect(-37.5, -36, 75, .32);
    }
    const nose = Math.hypot(gate.stop.x - gate.x, gate.stop.z - gate.z);
    c.fillStyle = '#27251f';
    c.fillRect(-.34, -nose, .68, reach + nose);
    c.fillStyle = '#ffd034';
    c.fillRect(-.19, -nose, .38, reach + nose);
    c.font = 'bold 1.55px Arial, sans-serif';
    c.textAlign = 'center';
    for (const [type, d] of [['A350', nose], ['B737', 13.85], ['A320', 11.4]]) {
      c.fillStyle = '#27251f';
      c.fillRect(-3.3, -d - .34, 6.6, .68);
      c.fillRect(-8.7, -d - .94, 5.6, 1.88);
      c.fillStyle = '#ffcf27';
      c.fillRect(-3.15, -d - .18, 6.3, .36);
      c.fillText(type, -5.9, -d + .51, 5);
    }
    for (const z of [11, 26, 41]) {
      for (const s of [-1, 1]) {
        c.save();
        c.translate(0, z);
        c.rotate(-s * .78);
        c.fillRect(-.18, 0, .36, 2.2);
        c.restore();
      }
    }
    c.fillStyle = '#172029';
    c.fillRect(-3.6, 45, 7.2, 3.5);
    c.fillStyle = '#ffcf27';
    c.font = 'bold 2.4px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText(tr(gate.label), 0, 47.55, 6.56);
  });
  const material = new THREE.MeshStandardMaterial({ map, alphaTest: .42, roughness: .87 });
  const paint = new THREE.Mesh(new THREE.PlaneGeometry(88, reach + 48, native ? 10 : 1, native ? 14 : 1).rotateX(-Math.PI / 2), material);
  paint.receiveShadow = true;
  // Real apron and taxi meshes cover the provisional pad. Only the
  // painted markings remain above the surveyed pavement.
  paint.renderOrder = base ? 3.5 : 6;
  paint.position.set(0, base ? -.095 : -.018, (reach - 48) / 2);
  paint.name = base ? 'gate-underlay' : 'gate-lead-in';
  return paint;
}

// On a sloping native apron, follow the same height samples as the pavement
// and give the sign a footing at the posts, not under the aircraft.
function drape(paint, sign, support, gate, height) {
  const c = Math.cos(gate.heading), s = Math.sin(gate.heading);
  const dy = (x, z) => height(gate.x + c * x - s * z, gate.z + s * x + c * z) - gate.elevation;
  const pos = paint.geometry.attributes.position;
  let changed = false;
  for (let i = 0; i < pos.count; i++) {
    const y = dy(pos.getX(i), pos.getZ(i) + paint.position.z);
    if (Math.abs(y - pos.getY(i)) < .01) continue;
    pos.setY(i, y);
    changed = true;
  }
  if (changed) {
    pos.needsUpdate = true;
    paint.geometry.boundingSphere = null;
  }
  support.position.y = dy(0, -42.2) - .16;
  sign.position.y = 8.1 + support.position.y;
}

// The physical board stays in place at taxi distance. The high locator
// augments it only on the way in.
export function installGateSign(...args) { return drain(gateSignSteps(...args)); }
export function* gateSignSteps(strip, gate, detailed = false, native = false) {
  const root = new THREE.Group();
  root.name = 'world-gate-' + gate.icao;
  root.position.set(gate.x - strip.position.x, 0, gate.z - strip.position.z);
  root.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), -strip.rotation.y);
  root.rotation.y = -gate.heading - strip.rotation.y;
  strip.add(root);
  const map = board(gate);
  yield;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.025),
    new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false }));
  sign.name = gate.label;
  sign.position.set(0, 8.1, -42);
  const support = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ roughness: .68 }), 11);
  support.name = 'gate-sign-support';
  const mat = new THREE.Matrix4(), tint = new THREE.Color();
  let i = 0;
  function part(color, x, y, w, h, d) {
    support.setMatrixAt(i, mat.makeScale(w, h, d).setPosition(x, y, -42.2));
    support.setColorAt(i++, tint.setHex(color));
  }
  part(0x28323a, 0, 8.1, 5.58, 2.2, .36);
  for (const x of [-1.7, 1.7]) {
    part(0x3e4851, x, 3.5, .24, 7.34, .24);
    part(0x8c9293, x, .18, .71, .68, .71);
    for (let j = 0; j < 3; j++) part(0xffbe16, x, .7 + j * .44, .27, .22, .27);
  }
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
  const paint = guidancePaint(gate, false, native);
  yield;
  root.add(paint, support, sign, locator);
  let ticks = 0, base = Infinity;
  return (p, height) => {
    const dx = p.x - gate.x, dz = p.z - gate.z, d = Math.hypot(dx, dz);
    root.visible = d < 3300;
    // The permanent sign stays at the stand. Retire only its inbound
    // guidance arrow when towing out, including after a manual handoff.
    if (d >= 3200) gate.departing = false;
    locator.visible = !gate.departing && d > 160 && d < 3200;
    if (native && height && d < 750 && (Math.abs(base - gate.elevation) > .04 || ++ticks % 30 === 0)) {
      base = gate.elevation;
      drape(paint, sign, support, gate, height);
    }
    if (!locator.visible) return;
    const s = THREE.MathUtils.clamp(d / 193, .85, 13);
    locator.scale.setScalar(s * 1.6);
    locator.rotation.y = gate.heading + Math.atan2(dx, dz);
    locator.position.y = 14 + 3 * s;
  };
}
