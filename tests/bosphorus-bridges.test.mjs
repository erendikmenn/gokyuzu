// Generated assets are optional in a source checkout. The root dev install includes the GLB decoders.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';
import * as THREE from 'three';
import { readGlb } from '../tools/assets/lib/glb.mjs';
import { createCollision } from '../src/world-sf/landmark-collision.js';
import { createLandmarks, prepareLandmarkStandIn } from '../src/world-sf/landmarks.js';
import { parseHeightFile, decodeTile, heightFileOf, NS } from '../src/world-sf/terrain-heights.js';
import { sampleNode } from '../src/world-sf/terrain-sampler.js';

const dir = new URL('../assets/ist/landmarks/', import.meta.url);
const local = name => new URL(name, dir);
const jsonFile = url => JSON.parse(fs.readFileSync(url));
const bridges = jsonFile(new URL('../data/ist/bridges.json', import.meta.url)).bridges;
const budgets = {
  bogazici: [[130000,12],[25000,10],[4000,6],[1500,6]],
  fsm: [[130000,12],[25000,10],[4000,6],[1500,6]],
  yss: [[160000,13],[30000,10],[5000,6],[1800,6]],
};

// Asset-backed suites decode Draco GLBs with the asset tools' packages (tools/assets: npm install there). A checkout
// without them skips these suites, as one without the built assets does.
const DECODERS = (() => {
  try {
    const r = createRequire(new URL('../tools/assets/package.json', import.meta.url));
    for (const n of ['draco3dgltf', '@gltf-transform/core', '@gltf-transform/extensions']) r.resolve(n);
    return true;
  } catch { return false; }
})();

let decoder;

async function meshes(url) {
  const requireTools = createRequire(new URL('../tools/assets/package.json', import.meta.url));
  decoder ??= requireTools('draco3dgltf').createDecoderModule();
  const draco = await decoder;
  const {json, bin} = readGlb(fs.readFileSync(url));
  const result = [];
  for (const node of json.nodes.filter(n => n.mesh != null)) {
    for (const prim of json.meshes[node.mesh].primitives) {
      const dec = new draco.Decoder(), buf = new draco.DecoderBuffer(), m = new draco.Mesh();
      const ext = prim.extensions.KHR_draco_mesh_compression;
      const view = json.bufferViews[ext.bufferView];
      const data = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
      buf.Init(data, data.length);
      const status = dec.DecodeBufferToMesh(buf, m);
      assert.ok(status.ok(), status.error_msg());
      const geometry = new THREE.BufferGeometry();
      const attribute = (name, semantic) => {
        const values = new draco.DracoFloat32Array();
        dec.GetAttributeFloatForAllPoints(m, dec.GetAttributeByUniqueId(m, ext.attributes[semantic]), values);
        geometry.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(
          {length: values.size()}, (_, i) => values.GetValue(i)), 3));
        draco.destroy(values);
      };
      attribute('position', 'POSITION');
      if (ext.attributes._ANCHOR != null) attribute('_anchor', '_ANCHOR');
      if (/_(ribbon|cable)$/.test(node.name)) attribute('normal', 'NORMAL');
      const face = new draco.DracoInt32Array(), indices = [];
      for (let i = 0; i < m.num_faces(); i++) {
        dec.GetFaceFromMesh(m, i, face);
        indices.push(face.GetValue(0), face.GetValue(1), face.GetValue(2));
      }
      geometry.setIndex(indices);
      const obj = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({side: THREE.DoubleSide}));
      obj.name = node.name;
      obj.material.name = json.materials[prim.material].name;
      if (node.translation) obj.position.fromArray(node.translation);
      if (node.rotation) obj.quaternion.fromArray(node.rotation);
      if (node.scale) obj.scale.fromArray(node.scale);
      if (node.matrix) new THREE.Matrix4().fromArray(node.matrix).decompose(obj.position, obj.quaternion, obj.scale);
      obj.updateMatrixWorld();
      result.push(obj);
      for (const v of [face, m, buf, dec]) draco.destroy(v);
    }
  }
  return result;
}

function collision(meta) {
  const grid = createCollision();
  for (const p of meta.collision) {
    if (p.t === 'cap') grid.addCapsule(...p.a, ...p.b, p.r, meta.id, !!p.g);
    else grid.addBox(...p.c, ...p.h, p.yaw || 0, meta.id, p.grade);
  }
  return grid;
}

