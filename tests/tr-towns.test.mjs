// Towns and monuments across the country (tools/geo/tr/towns): what can be hit stands where it is drawn and is as high as it should be.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { assetsAt } from '../src/maps/tr-grid.js';
import { createUtm } from '../src/maps/utm.js';

const file = path => new URL('../'+path, import.meta.url);
const json = path => JSON.parse(readFileSync(file(path)));
const obst = key => file('assets/tr/city/obst/'+key+'.bin.gz');
const { buildings } = json('data/tr/city-overrides.json');
const { scenes } = json('data/tr/city-scenes.json');
const { towns } = json('data/tr/towns.json');
const index = existsSync(file('assets/tr/city/index.json')) ? json('assets/tr/city/index.json') : null;

// Highest solid within r metres. A cell belongs to a solid of the table; tops are above the ground at the solid's anchor.
function highest(x, z, r) {
  let top = 0;
  for (let i = Math.floor((x-r)/1000); i <= Math.floor((x+r)/1000); i++) for (let j = Math.floor((z-r)/1000); j <= Math.floor((z+r)/1000); j++) {
    if (!existsSync(obst(i+'_'+j))) continue;
    const b = gunzipSync(readFileSync(obst(i+'_'+j)));
    assert.equal(b.toString('ascii', 0, 4), 'OBS1');
    const n = b.readUInt32LE(12), cell = b.readFloatLE(16), w = b.readUInt16LE(20), h = b.readUInt16LE(22), at = 24+n*12;
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const s = b.readUInt16LE(at+(v*w+u)*2);
      if (s && Math.hypot(i*1000+(u+.5)*cell-x, j*1000+(v+.5)*cell-z) < r) top = Math.max(top, b.readFloatLE(24+(s-1)*12+8));
    }
  }
  return top;
}

test('Every correction names its source or is a plain fact of the survey', () => {
  for (const [id, b] of Object.entries(buildings)) {
    assert.match(id, /^p?[nwr]\d+/);
    const measured = b.skip || b.minarets || b.h || b.parts || [...b.kit ?? [], ...b.with ?? []].some(k => k.at || k.h);
    if (measured) assert.ok(b.source, id+' has a size or a place, or is left out, without a source (or "estimate")');
  }
  for (const s of scenes) assert.ok(towns.some(t => t.id === s.town), s.name);
  assert.equal(new Set(towns.map(t => t.id)).size, towns.length);
});

// [what, x, z, radius, height, tolerance]: published heights, see `source` in data/tr/city-overrides.json
const LANDMARKS = [
  ['Edirne Selimiye minarets', -202661, -70658, 60, 70.9, 1.5],
  ['Sabancı Merkez Camii minarets', 576363, 416897, 70, 99, 1.5],
  ['Muğdat Camii minarets', 512841, 445660, 70, 81, 1.5],
  ['Çanakkale Şehitler Abidesi', -232642, 109892, 20, 41.7, 1],
  ['Lefkoşa Selimiye minarets', 413958, 632254, 50, 49, 2],
  ['Yivli Minare', 164210, 454777, 8, 38, 1],
  ['Yeşil Kubbe', 318392.7, 337700.3, 4, 25, 1.5],
  ['Selçuklu Kulesi', 317328, 335734, 30, 163, 6],
  ['Efes theatre', -135891, 344140, 80, 30, 5],
];
for (const [name, x, z, r, h, d] of LANDMARKS) {
  const key = Math.floor(x/1000)+'_'+Math.floor(z/1000);
  test(name+' can be hit at '+h+' m', { skip: !existsSync(obst(key)) }, () => {
    const top = highest(x, z, r);
    assert.ok(Math.abs(top-h) <= d, 'highest solid '+top.toFixed(1));
    for (const level of [0, 1, 2]) {                     // and it is drawn that high, near and far
      const [i, j] = level ? [x, z].map(v => Math.floor(v/1000/level)) : [x, z].map(v => 2*Math.floor(v/1000));
      const tile = index.levels[level].tiles.find(t => t.i === i && t.j === j);
      assert.ok(tile?.maxY >= h-d-1, 'level '+level+' reaches '+tile?.maxY);
    }
  });
}

test('Balloons and the sky over the valleys stay free', { skip: !existsSync(obst('515_235')) }, () => {
  assert.ok(highest(515082, 235627, 250) < 60, 'fairy chimneys only');
});

// Middle of the court (largest circle inside the mapped outline) and a radius that ends before the walls and their houses.
const COURTS = [['Kızkalesi', 475038, 485023.7, 14], ['Çeşme', -226863.3, 301531.5, 12], ['Bozcaada', -245322.7, 133475, 10]];
for (const [name, x, z, r] of COURTS) {
  test(name+' castle is a ring of walls, not a block', { skip: !existsSync(obst(Math.floor(x/1000)+'_'+Math.floor(z/1000))) }, () => {
    assert.ok(highest(x, z, r) < 7, 'court covered at '+highest(x, z, r).toFixed(1));
    assert.ok(highest(x, z, 60) >= 8, 'walls '+highest(x, z, 60).toFixed(1));
  });
}

