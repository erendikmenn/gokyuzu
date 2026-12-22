// Original aircraft art, authored in the game's +Y-up, nose -Z frame. This is an
// offline builder. One GLB primitive per material per rigid part keeps tiny details
// out of the scene graph. Positions, including pivot origins, are absolute at rest.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const vec = xyz => new THREE.Vector3(...xyz);
const origin = [0, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const align = (from, to) => new THREE.Quaternion().setFromUnitVectors(vec(from).normalize(), vec(to).normalize());
const tile = [[0, 0], [1, 0], [1, 1], [0, 1]];
export const svgPng = svg => sharp(Buffer.from(svg)).png().toBuffer();
export const mix = (a, b, t) => a.map((x, i) => x + t * (b[i] - x));
const rgb = value => Array.isArray(value) ? value : new THREE.Color(value).toArray();
let encoder;

// A Three geometry's positions and normals are written once, not transformed in the game.
function place(geo, center, { rotation, quaternion } = {}) {
  if (rotation) geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)));
  if (quaternion) geo.applyQuaternion(quaternion);
  return geo.translate(...center);
}

export class Airframe {
  constructor(name = 'exterior') {
    this.nodes = new Map();
    this.materials = new Map();
    this.root = this.node(name, origin, null);
    this.paint('solid');
  }

  paint(name, opts = {}) {
    this.materials.set(name, opts);
    return name;
  }

  node(name, pivot = origin, parent = this.root) {
    if (this.nodes.has(name)) throw new Error('Duplicate part ' + name);
    const node = { name, pivot, parent, groups: new Map() };
    this.nodes.set(name, node);
    return node;
  }