test('FSM collision follows the rendered approach grades on both banks', {skip: !DECODERS || !fs.existsSync(local('fsm.glb'))}, async () => {
  const road = (await meshes(local('fsm.glb'))).filter(o => o.name.endsWith('_road'));
  const def = jsonFile(local('index.json')).landmarks.find(m => m.id === 'fsm');
  const layer = await createLandmarks({scene: new THREE.Scene(), loader: {
    loadJSON: async () => ({landmarks:[def]}), loadGLTF: async () => ({scene:new THREE.Group()}),
  }});
  await layer.ready;
  for (const s of [525, -525, 540, -540, 550, -550, 559, -574]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(4, 200, -s), new THREE.Vector3(0,-1,0));
    const y = ray.intersectObjects(road)[0].point.y;
    const wx = def.origin.x + 4*Math.cos(def.heading) + s*Math.sin(def.heading);
    const wz = def.origin.z + 4*Math.sin(def.heading) - s*Math.cos(def.heading);
    assert.ok(layer.hitTest(wx, y-0.5, wz, 0.02), 'inside deck at station '+s);
    assert.ok(!layer.hitTest(wx, y+0.1, wz, 0.02), 'above road at station '+s);
    assert.ok(Math.abs(layer.heightAt(wx,wz)-y) < 0.04, 'road surface at station '+s);
  }
});

test('both YSS crown tips collide up to the steel skin and leave the fork open', {
  skip: !DECODERS || !fs.existsSync(local('yss.glb')),
}, async () => {
  const steel = (await meshes(local('yss.glb'))).filter(o => o.name.endsWith('_crown'));
  const grid = collision(jsonFile(local('yss.json')));
  for (const z of [-704.1,704.1]) {
    for (const x of [-9,9]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x,340,z), new THREE.Vector3(0,-1,0));
      const y = ray.intersectObjects(steel)[0].point.y;
      assert.ok(y > 328 && y < 329);
      assert.ok(Math.abs(grid.heightAt(x,z)-y) < 0.01, 'sloping cap surface at '+[x,z]);
      assert.ok(grid.hitTest(x,330,z,2), 'sphere clipping crown at '+[x,z]);
      assert.ok(grid.hitTest(x,y-0.12,z,0.02), 'steel tip at '+[x,z]);
      assert.ok(!grid.hitTest(x,y+0.25,z,0.02), 'air above tip at '+[x,z]);
    }
    assert.ok(!grid.hitTest(0,326,z,0.5), 'open fork');
  }
});

// A point inside the short axis of a structural section sees a mesh skin on BOTH sides.
// Clipping the rays to the local section prevents a distant tower from closing an empty portal.
function section(meshList, at, axis, range) {
  return [-1,1].every(sign => {
    const ray = new THREE.Raycaster(new THREE.Vector3(...at), new THREE.Vector3(...axis).multiplyScalar(sign), 0, range);
    return ray.intersectObjects(meshList, false).length > 0;
  });
}

// Design heights of the independently anchored approach footings are sampled on the rendered triangles.
// Use the terrain actually served from a full checkout, falling back to
// the development cache when only downloaded tiles are present.
const terrain = ['../assets/ist/terrain/', '../.cache/assets/assets/ist/terrain/']
  .map(dir => new URL(dir, import.meta.url))
  .find(dir => ['index.bin','hz/8/66_69.bin'].every(name => fs.existsSync(new URL(name,dir))));
test('Both 15 Temmuz approach surveys match the fourteen local L8 terrain samples', {
  skip: !fs.existsSync(local('bogazici.json')) || !terrain,
}, () => {
  const meta = jsonFile(local('bogazici.json'));
  const bytes = inflateSync(fs.readFileSync(new URL('index.bin', terrain)));
  const info = JSON.parse(bytes.subarray(4, 4 + bytes.readUInt32LE(0)));
  const size = info.rootSize / 256;
  const cos = Math.cos(meta.heading), sin = Math.sin(meta.heading);
  const unique = new Map(meta.collision.filter(p => p.ga).map(p => [p.ga.join(','), p.ga]));
  assert.equal(unique.size, 14);
  for (const [x, g, z] of unique.values()) {
    const wx = meta.origin.x + cos*x - sin*z, wz = meta.origin.z + sin*x + cos*z;
    const i = Math.floor((wx-info.rootMinX)/size), j = Math.floor((wz-info.rootMinZ)/size);
    const {path, key} = heightFileOf(info.heightFiles, 8, i, j);
    const group = Uint8Array.from(inflateSync(fs.readFileSync(new URL(path, terrain))));
    const record = decodeTile(group, parseHeightFile(group.buffer).get(key));
    const header = new DataView(record);
    const h = sampleNode({
      x0: info.rootMinX + i*size, z0: info.rootMinZ + j*size, size,
      hBase: header.getFloat32(0,true), hScale: header.getFloat32(4,true),
      heights: new Uint16Array(record,8,NS*NS),
    }, wx, wz);
    assert.ok(Math.abs(h-g) < 0.012, 'terrain '+h+' versus shoe '+g+' at '+[x,z]);
  }
});

