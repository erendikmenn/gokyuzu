import assert from 'node:assert/strict';
import { createUtm } from '../src/maps/utm.js';
import { existsSync, readFileSync } from 'node:fs';
import { insetTile, imageryUrl, terrainKey } from '../src/world-sf/terrain-address.js';
import { terrainInset as inset } from '../src/maps/tr-grid.js';
import { loadRegionalTerrain } from './tr-data.mjs';

const read = path => new URL('../' + path, import.meta.url);
const path = 'assets/tr/terrain/';
assert.notEqual(terrainKey(11, 1234, 1080), terrainKey(11, 1235, 56));
assert.equal(insetTile(null, 9, 0, 1), null);
assert.equal(insetTile(inset, 3, 1, 1), null);
assert.equal(insetTile(inset, 4, 1, 2), null);
assert.equal(insetTile(inset, 5, 4, 6), null);
assert.deepEqual(insetTile(inset, 12, 676, 712), { L: 8, i: 164, j: 200, base: inset.base });
assert.equal(imageryUrl(path, { inset: insetTile(inset, 4, 2, 2) }), 'assets/ist/terrain/img/0/0_0.webp');
assert.equal(imageryUrl(path, { L: 11, fileL: 10, i: 641, j: 400 }), 'assets/tr/terrain/img/10/641_400.webp');
assert.equal(imageryUrl(path, { L: 10, i: 641, j: 400 }), 'assets/tr/terrain/img/10/641_400.webp');
console.log('PASS high-coordinate tile keys and shared İstanbul addresses');

