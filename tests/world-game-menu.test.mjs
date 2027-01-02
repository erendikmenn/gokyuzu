// Real World menu and staged directory. No server, WebGL or audio.
import assert from 'node:assert/strict';
import { gameDirectory } from './world-game-directory.mjs';
import { Ev } from './small-dom.mjs';
import { setupMenuPage, showMenu } from './world-menu-fixture.mjs';

setupMenuPage('?map=world&telemetry=0');
globalThis.irtifaStageGame = true;
const directory = gameDirectory(), unexpected = [];
let intercept;
globalThis.fetch = async (url, options) => {
  const { origin, pathname } = new URL(url.url || url, document.baseURI);
  if (origin === location.origin && pathname.startsWith('/js/dunya-2712-v1/'))
    return directory.respond(pathname, options?.headers?.Range, intercept);
  if (origin === location.origin && pathname === '/online') return new Response(null, { status: 404 });      // (does this home server have rooms? it has none)
  if (origin !== 'null' || !/\/(build\.json$|(?:assets|renders)\/aircraft\/)/.test(pathname)) unexpected.push(pathname);
  return new Response(null, { status: 404 });
};

const { MAPS, loadMap } = await import('../src/maps/index.js');
assert.deepEqual(directory.reads, []);
const { map, spawns } = await loadMap('world');
const { box,choice,labels,selected:active } = await showMenu({map,spawns},Object.values(MAPS),loadMap);
assert.deepEqual(active.map(b=>b.textContent),['Dünya']);
const from = box.querySelector('.gkm-world-input'), to = box.querySelector('.gkm-world-dest');
assert.deepEqual(labels, ['Dünya', 'San Francisco', 'İstanbul']);
assert.equal(box.querySelector('.gkm-plan').hidden, false);
assert.equal(from.hidden, false);
assert.equal(to.hidden, false);
assert.match(from.querySelector('input').value, /^LTFM/);
assert.ok(!directory.reads.some(s => s.endsWith('names.json')));

// Run the debounced search on demand. Await its actual callback so a
// rejected lookup or a late response cannot pass by missing a timeout.
function query(side, value) {
  const input = side.querySelector('input');
  input.value = value;
  const timer = globalThis.setTimeout;
  let search;
  globalThis.setTimeout = fn => { search = fn; };
  try { input.dispatchEvent(new Ev('input')); }
  finally { globalThis.setTimeout = timer; }
  return search();
}
const results = side => side.querySelector('.gkm-world-results');
function key(side, key) { side.querySelector('input').dispatchEvent(new Ev('keydown', { key, code: key })); }
async function choose(side, value, code) {
  await query(side, value);
  const hit = results(side).querySelector('button');
  assert.ok(hit?.textContent.includes(code), value);
  await hit.onclick();
  assert.equal(side.querySelector('input').disabled, false);
}

await choose(from, 'ist', 'LTFM');
await choose(to, 'KJFK', 'JFK');
assert.deepEqual(map.fields.map(f => f.id), ['LTFM', 'KJFK']);
assert.equal(directory.reads.filter(s => s.includes('/tiles/')).length, 2);
assert.ok(!directory.reads.some(s => s.endsWith('names.json')));
assert.ok(map.runways.airports.every(a => a.runways.length));
await choose(from, 'Tokyo Haneda', 'RJTT');
await choose(to, 'syd', 'YSSY');
assert.equal(directory.reads.filter(s => s.endsWith('names.json')).length, 1);
assert.deepEqual(map.fields.map(f => f.id), ['RJTT', 'YSSY']);
assert.match(to.textContent, /Varış · .* km/);
console.log('PASS  staged menu, code and name searches, selected pair and lazy tiles');

const original = map.runways;
await query(to, 'Böyle bir meydan yok 12345');
assert.match(results(to).textContent, /Meydan bulunamadı/);
await query(to, 'HND');
assert.equal(results(to).querySelector('button'), null);
key(to, 'Escape');
assert.match(to.querySelector('input').value, /^YSSY/);

intercept = path => path.endsWith('/codes/E.json') ? 503 : 0;
await query(from, 'EGLL');
assert.match(results(from).textContent, /Tekrar dene/);
const hold = Promise.withResolvers(), pending = Promise.withResolvers();
intercept = path => {
  if (path.endsWith('/codes/E.json')) { pending.resolve(); return hold.promise; }
};
const late = query(from, 'EGLL');
await pending.promise;
assert.equal(directory.reads.filter(s => s.endsWith('/codes/E.json')).length, 2);
await query(from, 'KJFK');
hold.resolve();
await late;
assert.ok(!results(from).textContent.includes('EGLL'));
assert.ok(results(from).textContent.includes('KJFK'));
key(from, 'Escape');
assert.match(from.querySelector('input').value, /^RJTT/);
await choose(to, 'LTFD', 'LTFD');
assert.match(results(to).textContent, /iniş pisti bulunamadı/);
assert.equal(map.runways, original);
assert.equal((await loadMap('world')).spawns, map.spawns);
box.querySelector('.gkm-fly').click();
const selected = await choice;
assert.equal(selected.map, 'world');
assert.equal(selected.destination, 'YSSY');
assert.ok(map.spawns.some(s => s.id === selected.spawnId));
assert.deepEqual(unexpected, []);
console.log('PASS  duplicate, retry, stale lookup, Escape and failed landing leave the selected flight intact');
