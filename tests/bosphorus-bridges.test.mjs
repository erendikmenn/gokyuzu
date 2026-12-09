// Generated assets are optional in a source checkout. Uses the pinned tools/assets decoder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { readGlb } from '../tools/assets/lib/glb.mjs';
import { createCollision } from '../src/world-sf/landmark-collision.js';

const dir = new URL('../assets/ist/landmarks/', import.meta.url);
const local = name => new URL(name, dir);
const jsonFile = url => JSON.parse(fs.readFileSync(url));
const bridges = jsonFile(new URL('../data/ist/bridges.json', import.meta.url)).bridges;
const budgets = {
  bogazici: [[130000,12],[25000,10],[4000,6],[1500,6]],
  fsm: [[130000,12],[25000,10],[4000,6],[1500,6]],
  yss: [[160000,13],[30000,10],[5000,6],[1800,6]],
};
const roadTop = { bogazici: 67, fsm: 67, yss: 78.5 };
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
      if (node.name.endsWith('_ribbon')) attribute('normal', 'NORMAL');
      const face = new draco.DracoInt32Array(), indices = [];
      for (let i = 0; i < m.num_faces(); i++) {
        dec.GetFaceFromMesh(m, i, face);
        indices.push(face.GetValue(0), face.GetValue(1), face.GetValue(2));
      }
      geometry.setIndex(indices);
      const obj = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({side: THREE.DoubleSide}));
      obj.name = node.name;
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
    else grid.addBox(...p.c, ...p.h, p.yaw || 0, meta.id);
  }
  return grid;
}

// A point inside the short axis of a structural section sees a mesh skin on BOTH sides.
// Clipping the rays to the local section prevents a distant tower from closing an empty portal.
function section(meshList, at, axis, range) {
  return [-1,1].every(sign => {
    const ray = new THREE.Raycaster(new THREE.Vector3(...at), new THREE.Vector3(...axis).multiplyScalar(sign), 0, range);
    return ray.intersectObjects(meshList, false).length > 0;
  });
}

for (const [id, limits] of Object.entries(budgets)) {
  test(id + ' GLB budgets, lanes, clearance and mesh/collision sections', {skip: !fs.existsSync(local(id+'.glb'))}, async t => {
    const meta = jsonFile(local(id+'.json')), b = bridges.find(b => b.id === id);
    const indexed = jsonFile(local('index.json')).landmarks.find(d => d.id === id);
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
    const variants = jsonFile(new URL('../assets/phone-variants.json', import.meta.url));
    assert.equal(variants['assets/ist/landmarks/'+id+'.glb'], 'assets/ist/landmarks/'+id+'.phone.glb');
    const sizes = file => {
      const {json,bin} = readGlb(fs.readFileSync(file));
      return json.images.filter(i => i.mimeType === 'image/ktx2').map(i => {
        const pos = json.bufferViews[i.bufferView].byteOffset || 0;
        return Math.max(bin.readUInt32LE(pos+20),bin.readUInt32LE(pos+24));
      });
    };
    assert.ok(Math.max(...sizes(local(id+'.glb'))) > 1024);
    assert.equal(Math.max(...sizes(phone)),1024);

    const objects = await meshes(local(id+'.glb')), hit = collision(meta);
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
    const lx = yss ? 39.5+(6.75-39.5)*150/307 : id==='bogazici' ? 16.8 : 19.7;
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
    const medium = (await meshes(local(id+'_lod1.glb'))).find(o => o.name.endsWith('_ribbon')).geometry;
    const widths = [];
    for (const d of [1000,2000,3000,4000]) {
      const g = d < 1800 ? ribbons : medium;
      const p = g.attributes.position, n = g.attributes.normal;
      const mPerPixel = 2*d*Math.tan(Math.PI/6)/1080;
      const t = Math.max(0,Math.min(1,(d-2500)/1500));
      const expand = mPerPixel*0.5*(1-t*t*(3-2*t));
      const widthAt = f => {
        const target = probeCap.a[1]+f*(probeCap.b[1]-probeCap.a[1]), zs = [];
        for (let j=0; j<g.index.count; j+=3) {
          for (let edge=0; edge<3; edge++) {
            const a=g.index.getX(j+edge), b=g.index.getX(j+(edge+1)%3);
            if ((p.getY(a)>target)===(p.getY(b)>target)) continue;
            const u=(target-p.getY(a))/(p.getY(b)-p.getY(a));
            const x=p.getX(a)+(p.getX(b)-p.getX(a))*u;
            const z=p.getZ(a)+(p.getZ(b)-p.getZ(a))*u;
            if (Math.abs(z-probeCap.a[2])>4 || Math.abs(x-probeCap.a[0])>4) continue;
            zs.push(z+expand*(n.getZ(a)+(n.getZ(b)-n.getZ(a))*u));
          }
        }
        assert.ok(zs.length >= 2, 'no card across the sample height');
        return (Math.max(...zs)-Math.min(...zs))/mPerPixel;
      };
      const width = Math.min(...[0.1,0.5,0.9].map(widthAt));
      assert.ok(width>=0.98, 'subpixel break in broadside ribbon at '+d+' m: '+width);
      widths.push(width.toFixed(2));
    }
    t.diagnostic(checked+' mesh/collision probes passed, '+bytes+' bytes in desktop LODs; '+dem.length+' DEM stations; ribbon widths in pixels at 1/2/3/4 km '+widths.join('/'));
  });
}