test('bridge tower footprints are clear in the Levent skyline', {
  skip: !DECODERS || !fs.existsSync(local('skyline_levent.glb')),
}, async () => {
  const layout = jsonFile(new URL('../blender/landmarks_ist/layout.json', import.meta.url));
  const meta = jsonFile(local('skyline_levent.json'));
  const skyline = await meshes(local('skyline_levent.glb'));
  const grid = collision(meta);
  for (const osmId of ['w403379442', 'w403379446', 'w403255157', 'w403376605']) {
    const part = layout.skyline.skyline_levent.buildings.find(b => b.id === osmId);
    if (!part) continue; // A future layout may already exclude the tower.
    const x = part.poly.reduce((sum, p) => sum + p[0], 0) / part.poly.length;
    const z = -part.poly.reduce((sum, p) => sum + p[1], 0) / part.poly.length;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, part.g + part.height + 30, z), new THREE.Vector3(0, -1, 0));
    assert.equal(ray.intersectObjects(skyline).length, 0, osmId + ' skyline roof');
    assert.ok(!grid.hitTest(x, part.g + part.height / 2, z, 0.1), osmId + ' skyline collision');
    assert.ok(!meta.lights.some(l => Math.hypot(x - l.p[0], z - l.p[2]) < 4), osmId + ' skyline roof light');
  }
});

