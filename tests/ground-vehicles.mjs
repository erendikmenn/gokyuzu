import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';

// Read actual Draco positions using the decoder distributed with Three. This
// catches a renamed body, a changed axle or a newly detached stair landing.
export async function loadProps(file) {
  const lib = name => readFileSync(new URL(import.meta.resolve('three/addons/libs/draco/gltf/' + name)));
  const module = runInNewContext(lib('draco_wasm_wrapper.js') + ';DracoDecoderModule', { TextDecoder });
  const draco = await module({ wasmBinary: lib('draco_decoder.wasm') });
  const decoder = new draco.Decoder(), bytes = readFileSync(file);
  const n = bytes.readUInt32LE(12);
  const glb = JSON.parse(bytes.toString('utf8',20,20+n));
  const root = new THREE.Group();
  for (const node of glb.nodes.filter(n=>/^(tug|fuel_truck|stairs_truck|baggage_tractor|baggage_cart)$/.test(n.name))) {
    const vehicle = new THREE.Group();
    vehicle.name = node.name;
    vehicle.position.fromArray(node.translation);
    root.add(vehicle);
    const body = glb.nodes[node.children[0]];
    const ext = glb.meshes[body.mesh].primitives[0].extensions.KHR_draco_mesh_compression;
    const view = glb.bufferViews[ext.bufferView], start = 28 + n + (view.byteOffset || 0);
    const mesh = new draco.Mesh(), geometry = new THREE.BufferGeometry();
    const status = decoder.DecodeArrayToMesh(bytes.subarray(start,start+view.byteLength),view.byteLength,mesh);
    assert.ok(status.ok());
    for (const key of ['POSITION','NORMAL']) {
      if (!(key in ext.attributes)) continue;
      const values = new draco.DracoFloat32Array();
      const attrib = decoder.GetAttributeByUniqueId(mesh,ext.attributes[key]);
      assert.ok(decoder.GetAttributeFloatForAllPoints(mesh, attrib, values));
      const array = Float32Array.from({ length: values.size() },(_,i)=>values.GetValue(i));
      geometry.setAttribute(key.toLowerCase(),new THREE.BufferAttribute(array,3));
      draco.destroy(values);
    }
    draco.destroy(mesh);
    const o = new THREE.Mesh(geometry);
    o.name = body.name;
    vehicle.add(o);
  }
  draco.destroy(decoder);
  return root;
}