test('Remains on Nemrut stay below the statues', { skip: !existsSync(obst('866_274')) }, () => {
  const altar = highest(866938, 274093, 12);
  assert.ok(altar > 0 && altar < 4, 'stepped altar '+altar.toFixed(1));
});

for (const [key, b] of Object.entries(json('data/tr/bridges.json').bridges)) {
  test(b.name+' has no second deck from the general rule', () => {
    const dx = Math.sin(b.heading), dz = -Math.cos(b.heading);
    for (const s of [-600, -200, 0, 200, 600]) assert.equal(highest(b.x+dx*s, b.z+dz*s, 40), 0, key+' '+s);
  });
}

test('Every town of the list stands on the map', { skip: !index }, () => {
  const utm = createUtm('EPSG:32635'), e0 = 665970.929, n0 = 4543471.274, tiles = index.levels[1].tiles;
  for (const t of towns.filter(t => !t.pins)) {
    const [e, n] = utm.fwd(t.lon, t.lat), x = e-e0, z = n0-n;
    if (assetsAt(x, z)) continue;                          // İstanbul's own files (Yalova)
    assert.ok(tiles.some(q => Math.hypot(q.i*1000+500-x, q.j*1000+500-z) < Math.max(900, t.radius)), t.name+' is empty');
  }
});

// Anchors of the solids and places of the trees against the ground that the airfields keep for themselves (tools/geo/tr/city.py, protected).
test('No house and no tree stands on an airfield', { skip: !index || !existsSync(file('assets/tr/airports/exclusions.json')) }, () => {
  const zones = Object.entries(json('assets/tr/airports/exclusions.json').airports).flatMap(([icao, a]) => a.zones.map(ring => ({ icao, ring,
    x0: Math.min(...ring.map(p => p[0])), x1: Math.max(...ring.map(p => p[0])), z0: Math.min(...ring.map(p => p[1])), z1: Math.max(...ring.map(p => p[1])) })));
  const inside = (x, z, ring) => { let odd = false; for (let i = 0, j = ring.length-1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j]; if (b > z !== d > z && x < (c-a)*(z-b)/(d-b)+a) odd = !odd; } return odd; };
  const seen = new Set(), found = {};
  const look = (path, size, points) => { for (const q of zones) for (let i = Math.floor(q.x0/size); i <= Math.floor(q.x1/size); i++)
    for (let j = Math.floor(q.z0/size); j <= Math.floor(q.z1/size); j++) { const f = file(path(i, j)); if (!existsSync(f)) continue; seen.add(String(f));
      for (const [x, z] of points(readFileSync(f))) if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && inside(x, z, q.ring)) found[q.icao] = (found[q.icao] || 0)+1; } };
  look((i, j) => 'assets/tr/city/obst/'+i+'_'+j+'.bin.gz', 1000, raw => { const b = gunzipSync(raw);
    return Array.from({ length: b.readUInt32LE(12) }, (_, k) => [b.readFloatLE(24+k*12), b.readFloatLE(28+k*12)]); });
  look((i, j) => 'assets/tr/city/trees/'+i+'_'+j+'.bin', 2000, b => Array.from({ length: b.readUInt32LE(12) }, (_, k) => [b.readFloatLE(16+k*12), b.readFloatLE(20+k*12)]));
  assert.ok(seen.size > 3, 'no tile near an airfield was read');
  assert.deepEqual(found, {});
});

// Drawn as building=yes without a height: the storeys rule for homes made towers of 33 to 65 m of them (tools/geo/tr/towns/uses.py).
// Two storeys are 6.7 m, a hipped roof adds up to 3.4 m.
test('Cafés, baths, schools and water tanks are no towers', { skip: !index }, () => {
  for (const [name, x, z, most] of [['Cumhuriyet Lezzet Dünyası', 315174.4, 101469.8, 10.5], ['Riva Cafe', 316565.4, 101522.8, 10.5],
    ['Narlıdere Atatürk Kültür Merkezi', -166263, 293743, 12], ['Ada Gazinosu', -153205.7, 290157.6, 12], ['Hançerli Medresesi', 11778.1, 93981.8, 10.5],
    ['Şifa Sultan Hamamı', 317504.6, 338116.7, 10.5], ['Meydan Hamamı', 905713.1, -74680.7, 10.5], ['a detached house in Lefkoşa', 412525.5, 633145.6, 14],
    ['a water tank in İzmir', -160278, 280948, 14], ['a nursery school in Ankara', 316710.2, 100463.8, 10.5],
    ['Big Chefs', 168914, 458834.9, 10.5], ['Pir Sultan Abdal Cemevi', 333706.4, 115935.1, 12], ['Külliye, offices', 329708.5, 107501.3, 18]]) {
    const top = highest(x, z, 4);
    assert.ok(top > 2 && top < most, name+': '+top.toFixed(1)+' m');
  }
});

