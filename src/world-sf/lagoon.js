// Opt-in local geodata preview. Only modifies surface colour and scenery.
// Buildings, trees and shadows are visual, never part of aircraft collision.
import * as THREE from 'three';

const X = 21504, Z = 494592, size = 4096;
const centerX = X + size / 2, centerZ = Z + size / 2;
const sample = `
  vec2 lagoonUV = (vSfWorld.xz - vec2(21504., 494592.)) / 4096.;
  vec2 edge = min(lagoonUV, 1. - lagoonUV);
  float coverage = smoothstep(.0, .08, min(edge.x, edge.y)) * smoothstep(.32,.96,img.a)
    * (1. - smoothstep(2600., 4950., length(cameraPosition-vSfWorld))) * uLagoonBlend;
  vec2 dxLagoon = dFdx(lagoonUV), dyLagoon = dFdy(lagoonUV);
  if (coverage > .0) {
    vec3 detail = textureGrad(uLagoon, lagoonUV, dxLagoon, dyLagoon).rgb;
    img.rgb = mix(img.rgb, detail, coverage*.92);
  }
`;

function patch(shader) {
  shader.fragmentShader = 'uniform sampler2D uLagoon;\nuniform float uLagoonBlend;\n' +
    shader.fragmentShader.replace('float texels = length(fwidth(vSfUv * 512.0));',
      sample + '\n  float texels = length(fwidth(vSfUv * 512.0));');
}

function buildings(houses, height) {
  const xyz = [], paint = [];
  const walls = [0xeee1c8, 0xdcc9b9, 0xfff5ea, 0xe0d9c0, 0xeee7d8];
  const roofs = [0xbd603f, 0xb75b3a, 0xcfa476, 0xd7cabb, 0xcd714e, 0xa3482e];
  const color = new THREE.Color();
  function point(p, h) {
    xyz.push(p[0], h, p[1]);
    paint.push(color.r, color.g, color.b);
  }
  function quad(p, q, top, bottom) {
    point(p, top); point(q, top); point(p, bottom);
    point(p, bottom); point(q, top); point(q, bottom);
  }
  for (const [idx, [floors, ring, tri]] of houses.entries()) {
    const plan = [];
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < ring.length; j += 2) {
      const y = height(ring[j], ring[j+1]);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      plan.push([ring[j]-X, ring[j+1]-Z]);
    }
    if (!Number.isFinite(hi) || hi-lo > 12) continue;
    const h = hi + 3.05*floors;
    color.set(roofs[idx%roofs.length]);
    for (const i of tri) point(plan[i], h);
    const n = plan.length;
    for (let i = 0; i < n; i++) {
      const p = plan[i], q = plan[(i+1)%n];
      const x = q[0]-p[0], z = q[1]-p[1], len = Math.hypot(x,z);
      color.set(walls[idx%walls.length]).multiplyScalar(.79+.2*Math.abs(x)/Math.max(len, .1));
      quad(p, q, h, lo-1.1);
      if (len < 4) continue;
      // Inset dark strips just behind the walls, offset outward on both ring windings.
      const sign = (tri.some((v, k) => v === i && tri[k-k%3+(k+1)%3] === (i+1)%n) ? 1 : -1);
      const at = t => [p[0]+x*t+sign*z*.13/len, p[1]+z*t-sign*x*.13/len];
      color.set(0x3a4b52);
      for (let f = 0; f < floors; f++) {
        const count = Math.min(6, Math.floor(len/3.5));
        for (let j = 0; j < count; j++) quad(at((j+.24)/count), at((j+.76)/count), h-f*3-.76, h-f*3-2.03);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide}));
  mesh.position.set(X, 0, Z);
  return mesh;
}

function canopy(trees, height) {
  const count = Math.min(trees.length, 5200);
  const geom = new THREE.OctahedronGeometry(1, 0);
  const mesh = new THREE.InstancedMesh(geom, new THREE.MeshLambertMaterial(), count);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const [u, v, trunk] = trees[i];
    const h = height(X+u, Z+v), r = 1.75 + trunk*.174;
    mesh.setMatrixAt(i, m.makeScale(r, 1.4*r, r).setPosition(u, h+r*.78, v));
    mesh.setColorAt(i, c.set([0x466338,0x284d39,0x466332,0x49582a,0x314b30][i%5]));
  }
  mesh.position.set(X, 0, Z);
  return mesh;
}

export function createLagoon(shared, object, height) {
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  const tex = shared.uLagoon = { value: blank };
  const blend = shared.uLagoonBlend = { value: 0 };
  const root = new THREE.Group();
  root.name = 'Ölüdeniz';
  object.add(root);
  let task, data, generation = 0, stop = false, hold = 0, phase = 0;
  function unload() {
    generation++;
    task?.abort(); task = data = null;
    blend.value = 0;
    if (tex.value !== blank) {
      tex.value.image?.close?.();
      tex.value.dispose();
      tex.value = blank;
    }
    for (const m of root.children) {
      m.geometry.dispose(); m.material.dispose(); m.dispose?.();
    }
    root.clear();
    hold = phase = 0;
  }
  async function stream() {
    const ticket = generation;
    task = new AbortController();
    const read = async name => {
      const r = await fetch(new URL('../../assets/lagoon/'+name, import.meta.url), {signal:task.signal});
      if (!r.ok) throw new Error('Missing lagoon asset ' + name);
      return r;
    };
    try {
      const [blob, vectors] = await Promise.all([read('ground.webp').then(r=>r.blob()), read('objects.json').then(r=>r.json())]);
      if (ticket !== generation) return;
      const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
      if (ticket !== generation) { bmp.close(); return; }
      const t = new THREE.Texture(bmp);
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
      tex.value = t;
      data = vectors;
    } catch (e) {
      if (ticket === generation) console.warn('Ölüdeniz katmanı kullanılamıyor', e);
    }
  }
  function update(p, dt, busy) {
    if (stop) return;
    const range = Math.hypot(p.x-centerX, p.z-centerZ, p.y);
    if (range > 8700 && task) unload();
    if (range > 6400) return;
    if (!task) stream();
    if (!data) return;
    blend.value = Math.min(1, blend.value+dt*2);
    root.visible = range < 5250;
    if (!root.visible || phase === 2) return;
    if (busy && (hold += dt) < 3) return;
    root.add(phase === 0 ? buildings(data.houses, height) : canopy(data.trees, height));
    phase++;
  }
  return { update, patch, dispose() { stop = true; unload(); blank.dispose(); } };
}