for (const [id, limits] of Object.entries(budgets)) {
  test(id + ' GLB budgets, lanes, clearance and mesh/collision sections', {skip: !DECODERS || !fs.existsSync(local(id+'.glb'))}, async t => {
    const meta = jsonFile(local(id+'.json')), b = bridges.find(b => b.id === id);
    const indexed = jsonFile(local('index.json')).landmarks.find(d => d.id === id);
    assert.equal(indexed.kind, 'bridge');
    assert.deepEqual(indexed.collision, meta.collision);
    assert.deepEqual(b, {id, name: meta.name, ...meta.bridge});
    const mid = b.deck.find(d => d.s === 0);
    assert.equal(mid.bottom, id === 'yss' ? 73 : 64);
    const minBottom = Math.min(...b.deck.filter(d => Math.abs(d.s) <= b.half-40).map(d => d.bottom));
    assert.equal(b.clear, Math.round(minBottom*10)/10);
    assert.equal(meta.traffic.length, id === 'bogazici' ? 6 : 8);
    let bytes = 0;
    const phone = local(id+'.phone.glb');
    for (const [lod, [tris, draws]] of limits.entries()) {
      const file = local(id + (lod ? '_lod'+lod : '') + '.glb');
      const data = fs.readFileSync(file), {json} = readGlb(data);
      bytes += data.length;
      const prims = json.nodes.filter(n => n.mesh != null).flatMap(n => json.meshes[n.mesh].primitives);
      assert.ok(prims.every(p => p.extensions?.KHR_draco_mesh_compression));
      assert.ok(prims.reduce((sum,p) => sum+json.accessors[p.indices].count/3,0) <= tris);
      assert.ok(prims.length <= draws);
      assert.equal(prims.length, new Set(prims.map(p => p.material)).size);
      if (lod >= 2) {
        assert.equal(json.images?.length || 0, 0);
        assert.ok(json.materials.every(m => !/_(cable|clip|blend)$/.test(m.name)));
        assert.equal(new Set(json.materials.map(m => Boolean(m.doubleSided))).size, 1);
      }
    }
    assert.ok(bytes+fs.statSync(phone).size <= 3_000_000);
    const triangleCount = file => {
      const {json} = readGlb(fs.readFileSync(file));
      return json.nodes.filter(n => n.mesh != null).flatMap(n => json.meshes[n.mesh].primitives)
        .reduce((sum, p) => sum + json.accessors[p.indices].count / 3, 0);
    };
    assert.ok(triangleCount(phone) < triangleCount(local(id+'.glb')) * 0.94, id+' phone detail');
    const variants = jsonFile(new URL('../assets/phone-variants.json', import.meta.url));
    assert.equal(variants['assets/ist/landmarks/'+id+'.glb'], 'assets/ist/landmarks/'+id+'.phone.glb');
    const sizes = file => {
      const {json,bin} = readGlb(fs.readFileSync(file));
      return json.images.filter(i => i.mimeType === 'image/ktx2').map(i => {
        const from = i.uri ? fs.readFileSync(new URL(i.uri, file)) : bin.subarray(json.bufferViews[i.bufferView].byteOffset || 0);
        return Math.max(from.readUInt32LE(20),from.readUInt32LE(24));
      });
    };
    assert.ok(Math.max(...sizes(local(id+'.glb'))) > 1024);
    assert.equal(Math.max(...sizes(phone)),1024);

    const objects = await meshes(local(id+'.glb')), hit = collision(meta);
    const railing = objects.filter(o => o.name.endsWith('_rail'));
    for (const {s, top} of b.deck.slice(1, -1)) {
      // A horizontal ray crosses the exported railing sheet just below its published crest.
      for (const dy of [-0.03, 0.03]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(40, top+dy, -s), new THREE.Vector3(-1,0,0), 0, 39);
        assert.equal(ray.intersectObjects(railing).length > 0, dy < 0, 'rail crest at station '+s);
      }
    }
    if (id === 'bogazici') {
      assert.equal(meta.bridgeLights.length, 1760);
      const shoes = meta.collision.filter(p => p.ga);
      const anchors = [...new Map(shoes.map(p => [p.ga.join(','), p.ga])).values()];
      assert.deepEqual([...new Set(anchors.map(a => -a[2]))].sort((a,b) => a-b),
        [-728,-683,-638,-593,600.75,664.5,728.25]);
      assert.equal(anchors.length, 14);
      const attr = objects.find(o => o.name.endsWith('_concrete')).geometry.getAttribute('_anchor');
      assert.ok(attr, 'exported shoe anchors');
      const exported = new Map();
      for (let i = 0; i < attr.count; i++) {
        if (attr.getY(i) < -50) continue;
        const xyz = new THREE.Vector3().fromBufferAttribute(attr, i);
        exported.set(xyz.toArray().join(','), xyz);
      }
      assert.equal(exported.size, 14);
      const concrete = objects.find(o => o.name.endsWith('_concrete'));
      const skin = (at, dir) => new THREE.Raycaster(new THREE.Vector3(...at), new THREE.Vector3(...dir))
        .intersectObject(concrete)[0]?.point;
      const within = (actual, target) => assert.ok(Math.abs(actual-target) <= target*0.03,
        'approach dimension '+actual+' vs '+target);

      for (const [x,g,z] of anchors) {
        const design = new THREE.Vector3(x,g,z);
        assert.ok([...exported.values()].some(v => v.distanceTo(design) < 0.1), 'GLB shoe anchor '+[x,g,z]);
        assert.ok(hit.hitTest(x,g+0.1,z,0.01));
        const capY = skin([0,g,z],[0,1,0]).y;
        const y = (g+0.28+capY)/2;
        assert.ok(y>g+0.28 && y<capY, 'exposed shaft beneath common cap');
        assert.ok(hit.hitTest(x,y,z,0.01) && hit.hitTest(0,capY+0.04,z,0.01));
        assert.ok(!hit.hitTest(0,capY-0.12,z,0.01), 'daylight between shafts');
        const shaft = [x,y,z];
        within(skin(shaft,[1,0,0]).x-skin(shaft,[-1,0,0]).x, 3.0);
        within(skin(shaft,[0,0,1]).z-skin(shaft,[0,0,-1]).z, 3.6);
        assert.ok(!hit.hitTest(x+1.58,y,z,0.01), 'clear beside shaft');
      }
      for (const z of [-537,537]) {
        // The corners of the rectangular tower foundations and the shore road between them.
        for (const x of [-16.8,16.8]) {
          assert.ok(hit.hitTest(x+6.8,1.5,z+8.6,0.01));
          assert.ok(skin([x+6.8,0.1,z+8.6],[0,1,0]).y < 4.6);
        }
        assert.ok(!hit.hitTest(0,5,z,0.01) && !hit.hitTest(0,5,z+15,0.01));
      }
    }
    if (id === 'yss') {
      const shore = objects.filter(o => o.name.endsWith('_shore'));
      for (const [x, station] of [[0, -555], [15, 630]]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 5, -station), new THREE.Vector3(0, -1, 0), 0, 5);
        const surface = ray.intersectObjects(shore)[0];
        assert.ok(surface && surface.point.y > 0.3 && surface.point.y < 2.5, 'missing shoreline at ' + station);
        assert.ok(hit.hitTest(x, 0.2, -station, 0.01), 'missing shoreline collision at ' + station);
      }
    }
    const layout = jsonFile(new URL('../blender/landmarks_ist/layout.json', import.meta.url)).bridges[id];
    const pavement = objects.filter(o => o.name.endsWith('_road'));
    const dem = layout.ground.filter(([s]) => Math.abs(s)>b.half && s>layout.s0 && s<layout.s1);
    for (const [s, ground] of dem) {
      const ray = new THREE.Raycaster(new THREE.Vector3(id==='yss' ? 12 : 4, 200, -s), new THREE.Vector3(0,-1,0));
      const surface = ray.intersectObjects(pavement,false)[0];
      assert.ok(surface && surface.point.y>=ground-0.02, 'buried approach at '+s+' m');
    }
    let checked = 0;
    function probe(label, p, suffix, axis, range, want) {
      const visual = section(objects.filter(o => suffix.test(o.name)), p, axis, range);
      const physical = Boolean(hit.hitTest(...p,0.01));
      assert.equal(visual,want,label+' mesh '+p);
      assert.equal(physical,visual,label+' collision '+p);
      checked++;
    }
    for (const s of [-250,0,250]) {
      const {bottom} = b.deck.find(d => d.s === s);
      for (const x of [-5.73,4.72]) {
        for (const [dy,inside] of [[-2,false],[0.65,true],[8,false]]) {
          probe('deck', [x,bottom+dy,-s+0.17], /_(road|paint|track|concrete)$/, [0,1,0], 7, inside);
        }
      }
    }
    const yss = id==='yss', H = b.half;
    const lx = yss ? 6.75+(307-150)*Math.tan(Math.PI/30) : id==='bogazici' ? 16.8 : 19.7;
    for (const sc of [-H,H]) {
      for (const sx of [-1,1]) {
        probe('tower leg',[sx*lx,yss ? 150 : 93,-sc+0.37],/_tower$/,[0,0,1],12,true);
        probe('beside leg',[sx*(lx+16),yss ? 150 : 93,-sc+0.37],/_tower$/,[0,0,1],12,false);
      }
      for (const height of (yss ? [270,58] : id==='bogazici' ? [52,105,154] : [109,155])) {
        probe('portal',[2.31,height,-sc+0.13],/_(tower|crown|concrete)$/,[0,0,1],8,true);
      }
      probe('tower opening',[2.31,yss ? 160 : 96,-sc+0.13],/_tower$/,[0,0,1],10,false);
      probe('under deck',[0.11,40,-sc+16],/_(road|paint|concrete)$/,[0,1,0],8,false);
    }
    const low = id==='bogazici' ? 71 : yss ? 90 : 70.5;
    const cx = id==='bogazici' ? 15.3 : yss ? 6.75 : 17.6;
    for (const sx of [-1,1]) {
      probe('main cable',[sx*cx,low,0.13],/_cable$/,[1,0,0],1,true);
      probe('beside main cable',[sx*(cx+3),low,0.13],/_cable$/,[1,0,0],1,false);
    }
    // A crossed card has zero enclosed volume. Check physical centre-lines directly against decoded card triangles.
    const ribbons = objects.find(o => o.name.endsWith('_ribbon')).geometry;
    const pos = ribbons.attributes.position, idx = ribbons.index, normal = ribbons.attributes.normal;
    assert.ok(normal.count === pos.count);
    const tri = new THREE.Triangle(), nearest = new THREE.Vector3();
    const stride = id === 'yss' ? 19 : 7;
    const wireCaps = meta.collision.filter(p => p.t==='cap' && p.r < 0.17);
    assert.equal(wireCaps.length, yss ? 68+176 : (id==='fsm' ? 60 : 59)*4);
    if (yss) {
      const stays = wireCaps.filter(c => Math.abs(c.a[2]-c.b[2]) > 10);
      assert.equal(stays.length,176);
      assert.ok(stays.every(c => c.r === 0.113));
    }
    for (const cap of wireCaps.filter((_,i) => i%stride===0)) {
      const p = new THREE.Vector3(...cap.a).lerp(new THREE.Vector3(...cap.b),0.411);
      let distance = Infinity;
      for (let k = 0; k < idx.count; k+=3) {
        tri.setFromAttributeAndIndices(pos,idx.getX(k),idx.getX(k+1),idx.getX(k+2));
        distance = Math.min(distance, tri.closestPointToPoint(p,nearest).distanceTo(p));
      }
      assert.ok(distance < 0.04, 'wire detached by '+distance+' m');
      assert.ok(hit.hitTest(p.x,p.y,p.z,0.01));
      checked++;
    }
    // Project the decoded opposed edge normals just as widenRopes does. Measure a complete
    // transverse slice at three heights, with the camera broadside and a 1080 px viewport.
    const probeCap = wireCaps.find(c => Math.abs(c.b[1]-c.a[1]) > 40 && Math.abs(c.b[2]-c.a[2]) < 0.01);
    const medium = await meshes(local(id+'_lod1.glb'));
    const widths = [], diagonalWidths = [];
    const stay = yss && wireCaps.find(c => Math.abs(c.a[2]-c.b[2]) > 500);
    const staySections = yss && [objects, medium].map(lod =>
      cutStay(lod.find(o => o.name.endsWith('_ribbon')).geometry, stay));
    if (yss) for (const edges of staySections) {
      const radius = Math.max(...edges.map(edge => edge.offset.length()));
      assert.ok(Math.abs(radius - 0.113) <= 0.113 * 0.03, 'decoded diagonal stay radius '+radius);
    }
    for (const d of [300,1000,1800,2000,3000,4000,4190]) {
      const lod = d < 1800 ? objects : medium;
      const ribbon = lod.find(o => o.name.endsWith('_ribbon'));
      const main = lod.find(o => o.name.endsWith('_cable'));
      const mPerPixel = 2*d*Math.tan(Math.PI/6)/1080;
      prepareLandmarkStandIn(ribbon, d < 1800 ? 0 : 1, false);
      prepareLandmarkStandIn(main, d < 1800 ? 0 : 1, false);
      const fadeScale = ribbon.material.userData.uniforms.uLmFadeScale.value;
      assert.equal(fadeScale,main.material.userData.uniforms.uLmFadeScale.value);
      const fade = THREE.MathUtils.smoothstep(d*fadeScale,2500,4000);
      const expand = mPerPixel * 0.5 * (1-fade);
      if (yss) {
        const edges = staySections[d < 1800 ? 0 : 1];
        const screen = edges.map(e => e.offset.clone().addScaledVector(e.normal, expand).dot(e.across));
        const px = (Math.max(...screen) - Math.min(...screen)) / mPerPixel;
        assert.ok(px >= 0.99, 'diagonal stay width '+px+' px at '+d+' m');
        diagonalWidths.push(d+' m '+px.toFixed(2));
      }
      assert.match(ribbon.material.name, /^bs_.*_suspender_cable$/);
      assert.match(main.material.name, /^bs_.*_main_cable$/);
      const widthAt = f => {
        const level = probeCap.a[1]+f*(probeCap.b[1]-probeCap.a[1]);
        // Includes both physical ropes on a near-LOD twin clamp.
        return sliceWidth(ribbon.geometry, 'Y', level, 'Z', expand, mPerPixel,
          p => Math.abs(p.z-probeCap.a[2])<2 && Math.abs(p.x-probeCap.a[0])<2);
      };
      const samples = [0.1,0.5,0.9].map(widthAt);
      const cable = sliceWidth(main.geometry, 'Z', 0.13, 'Y', expand, mPerPixel,
        p => Math.abs(p.x-cx)<2 && Math.abs(p.y-low)<2);
      assert.ok(Math.min(...samples)>=1-0.01 && Math.max(...samples)<=cable+0.01, 'wire order at '+d+' m: '+samples.join('/')+' vs '+cable);
      if (d >= 1800) assert.ok(Math.max(...samples)<1.13, 'oversized middle-LOD hanger');
      widths.push(d+' m '+Math.max(...samples).toFixed(2)+'/'+cable.toFixed(2));
    }
    if (yss) t.diagnostic('diagonal stay px: '+diagonalWidths.join(', '));
    structureDimensions(t, id, objects, b);
    t.diagnostic(checked+' mesh/collision probes, '+dem.length+' DEM stations; hanger/main px: '+widths.join(', '));
  });
}