if (existsSync(read(path + 'index.bin'))) {
  const { mirror, fly, files, nodes } = loadRegionalTerrain();
  for (const url of files) assert.ok(existsSync(read(url)), 'missing tile ' + url);
  for (const n of nodes.values()) {
    if (n.L > 0) assert.ok(nodes.get(terrainKey(n.L-1, n.i>>1, n.j>>1))?.kids);
    if (!n.kids) continue;
    for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) {
      assert.ok(nodes.has(terrainKey(n.L+1, n.i*2+dx, n.j*2+dz)));
    }
  }
  console.log('PASS', nodes.size, 'nodes,', files.size, 'reachable files and all sibling groups');
  // Run the worker's actual height and water queries every 250 m along each route.
  const fields = JSON.parse(readFileSync(process.env.TR_RUNWAYS || read('data/tr/runways.json'))).airports;
  const inherited = new Set(JSON.parse(readFileSync(read('data/ist/runways.json'))).airports.map(f => f.icao));
  const across = ({ ends: [p, q] }, { ends: [u, v] }) => Math.abs((q.x-p.x)*(v.z-u.z)-(q.z-p.z)*(v.x-u.x)) > .05*Math.hypot(q.x-p.x, q.z-p.z)*Math.hypot(v.x-u.x, v.z-u.z);
  const wrong = [], near = (r, x, z) => {      // metres to a runway's centre line
    const [p, q] = r.ends, dx = q.x-p.x, dz = q.z-p.z, t = Math.max(0, Math.min(1, ((x-p.x)*dx+(z-p.z)*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-p.x-dx*t, z-p.z-dz*t);
  };
  for (const f of fields.filter(f => !inherited.has(f.icao) && !f.fictional)) {
    for (const strip of f.runways) {
      const [a, b] = strip.ends;
      let last = null;
      for (let i = 0; i <= 160; ++i) {
        const t = i/160;
        const x = a.x+(b.x-a.x)*t, z = a.z+(b.z-a.z)*t;
        const actual = fly(x, z);
        const [p, q] = [a, b].map(e => e.endElevation ?? e.elevation), wanted = p+(q-p)*t;
        if (last !== null && Math.abs(actual-wanted-last) > .15) wrong.push(f.icao + ' ' + strip.id + ' a step of ' + (actual-wanted-last).toFixed(2) + ' m at ' + [x, z].map(Math.round));
        last = actual-wanted;
        if (mirror.isWater(x, z)) wrong.push(f.icao + ' ' + strip.id + ' under water at ' + [x, z].map(Math.round));
        const crossed = f.runways.some(o => across(o, strip) && near(o, x, z) < 520);   // two surveys, one surface
        if (Math.abs(actual-wanted) > (crossed ? 1 : .06)) wrong.push(f.icao + ' ' + strip.id + ' ' + (actual-wanted).toFixed(2) + ' m off at ' + [x, z].map(Math.round));
      }
    }
  }
  assert.deepEqual(wrong.slice(0, 12), [], wrong.length + ' runway points are not level');
  console.log('PASS level runways on', fields.length, 'airfields');

  // the country against known figures: summits (published heights), lake levels, seas, dry towns
  const utm = createUtm('EPSG:32635'), place = (lon, lat) => { const [e, n] = utm.fwd(lon, lat); return [e-665970.929, 4543471.274-n]; };
  for (const [name, lon, lat, h, off] of [['Ağrı Dağı', 44.2989, 39.7025, 5137, 60], ['Süphan Dağı', 42.8326, 38.9310, 4058, 60], ['Erciyes', 35.4471, 38.5318, 3917, 90],
    ['Kaçkar', 41.1610, 40.8353, 3932, 120], ['Uludağ', 29.2215, 40.0711, 2543, 60], ['Hasan Dağı', 34.1665, 38.1275, 3268, 70], ['Reşko (Cilo)', 44.0005, 37.4843, 4135, 160], ['Trodos', 32.8650, 34.9366, 1952, 60]]) {
    const [x, z] = place(lon, lat);
    let top = 0;
    for (let a = -1200; a <= 1200; a += 60) for (let b = -1200; b <= 1200; b += 60) top = Math.max(top, fly(x+a, z+b));
    assert.ok(top > h-off && top < h+40, `${name}: ${Math.round(top)} m, published ${h} m`);
  }
  for (const [name, lon, lat, h, off] of [['Van Gölü', 42.9, 38.6, 1648, 6], ['Beyşehir Gölü', 31.52, 37.78, 1123, 5], ['Eğirdir Gölü', 30.87, 38.05, 917, 5], ['İznik Gölü', 29.53, 40.43, 85, 4],
    ['Atatürk Baraj Gölü', 38.55, 37.52, 540, 12], ['Keban Baraj Gölü', 39.4, 38.6, 840, 10], ['Sapanca Gölü', 30.25, 40.715, 30, 5],
    ['Çıldır Gölü', 43.25, 41.02, 1959, 8], ['Hazar Gölü', 39.4, 38.48, 1248, 13], ['Burdur Gölü', 30.18, 37.73, 842, 8]]) {
    const [x, z] = place(lon, lat);
    const level = fly(x, z);
    assert.equal(mirror.isWater(x, z), true, name + ' is water');
    assert.ok(Math.abs(level-h) <= off, `${name}: ${level.toFixed(1)} m, published ${h} m`);
  }
  for (const [name, lon, lat] of [['Karadeniz', 36, 42], ['Akdeniz', 32, 35.9], ['Ege', 25.9, 38.8], ['Marmara', 28.1, 40.7], ['Girne açığı', 33.3, 35.5], ['Gazimağusa körfezi', 34.1, 35.2], ['Doğu Karadeniz', 40.5, 41.3]]) {
    const [x, z] = place(lon, lat);
    assert.ok(Math.abs(fly(x, z)) < .5, name + ' at sea level');
    assert.equal(mirror.isWater(x, z), true, name);
  }
  for (const [name, lon, lat] of [['Edirne', 26.555, 41.677], ['Iğdır', 44.044, 39.920], ['Trabzon', 39.7168, 40.995], ['Lefkoşa', 33.362, 35.183], ['Gazimağusa', 33.94, 35.12], ['Hakkâri', 43.74, 37.574],
    ['Kars', 43.095, 40.607], ['Konya', 32.485, 37.871], ['Samsun', 36.325, 41.28], ['Tuz Gölü (tuz düzlüğü)', 33.35, 38.78]]) {
    const [x, z] = place(lon, lat);
    fly(x, z);
    assert.equal(mirror.isWater(x, z), false, name + ' is dry');
  }
  // hills beside a runway's approach stay as high as they are (elevation model, Copernicus GLO-30)
  for (const [name, lon, lat, h] of [['Gazipaşa', 32.3615, 36.3057, 597], ['Siirt', 41.9037, 37.9921, 1047], ['Gökçeada', 25.878, 40.1739, 321], ['Selçuk', 27.3943, 37.9502, 299],
    ['Milas', 27.7007, 37.1504, 298], ['Çaycuma', 32.0944, 41.5428, 231], ['Ordu-Giresun', 38.0097, 40.9712, 250], ['Isparta', 30.3011, 37.836, 1097], ['Gaziemir', 27.1575, 38.3468, 247]]) {
    const at = fly(...place(lon, lat));
    assert.ok(Math.abs(at-h) < 25, `the hill near ${name}: ${Math.round(at)} m, elevation model ${h} m`);
  }
  // the ground goes on beyond the border to the end of the fine tiles (x 1,706 km, z 975 km; GLO-90)
  for (const [x, z, h] of [[1540000, 150000, 1542], [1580000, 300000, 1427], [1620000, -40000, 149], [1650000, 420000, 2219], [1690000, 600000, 1665], [1000000, 940000, 916]]) {
    const at = fly(x, z);
    assert.ok(Math.abs(at-h) < 90, `ground at ${x}, ${z}: ${Math.round(at)} m, elevation model ${h} m`);
  }
  // no hole and no cliff at a seam: neighbouring samples over the whole country
  const box = JSON.parse(readFileSync(read('data/tr/region.json'))).local;
  let count = 0;
  for (let z = box.minZ; z <= box.maxZ; z += 7300) for (let x = box.minX; x <= box.maxX; x += 7300) {
    const h = fly(x, z);
    assert.ok(Number.isFinite(h) && h > -450 && h < 5200, 'ground at ' + [x, z, h]);
    count++;
  }
  console.log('PASS summits, lakes, seas and towns;', count, 'samples without a hole');
  const hubs = ['LTFM', 'LTAC', 'LTBJ'].map(id => fields.find(f => f.icao === id));
  for (let k = 0; k < hubs.length; k++) {
    const a = hubs[k].center, b = hubs[(k+1)%3].center;
    const distance = Math.hypot(b.x-a.x, b.z-a.z);
    let sea = 0, peak = 0, samples = 0;
    for (let i = 0; i <= Math.ceil(distance/250); i++) {
      const t = Math.min(1, 250*i/distance);
      const x = a.x+(b.x-a.x)*t, z = a.z+(b.z-a.z)*t;
      const h = fly(x, z);
      assert.ok(Number.isFinite(h) && h >= -10 && h < 3200);
      if (mirror.isWater(x, z)) sea++;
      peak = Math.max(peak, h);
      samples++;
    }
    assert.ok(peak > 700);
    if (k === 2) assert.ok(sea >= 150, 'İzmir to İstanbul crosses the Sea of Marmara');
    console.log('PASS', hubs[k].icao, 'to', hubs[(k+1)%3].icao, Math.round(distance/1000), 'km,',
      samples, 'samples,', sea, 'wet, peak', Math.round(peak), 'm');
  }
}