// OpenStreetMap draws some houses twice, or a restaurant inside the block it is in: two sets of walls in one place flicker.
test('No house stands inside another of the same outline', { skip: !index }, () => {
  for (const [name, x, z] of [['Köfteci Yusuf', 326914, 103945], ['Eskişehir', 134290, 133975], ['İzmir', -153152, 293987], ['Trabzon', 907868, -74253]]) {
    const i = Math.floor(x/1000), j = Math.floor(z/1000), b = gunzipSync(readFileSync(file('assets/tr/city/obst/'+i+'_'+j+'.bin.gz')));
    const all = Array.from({ length: b.readUInt32LE(12) }, (_, k) => [b.readFloatLE(24+k*12), b.readFloatLE(28+k*12)]).filter(p => Math.hypot(p[0]-x, p[1]-z) < 150);
    assert.ok(all.length > 3, name+' is empty');
    for (const [k, p] of all.entries()) for (const q of all.slice(k+1)) assert.ok(Math.hypot(p[0]-q[0], p[1]-q[1]) > .5, name+' '+p.map(Math.round));
  }
});

test('Three great mosques of Ankara have four minarets', { skip: !index }, () => {
  for (const [name, h, corners] of [['Beştepe Millet Camii', 59.3, [[330038, 107623], [330006, 107552], [329929, 107587], [329961, 107657]]],
    ['Ahmet Hamdi Akseki Camii', 66, [[326728, 110146], [326758, 110210], [326810, 110185], [326780, 110121]]],
    ['Melike Hatun Camii', 56, [[334435, 106306], [334466, 106374], [334517, 106352], [334486, 106283]]]])
    for (const [x, z] of corners) assert.ok(Math.abs(highest(x, z, 7)-h) < 2, name+' '+x+' '+z+': '+highest(x, z, 7).toFixed(1));
});

// 145 m across: as one cylinder of full height it stopped an aircraft in the clear air over its flank.
test('The mound on Nemrut is a cone for collisions too', { skip: !index }, () => {
  const top = highest(866846, 274160, 8), flank = highest(866846, 274160-52, 6);
  assert.ok(top > 27 && top < 31.5, 'top '+top.toFixed(1)+' m');   // (over the ground of the terrain data, 2,174.7 m there; the tip stands at 2,206 m)
  assert.ok(flank < 5, 'flank '+flank.toFixed(1)+' m');
});

// The running path round the park is mapped as a closed line: it once kept the whole park free of trees.
test('Kültürpark in İzmir has trees', { skip: !existsSync(file('assets/tr/city/trees/-77_145.bin')) }, () => {
  const b = readFileSync(file('assets/tr/city/trees/-77_145.bin')); let n = 0;
  for (let k = 0; k < b.readUInt32LE(12); k++) n += Math.hypot(b.readFloatLE(16+k*12)+153271, b.readFloatLE(20+k*12)-290050) < 200;
  assert.ok(n > 150, n+' trees within 200 m of the middle');
});

// OpenStreetMap has 517 to 994 buildings in the 3 x 3 km around these centres; the outlines of overture.py make them towns.
test('Centres that OpenStreetMap leaves empty are full of houses', { skip: !index }, () => {
  const utm = createUtm('EPSG:32635'), tiles = new Map(index.levels[1].tiles.map(t => [t.i+'_'+t.j, t.buildings]));
  for (const [id, least] of Object.entries({ mersin: 4000, denizli: 6500, adana: 9000, samsun: 2800, elazig: 4300 })) {
    const t = towns.find(t => t.id === id), [e, n] = utm.fwd(t.lon, t.lat), i = Math.floor((e-665970.929)/1000), j = Math.floor((4543471.274-n)/1000);
    let count = 0;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) count += tiles.get((i+a)+'_'+(j+b)) || 0;
    assert.ok(t.outlines, id);
    assert.ok(count >= least, t.name+': '+count+' buildings');
  }
});

test('Building meshes of the country fit the download budget', { skip: !existsSync(file('assets/tr/city/index.json')) }, () => {
  const ist = new Set(json('assets/ist/city/index.json').levels.flatMap(l => l.tiles.map(t => l.level+':'+t.i+'_'+t.j)));
  const own = json('assets/tr/city/index.json').levels.flatMap(l => l.tiles.filter(t => !ist.has(l.level+':'+t.i+'_'+t.j)).map(t => ({ level: l.level, ...t })));
  const bytes = own.reduce((n, t) => n+t.bytes, 0);
  assert.ok(bytes < 1200e6, (bytes/1e6).toFixed(0)+' MB');           // 1.05e9 before the outlines of 62 towns
  // One tile is what a pilot waits for: 1 km of the densest old town still has to arrive in time.
  for (const t of own) assert.ok(t.bytes < [1.75e6, .65e6, .45e6, .02e6][t.level], t.level+' '+t.i+'_'+t.j+' '+t.bytes);
});
