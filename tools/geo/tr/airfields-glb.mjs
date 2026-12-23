// <icao>_buildings.glb of the Turkish airfields: the raw meshes of airfields_buildings.py, Draco-compressed, with the
// shared KTX2 textures (one download and one GPU copy for all fields) and the façade layer of airfields-facade.mjs.
//
//   node tools/geo/tr/airfields-glb.mjs ltbr lcen ...      node tools/geo/tr/airfields-glb.mjs --all --jobs 5
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readGlb, writeGlb } from '../../assets/lib/glb.mjs';
import { appendPrimitive, detailGlb, dracoEncoder } from '../airport-detail.mjs';
import { facades } from './airfields-facade.mjs';
import { isBare } from './terminal/recipes.mjs';
import { loadRegionalTerrain } from '../../../tests/tr-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'assets/tr/airports');
const SHARED = path.join(DIR, 'shared');
const DRACO = 'KHR_draco_mesh_compression', BASIS = 'KHR_texture_basisu';

// materials the façade layer may use although the plain building does not (name: colour, roughness, metalness)
const EXTRA = {
  metal_white: [[.72, .73, .74], .35, .6], metal_grey: [[.32, .33, .34], .45, .7], steel_dark: [[.06, .065, .07], .5, .6],
  concrete: [[.42, .41, .38], .9, 0], paint_white: [[.8, .8, .78], .5, 0], paint_red: [[.55, .035, .03], .45, .1],
  glass_cab: [[.05, .09, .1], .04, .5], stone: [[.55, .46, .34], .88, 0], stone_dark: [[.3, .25, .19], .9, 0],
  copper: [[.36, .2, .11], .5, .55], roof_tile: [[.36, .1, .05], .75, 0], paint_navy: [[.02, .03, .07], .6, 0],
  lamp_sign: [[.86, .86, .83], .5, 0],                       // letters: white by day, lit at night
  lamp_box: [[.06, .065, .07], .5, .6], lamp_red: [[.6, .03, .02], .5, 0], lamp_blue: [[.03, .14, .5], .5, 0], lamp_yellow: [[.85, .55, .04], .5, 0], lamp_orange: [[.85, .3, .02], .5, 0],
  // the terminals modelled one by one
  paint_blue: [[.03, .12, .4], .5, .1], paint_yellow: [[.78, .5, .03], .5, 0], brick: [[.27, .085, .05], .85, 0], timber: [[.12, .066, .038], .75, 0],
  roof_red: [[.34, .035, .035], .42, .35], roof_white: [[.76, .77, .77], .5, .05], slate: [[.12, .14, .155], .5, .3], bronze: [[.165, .14, .12], .55, .35],
  stone_pale: [[.6, .54, .45], .9, 0], stone_grey: [[.21, .21, .21], .9, 0],
};
const TEXTURED = { fac_terminal: ['fac_terminal', 'fac_terminal_e', .32, .35], roof_membrane: ['roof_membrane', null, .85, 0],
  roof_metal: ['roof_metal', null, .45, .6], fac_hangar: ['fac_hangar', null, .45, .55],
  fac_hangar_door: ['fac_hangar_door', null, .5, .4], fac_glass: ['fac_glass', 'fac_glass_e', .12, .5] };
const GLOW = { glass_cab: [.35, .45, .4], lamp_warm: [.9, .85, .7], lamp_sign: [.95, .92, .84],
  lamp_red: [.95, .08, .05], lamp_blue: [.1, .35, 1], lamp_yellow: [1, .68, .1], lamp_orange: [1, .42, .06] };

/** Textures no field here had so far: taken from the other regions' files, never encoded again. */
function shareTextures() {
  const from = [['ist', ['fac_office', 'fac_office_e', 'fac_garage', 'fac_garage_e', 'fac_cargo', 'fac_glass', 'fac_glass_e']]];
  for (const [region, names] of from) for (const n of names) {
    const to = path.join(SHARED, n+'.ktx2');
    if (!fs.existsSync(to)) fs.copyFileSync(path.join(ROOT, 'assets', region, 'airports/shared', n+'.ktx2'), to);
  }
  const wanted = ['fac_mil_stucco', 'fac_mil_stucco_e', 'fac_mil_hangar', 'flag_tr'].filter(n => !fs.existsSync(path.join(SHARED, n+'.ktx2')));
  if (!wanted.length) return;
  const { json, bin } = readGlb(fs.readFileSync(path.join(ROOT, 'assets/sf/airports/kngz_buildings.glb')));
  for (const n of wanted) {
    const image = json.images.find(i => i.name === n && i.bufferView != null), view = json.bufferViews[image.bufferView];
    fs.writeFileSync(path.join(SHARED, n+'.ktx2'), bin.subarray(view.byteOffset || 0, (view.byteOffset || 0)+view.byteLength));
  }
}