// Intersect a plane normal to a diagonal stay at 41.1% of its length. Interpolate the
// exported normals at each crossing to measure its widened silhouette in a side view.
function cutStay(geometry, stay) {
  const a = new THREE.Vector3(...stay.a), end = new THREE.Vector3(...stay.b);
  const axis = end.clone().sub(a).normalize(), centre = a.lerp(end, 0.411);
  const across = axis.clone().cross(new THREE.Vector3(1, 0, 0)).normalize();
  const {position, normal} = geometry.attributes;
  const edges = [];
  for (let k = 0; k < geometry.index.count; k += 3) {
    for (let e = 0; e < 3; e++) {
      const i = geometry.index.getX(k+e), j = geometry.index.getX(k+(e+1)%3);
      const v = new THREE.Vector3().fromBufferAttribute(position,i).sub(centre);
      const w = new THREE.Vector3().fromBufferAttribute(position,j).sub(centre);
      const dv = v.dot(axis), dw = w.dot(axis);
      if ((dv > 0) === (dw > 0)) continue;
      const t = dv/(dv-dw), offset = v.lerp(w,t);
      if (offset.length() > 0.2) continue;
      const n = new THREE.Vector3().fromBufferAttribute(normal,i);
      n.lerp(new THREE.Vector3().fromBufferAttribute(normal,j),t);
      edges.push({offset, normal:n, across});
    }
  }
  return edges;
}

