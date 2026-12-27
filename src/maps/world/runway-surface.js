import { uploadContext } from '../../core/canvas-upload.js';
// Metres throughout. Group origin = first recorded end, -Z along the strip.
// Bake the paint into the pavement so it cannot flicker on short final.
import * as THREE from 'three';

function texture(w, h, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(uploadContext(canvas));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function pavement({ width, length, ends }) {
  return texture(512, 4096, c => {
    c.translate(256, 4096);
    c.scale(512 / width, 4096 / length);
    c.fillStyle = '#535961';
    c.fillRect(-width / 2, -length, width, length);
    for (let i = 0; i < 24; i++) {
      c.fillStyle = i % 3 ? '#ffffff04' : '#1619200a';
      c.fillRect(width * (i / 24 - .5), -length, width / 24, length);
    }
    for (let d = 0; d < length; d += 15) {
      c.fillStyle = '#16192030';
      c.fillRect(-width / 2, -d, width, .28);
    }
    const white = '#f4f3e9';
    c.fillStyle = white;
    for (const sign of [-1, 1]) c.fillRect(sign * (width / 2 - 1) - .45, -length, .9, length);
    for (let d = 110; d <= length - 140; d += 60) c.fillRect(-.45, -d - 30, .9, 30);
    for (const [i, end] of ends.entries()) {
      c.save();
      if (i) { c.translate(0, -length); c.rotate(Math.PI); }
      c.fillStyle = white;
      c.fillRect(-width / 2, -2, width, 2);
      for (const side of [-1, 1]) {
        const n = width >= 55 ? 8 : 6;
        for (let k = 0; k < n; k++) c.fillRect(side * (2.5 + 3 * k) - .9, -36, 1.8, 30);
        c.fillRect(side * 12 - 3, -323, 6, 46);
        for (const d of [150, 450, 600, 750]) {
          for (let j = 0; j < (d < 600 ? 2 : 1); j++) c.fillRect(side * (10 + j * 2.4) - .8, -d - 12, 1.6, 24);
        }
        // Fixed tyre tracks near the touchdown zone, with no random state.
        c.fillStyle = '#14151a0d';
        for (let j = 0; j < 64; j++) {
          c.fillRect(side * (2 + (j * 17 % 37) * .12), -720 + j * 31 % 360, .45, 70 + j * 19 % 120);
        }
        c.fillStyle = white;
      }
      c.scale(1, 2.6);
      c.textAlign = 'center';
      c.font = '900 10px sans-serif';
      c.fillText(end.ident, 0, -22, 23);
      c.restore();
    }
  });
}

export function runwaySurface(strip) {
  const { width, length, margin, extension } = strip;
  const root = new THREE.Group();
  root.position.y = strip.elevation;
  root.rotation.y = -strip.heading;

  function plane(w, l, y, map) {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map, roughness: .96 }));
    surface.position.set(0, y, -length / 2);
    // Grass sits 8 cm below the pavement, below depth precision on final.
    // Paint it as a background under the runway, lamps and aircraft.
    if (y < 0) { surface.renderOrder = -1; surface.material.depthWrite = false; }
    surface.receiveShadow = true;
    root.add(surface);
  }

  const grass = texture(256, 256, c => {
    c.fillStyle = '#758556';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#cad88c16';
    for (let y = 0; y < 256; y += 64) c.fillRect(0, y, 256, 32);
    for (let i = 0; i < 3600; i++) {
      c.fillStyle = i % 2 ? '#27353126' : '#caba822e';
      c.fillRect((i * 157) % 256, Math.floor(i * 133.37) % 256, 2, 2);
    }
  });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
  grass.repeat.set((width + 2 * margin) / 96, (length + 2 * extension) / 96);
  plane(width + 2 * margin, length + 2 * extension, -.08, grass);
  plane(width, length, 0, pavement(strip));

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
