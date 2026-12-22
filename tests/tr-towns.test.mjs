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
    const measured = b.h || b.parts || [...b.kit ?? [], ...b.with ?? []].some(k => k.at || k.h);
    if (measured) assert.ok(b.source, id+' has a size or a place without a source (or "estimate")');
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

test('Building meshes of the country fit the download budget', { skip: !existsSync(file('assets/tr/city/index.json')) }, () => {
  const ist = new Set(json('assets/ist/city/index.json').levels.flatMap(l => l.tiles.map(t => l.level+':'+t.i+'_'+t.j)));
  const own = json('assets/tr/city/index.json').levels.flatMap(l => l.tiles.filter(t => !ist.has(l.level+':'+t.i+'_'+t.j)).map(t => ({ level: l.level, ...t })));
  const bytes = own.reduce((n, t) => n+t.bytes, 0);
  assert.ok(bytes < 1050e6, (bytes/1e6).toFixed(0)+' MB');
  // One tile is what a pilot waits for: 1 km of the densest old town still has to arrive in time.
  for (const t of own) assert.ok(t.bytes < [1.75e6, .65e6, .45e6, .02e6][t.level], t.level+' '+t.i+'_'+t.j+' '+t.bytes);
});