// A real cross-section of the decoded triangles. Interpolate the exported edge normals
// before projecting the two extremes, in the same broadside camera as the width table.
function sliceWidth(geometry, plane, level, transverse, expand, mPerPixel, accept) {
  const pos = geometry.attributes.position, normals = geometry.attributes.normal, idx = geometry.index;
  let lo = Infinity, hi = -Infinity;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), point = new THREE.Vector3();
  const axis = plane.toLowerCase(), across = transverse.toLowerCase();
  for (let j=0; j<idx.count; j+=3) {
    for (let edge=0; edge<3; edge++) {
      const i = idx.getX(j+edge), k = idx.getX(j+(edge+1)%3);
      a.fromBufferAttribute(pos,i); b.fromBufferAttribute(pos,k);
      if ((a[axis]>level)===(b[axis]>level)) continue;
      const u = (level-a[axis])/(b[axis]-a[axis]);
      point.lerpVectors(a,b,u);
      if (!accept(point)) continue;
      const n = normals['get'+transverse](i)*(1-u)+normals['get'+transverse](k)*u;
      const value = point[across]+n*expand;
      lo = Math.min(lo,value); hi = Math.max(hi,value);
    }
  }
  assert.ok(hi>lo, 'empty cable cross-section');
  return (hi-lo)/mPerPixel;
}