  // Tint is an sRGB hex/CSS colour, linear RGB array, or (position,index) => colour.
  add(node, mat, tint, geo, opts = {}) {
    node ??= this.root;
    if (!this.materials.has(mat)) throw new Error('Unknown material ' + mat);
    if (!node.groups.has(mat)) node.groups.set(mat, { p: [], n: [], c: [], uv: [], i: [] });
    const group = node.groups.get(mat);
    const start = group.p.length / 3;
    const { position, normal, uv } = geo.attributes;
    const textured = this.materials.get(mat).texture || opts.uv || node.name.startsWith('screen_');
    const color = typeof tint === 'function' ? null : rgb(tint);
    for (let i = 0; i < position.count; ++i) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const [px, py, pz] = node.pivot;
      group.p.push(x - px, y - py, z - pz);
      group.n.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      group.c.push(...(color || rgb(tint([x, y, z], i))));
      if (textured) {
        if (!uv) throw new Error(node.name + ': missing UVs');
        group.uv.push(uv.getX(i), uv.getY(i));
      }
    }
    const indices = geo.index?.array;
    for (let i = 0; i < (indices?.length ?? position.count); i++) group.i.push(start + (indices ? indices[i] : i));
  }

  box(node, mat, tint, center, size, opts = {}) {
    const geo = opts.radius > 0
      ? new RoundedBoxGeometry(...size, opts.segments ?? 1, opts.radius)
      : new THREE.BoxGeometry(...size);
    this.add(node, mat, tint, place(geo, center, opts));
  }

  ellipsoid(node, mat, tint, center, radii, opts = {}) {
    const geo = new THREE.SphereGeometry(1, opts.sides ?? 16, opts.rings ?? 10).scale(...radii);
    this.add(node, mat, tint, place(geo, center, opts));
  }

  rod(node, mat, tint, a, b, radius, { endRadius = radius, sides = 12, open = false } = {}) {
    const d = vec(b).sub(vec(a));
    if (d.lengthSq() < 1e-14) throw new Error('Zero-length rod');
    const geo = new THREE.CylinderGeometry(endRadius, radius, d.length(), sides, 1, open);
    this.add(node, mat, tint, place(geo, mix(a, b, .5), { quaternion: align(Y, d.toArray()) }));
  }

  ring(node, mat, tint, center, axis, radius, tube, { sides = 24, rings = 8 } = {}) {
    const geo = new THREE.TorusGeometry(radius, tube, rings, sides);
    this.add(node, mat, tint, place(geo, center, { quaternion: align(Z, axis) }));
  }

  cable(node, mat, tint, points, radius, { sides = 8, steps = points.length * 3, loop = false } = {}) {
    const line = new THREE.CatmullRomCurve3(points.map(vec), loop);
    this.add(node, mat, tint, new THREE.TubeGeometry(line, steps, radius, sides, loop));
  }

  face(node, mat, tint, points, { uv, reverse = false } = {}) {
    const idx = [];
    for (let i = 2; i < points.length; ++i) idx.push(0, reverse ? i : i - 1, reverse ? i - 1 : i);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.add(node, mat, tint, geo);
  }

  // Corners in order of traversal. Texture V starts at the top (glTF).
  quad(node, mat, tint, points, opts = {}) {
    this.face(node, mat, tint, points, { uv: tile, ...opts });
  }

  // Sample at nu × nv cells. Winding du × dv. Use independent strips at hard edges.
  grid(node, mat, tint, nu, nv, sample, { uv, reverse = false, wrapU = false, wrapV = false } = {}) {
    const p = [], tex = [], idx = [], w = nu + 1;
    for (let j = 0; j <= nv; ++j) {
      for (let i = 0; i <= nu; ++i) {
        const u = i / nu, v = j / nv;
        p.push(...sample(u, v, i, j));
        tex.push(...(uv ? uv(u, v, i, j) : [u, v]));
        if (i < nu && j < nv) {
          const a = j * w + i, b = a + 1, d = a + w, c = d + 1;
          if (reverse) idx.push(a, c, b, a, d, c);
          else idx.push(a, b, c, a, c, d);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const n = geo.getAttribute('normal');
    const stitch = (a, b) => {
      const v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize();
      n.setXYZ(a, v.x, v.y, v.z);
      n.setXYZ(b, v.x, v.y, v.z);
    };
    if (wrapU) for (let j = 0; j <= nv; ++j) stitch(j * w, j * w + nu);
    if (wrapV) for (let i = 0; i <= nu; ++i) stitch(i, nv * w + i);
    this.add(node, mat, tint, geo);
  }

  async save(file, { compress = true } = {}) {
    const doc = new Document();
    const scene = doc.createScene('Scene');
    doc.getRoot().setDefaultScene(scene);
    const buffer = doc.createBuffer();
    const maps = new Map(), materials = new Map(), nodes = new Map();
    const attr = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    function material(name, opts) {
      if (materials.has(name)) return materials.get(name);
      const { rough = .67, metal = .12, opacity = 1, texture, normal, surface, double = false, emissive } = opts;
      const m = doc.createMaterial(name).setMetallicFactor(metal).setRoughnessFactor(rough).setDoubleSided(double);
      if (opacity < 1) m.setBaseColorFactor([1, 1, 1, opacity]).setAlphaMode('BLEND');
      if (emissive) m.setEmissiveFactor(rgb(emissive));
      if (texture) {
        if (!maps.has(texture)) maps.set(texture, doc.createTexture(name).setImage(texture).setMimeType('image/png'));
        m.setBaseColorTexture(maps.get(texture));
      }
      // Normal and roughness / metal maps (airframe-relief.mjs). The extras hold what the phone copy uses instead.
      if (normal) m.setNormalTexture(doc.createTexture(name + '_normal').setImage(normal).setMimeType('image/png'));
      if (surface) {
        m.setMetallicRoughnessTexture(doc.createTexture(name + '_orm').setImage(surface).setMimeType('image/png'));
        m.setRoughnessFactor(1).setMetallicFactor(1).setExtras({ phone: { roughnessFactor: rough, metallicFactor: metal } });
      }
      materials.set(name, m);
      return m;
    }
    let triangles = 0, draws = 0;
    for (const node of this.nodes.values()) {
      const parent = node.parent;
      const object = doc.createNode(node.name).setTranslation(node.pivot.map((v, i) => v - (parent?.pivot[i] ?? 0)));
      nodes.set(node, object);
      (parent ? nodes.get(parent) : scene).addChild(object);
      if (!node.groups.size) continue;
      const mesh = doc.createMesh(node.name);
      object.setMesh(mesh);
      for (const [name, { p, n, c, uv, i }] of node.groups) {
        if (!(p.every(Number.isFinite) && n.every(Number.isFinite) && c.every(Number.isFinite) && uv.every(Number.isFinite) &&
          p.length === n.length && p.length === c.length && (!uv.length || uv.length * 3 === p.length * 2))) {
          throw new Error('Inconsistent vertex data in ' + node.name + ' / ' + name);
        }
        const prim = doc.createPrimitive().setMaterial(material(name, this.materials.get(name)));
        prim.setIndices(attr('SCALAR', p.length / 3 < 65535 ? new Uint16Array(i) : new Uint32Array(i)));
        prim.setAttribute('POSITION', attr('VEC3', new Float32Array(p)));
        prim.setAttribute('NORMAL', attr('VEC3', new Float32Array(n)));
        if (uv.length) prim.setAttribute('TEXCOORD_0', attr('VEC2', new Float32Array(uv)));
        // (fine: 16 bits, for dark tints; linear colour has few steps there)
        const [Ints, top] = this.materials.get(name).fine ? [Uint16Array, 65535] : [Uint8Array, 255];
        if (!c.every(v => v === 1)) prim.setAttribute('COLOR_0', attr('VEC3', new Ints(c.map(v =>
          Math.round(top * Math.max(0, Math.min(1, v)))))).setNormalized(true));
        mesh.addPrimitive(prim);
        triangles += i.length / 3;
        draws++;
      }
    }
    const io = new NodeIO();
    if (compress) {
      encoder ??= await draco3d.createEncoderModule();
      io.registerExtensions([KHRDracoMeshCompression]).registerDependencies({ 'draco3d.encoder': encoder });
      await doc.transform(draco({ quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }));
    }
    const bytes = await io.writeBinary(doc);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes);
    return { file, triangles, draws, bytes: bytes.byteLength };
  }
}