function materials(defs) {
  const images = [], textures = [];
  const texture = file => {
    const name = file.replace(/\.\w+$/, ''), uri = `shared/${name}.ktx2`;
    let k = images.findIndex(i => i.uri === uri);
    if (k < 0) {
      if (!fs.existsSync(path.join(SHARED, name+'.ktx2'))) throw new Error('No shared texture '+name);
      k = images.push({ mimeType: 'image/ktx2', name, uri })-1;
      textures.push({ sampler: 0, extensions: { [BASIS]: { source: k } } });
    }
    return { index: k };
  };
  const list = [];
  const push = (name, map, glow, colour, roughnessFactor, metallicFactor) => {
    const m = { doubleSided: !/^lamp_(?!warm)/.test(name), name,   // (letters glow to the front only)
      pbrMetallicRoughness: { roughnessFactor, metallicFactor } };
    if (map) m.pbrMetallicRoughness.baseColorTexture = texture(map);
    else m.pbrMetallicRoughness.baseColorFactor = [...colour, 1];
    if (glow) { m.emissiveFactor = [1, 1, 1]; m.emissiveTexture = texture(glow); }
    else if (GLOW[name]) m.emissiveFactor = GLOW[name];
    list.push(m);
  };
  for (const [name, [map, glow, colour, rough, metal]] of Object.entries(defs)) push(name, map, glow, colour, rough, metal);
  for (const [name, [map, glow, rough, metal]] of Object.entries(TEXTURED)) if (!defs[name]) push(name, map, glow, null, rough, metal);
  for (const [name, [colour, rough, metal]] of Object.entries(EXTRA)) if (!defs[name]) push(name, null, null, colour, rough, metal);
  return { list, images, textures };
}

/** Leave out what no primitive uses. */
function prune(gltf) {
  const prims = gltf.meshes.flatMap(m => m.primitives);
  const mats = [...new Set(prims.map(p => p.material))].sort((a, b) => a-b), at = new Map(mats.map((m, i) => [m, i]));
  for (const p of prims) p.material = at.get(p.material);
  gltf.materials = mats.map(m => gltf.materials[m]);
  const refs = gltf.materials.flatMap(m => [m.pbrMetallicRoughness.baseColorTexture, m.emissiveTexture]).filter(Boolean);
  const tex = [...new Set(refs.map(r => r.index))].sort((a, b) => a-b), to = new Map(tex.map((t, i) => [t, i]));
  for (const r of refs) r.index = to.get(r.index);
  gltf.images = tex.map(t => gltf.images[t]);
  gltf.textures = tex.map((t, i) => ({ sampler: 0, extensions: { [BASIS]: { source: i } } }));
}

let land;
/** How far the ground falls below the anchor of a building (m): there its walls reach further down than modelled. */
function fall(meta, o) {
  const b = meta.buildings.find(b => b.poly?.length > 2 && Math.hypot(b.anchor[0]-o.at[0], b.anchor[1]-o.at[2]) < .1);
  if (!b) return 0;
  land ||= loadRegionalTerrain().fly;
  const [ox, oz] = meta.origin, at = land(o.at[0]+ox, o.at[2]+oz);
  let low = at;
  b.poly.forEach(([x, z], i) => {
    const [u, v] = b.poly[(i+1)%b.poly.length], n = Math.ceil(Math.hypot(u-x, v-z)/6);
    for (let k = 0; k < n; k++) low = Math.min(low, land(x+(u-x)*k/n+ox, z+(v-z)*k/n+oz));
  });
  return at-low;
}