// KGM-B/F and Greisch, fib, e-mosty. Independent references are in the round-two report.
// Survey datums inferred from photographs are printed separately from source-backed tolerances.
function structureDimensions(t, id, objects, bridge) {
  const yss = id === 'yss', bogazici = id === 'bogazici';
  const mesh = part => objects.find(o => o.name.endsWith('_' + part));
  const tower = mesh('tower'), road = mesh('road'), girder = mesh('paint');
  const halfSpan = bridge.half;
  const measures = [];

  function vertices(object) {
    const position = object.geometry.attributes.position;
    return Array.from({length: position.count}, (_, i) =>
      new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
  }

  function measure(label, value, target) {
    const reference = target == null ? ' (tahmin)' : ' / ' + target;
    measures.push(label + '=' + value.toFixed(2) + reference);
    if (target != null) {
      assert.ok(Math.abs(value - target) <= Math.abs(target) * 0.03 + 0.003,
        id + ' ' + label + ' ' + value + ' vs ' + target);
    }
  }

  function surface(object, origin, direction) {
    const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction), 0, 2000);
    const hit = ray.intersectObject(object, false)[0];
    assert.ok(hit, 'missing dimensional surface at ' + origin);
    return hit.point;
  }

  function width(object, centre, axis) {
    const direction = [0, 0, 0];
    direction[axis] = 1;
    return surface(object, centre, direction).distanceTo(surface(object, centre, direction.map(v => -v)));
  }

  if (bogazici) {
    const z = 620.1;
    const roadY = surface(road, [7,120,z], [0,-1,0]).y;
    const inside = [7,roadY-2,z];
    measure('Ortaköy box width', width(girder,inside,0), 3.0);
    measure('Ortaköy steel box depth', width(girder,inside,1), 3.87);
    measure('Ortaköy road-to-soffit depth', roadY-surface(girder,inside,[0,-1,0]).y, 4.2);
  }

  // Accessors are compressed and nodes can have local transforms. Measure in bridge metres.
  const legs = vertices(tower);
  const tops = yss ? legs.concat(vertices(mesh('crown'))) : legs;
  const stations = [-1, 1].map(side => {
    const bounds = new THREE.Box3().setFromPoints(tops.filter(p => p.z * side > 0));
    return (bounds.max.z + bounds.min.z) / 2;
  });
  measure('span', stations[1] - stations[0], yss ? 1408 : bogazici ? 1074 : 1090);
  const deckSection = [girder, mesh('edge')].filter(Boolean).flatMap(vertices).filter(p => Math.abs(p.z) < 20 && p.y < 81);
  measure('deck width', 2 * new THREE.Box3().setFromPoints(deckSection).max.x, yss ? 58.5 : bogazici ? 33.4 : 39.4);

  const tip = new THREE.Box3().setFromPoints(tops).max.y;
  measure('tower tip MSL', tip, yss ? 329.9 : bogazici ? 165 : null);
  for (const side of [-1, 1]) {
    const base = new THREE.Box3().setFromPoints(legs.filter(p => p.z * side < 0)).min.y;
    measure('foot MSL ' + side, base, yss ? (side < 0 ? 8 : 12) : null);
    measure('tower height with cap ' + side, tip - base, yss ? (side < 0 ? 321.9 : 317.9) : bogazici ? 165 : 102.1);
  }

  for (const station of [0, halfSpan]) {
    const roadHeight = surface(road, [yss ? 14 : 4, 180, -station], [0, -1, 0]).y;
    measure('road MSL ' + station, roadHeight, station === 0 ? (yss ? 78.5 : 67) : bogazici ? 58.94 : null);
    const underside = surface(girder, [1.31, 0, -station + 0.01], [0, 1, 0]).y;
    measure('underside ' + station, underside, station === 0 ? (yss ? 73 : 64) : bogazici ? 55.94 : null);
  }

  if (yss) {
    const legX = height => 6.75 + (307 - height) * Math.tan(Math.PI / 30);
    for (const [height, target] of [[8.4, 18], [304.2, null]]) {
      measure('triangular section ' + height, width(tower, [legX(height), height, halfSpan], 0), target);
    }
    measure('steel cap section at 320.8', width(mesh('crown'), [6.75, 320.8, halfSpan], 0), null);

    // Leg axis in the asymmetric triangle sits 56% of its section in from the outer edge.
    function axisAt(height) {
      const centre = [legX(height), height, halfSpan];
      return surface(tower, centre, [1, 0, 0]).x - 0.56 * width(tower, centre, 0);
    }
    measure('leg inclination deg', Math.atan((axisAt(10) - axisAt(200)) / 190) * 180 / Math.PI, 6);
    measure('concrete top', new THREE.Box3().setFromPoints(legs).max.y, 304.6);

    const beam = mesh('concrete');
    const beamTop = surface(beam, [0, 66, halfSpan], [0, -1, 0]).y;
    measure('lower beam top', beamTop, 61);
    measure('beam centre depth', beamTop - surface(beam, [0, 40, halfSpan], [0, 1, 0]).y, 6.5);
    const endX = legX(61) - 0.05;
    measure('beam end depth', beamTop - surface(beam, [endX, 40, halfSpan], [0, 1, 0]).y, 11);
    measure('upper beam bottom', surface(mesh('crown'), [0, 250, halfSpan], [0, 1, 0]).y, 268);
  } else {
    const legX = bogazici ? 16.8 : 19.7, base = bogazici ? 4.5 : 62.9;
    for (const [height, target] of [[base + 0.6, bogazici ? 5.2 : 5], [164.4, 3]]) {
      const centre = [legX, height, halfSpan + 0.03];
      measure('leg width ' + height, width(tower, centre, 0), target);
      measure('leg depth ' + height, width(tower, centre, 2), bogazici ? 7 : 4);
    }
    for (const height of bogazici ? [51, 105, 155] : [108, 154]) {
      const sill = surface(tower, [0.69, height - 7, halfSpan], [0, 1, 0]).y;
      const top = surface(tower, [0.69, height + 7, halfSpan], [0, -1, 0]).y;
      measure('portal sill', sill, null);
      measure('portal top', top, null);
      if (bogazici) measure('portal depth (photo estimate)', top-sill, 7);
    }
    if (id === 'fsm') {
      measure('box depth', surface(road, [4,80,0], [0,-1,0]).y -
        surface(girder, [4,50,0], [0,1,0]).y, 3);
      const flange = vertices(girder).filter(p => Math.abs(p.z)<4 && Math.abs(p.y-64)<0.015);
      measure('flat soffit width', new THREE.Box3().setFromPoints(flange).getSize(new THREE.Vector3()).x, 23.8);
    }
  }
  t.diagnostic('decoded GLB m: ' + measures.join(', '));
}