export async function field(icao, { write = true } = {}) {
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, '_cache', icao+'.mesh.json')));
  const blob = fs.readFileSync(path.join(DIR, '_cache', icao+'.mesh.bin'));
  const meta = JSON.parse(fs.readFileSync(path.join(DIR, icao+'.json')));
  const { list, images, textures } = materials(raw.materials);
  const gltf = { asset: { version: '2.0', generator: 'tools/geo/tr/airfields-glb.mjs' }, extensionsUsed: [DRACO, BASIS],
    extensionsRequired: [DRACO, BASIS], scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: list,
    textures, images, samplers: [{ magFilter: 9729, minFilter: 9987 }], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] };
  const module = await dracoEncoder(), binary = [];
  let triangles = 0;
  for (const o of raw.objects) {
    if (isBare(meta.icao, o.name)) o.prims = [];
    const deep = fall(meta, o)+.3, foot = -(o.prims.length ? Math.max(...o.prims.map(p => {
      const v = new Float32Array(blob.buffer.slice(blob.byteOffset+p.at, blob.byteOffset+p.at+p.n*32));
      let most = 0;
      for (let i = 1; i < v.length; i += 8) most = Math.max(most, -v[i]);
      return most;
    })) : 0);
    const primitives = o.prims.map(({ mat, at, n, tris }) => {
      const v = new Float32Array(blob.buffer.slice(blob.byteOffset+at, blob.byteOffset+at+n*32));
      const batch = { position: [], normal: [], tex: [],
        indices: new Uint32Array(blob.buffer.slice(blob.byteOffset+at+n*32, blob.byteOffset+at+n*32+tris*12)) };
      for (let i = 0; i < n*8; i += 8) {
        batch.position.push(v[i], v[i+1] < foot+.01 && foot < -1.5 ? Math.min(foot, -deep) : v[i+1], v[i+2]);
        batch.normal.push(v[i+3], v[i+4], v[i+5]);
        batch.tex.push(v[i+6], v[i+7]);
      }
      triangles += tris;
      return appendPrimitive(gltf, binary, list.findIndex(m => m.name === mat), batch, module);
    });
    const node = { name: o.name, translation: o.at, extras: { kind: o.kind } };
    if (primitives.length) node.mesh = gltf.meshes.push({ name: o.name, primitives })-1;
    if (Math.abs(o.yaw) > 1e-6) node.rotation = [0, Math.sin(o.yaw/2), 0, Math.cos(o.yaw/2)];
    gltf.scenes[0].nodes.push(gltf.nodes.push(node)-1);
  }
  let data = writeGlb(gltf, Buffer.concat(binary)), extra = 0;
  if (facades.wants(meta)) {
    const detail = await detailGlb(data, meta, 'facades', facades);
    ({ data } = detail);
    extra = detail.stats.triangles;
  }
  const { json, bin } = readGlb(data);
  prune(json);
  data = writeGlb(json, bin);
  if (write) {
    const file = path.join(DIR, icao+'_buildings.glb');
    fs.writeFileSync(file+'.tmp', data);
    fs.renameSync(file+'.tmp', file);
  }
  return { icao, objects: raw.objects.length, triangles, facades: extra, bytes: data.length, data };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), all = args.includes('--all'), k = args.indexOf('--jobs');
  const jobs = k < 0 ? 4 : +args[k+1];
  const byHand = new Set(['ltfm', 'ltfj', 'ltba', 'ltac', 'ltbj']);   // (terminals modelled one by one, built with Blender)
  const names = (all ? fs.readdirSync(path.join(DIR, '_cache')).filter(f => f.endsWith('.mesh.json')).map(f => f.slice(0, -10)).sort()
    : args.filter((a, i) => /^[a-z0-9-]+$/.test(a) && !a.startsWith('--') && (k < 0 || i !== k+1))).filter(n => !byHand.has(n));
  if (names.length > 8 && !process.send) {
    shareTextures();
    const parts = Array.from({ length: jobs }, (_, j) => names.filter((_, i) => i%jobs === j));
    const codes = await Promise.all(parts.map(p => new Promise(done => fork(fileURLToPath(import.meta.url), p).on('exit', done))));
    process.exitCode = codes.some(Boolean) ? 1 : 0;
  } else {
    shareTextures();
    for (const n of names) {
      const r = await field(n);
      console.log(`${n}: ${r.objects} objects, ${r.triangles} + ${r.facades} triangles, ${Math.round(r.bytes/1024)} KB`);
    }
  }
}
