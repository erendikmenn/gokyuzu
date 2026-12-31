// tools/build/prune_js.mjs: which files a deploy removes from the bucket. The world map (js/dunya-2712-v1/) and the files of
// the staging 403 page (js/irtifa-winter-*) live under js/ too, listed by no deploy: they must survive every prune.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { plan, isChunk, RETAIN_DAYS } from '../tools/build/prune_js.mjs';

const DAY = 864e5, now = Date.UTC(2026, 11, 31);
const map = ['map.json', 'map/000024d78158a1a586b7c6b0.bin', 'map-worker.js', 'flight.wasm', 'libs/draco/gltf/draco_decoder.wasm',
  'assets/aircraft/a350/a350.glb'].map((f) => `js/dunya-2712-v1/${f}`).concat('js/irtifa-winter-0123456789abcdef0123.js', 'js/irtifa-winter-0123456789abcdef0123.webp');
const marker = (days, chunks) => ({ key: `js/_deploys/${days}.json`, at: now - days * DAY, chunks });

assert.ok(isChunk('js/main-AAAA.js') && isChunk('js/flight-AAAA.wasm'));
for (const k of [...map, 'js/_deploys/1.json', 'js/', 'src/a.js']) assert.ok(!isChunk(k), k);

// stale chunks go, the current deploy and the one before it (last.js) stay, and so does the map
{
  const markers = [marker(RETAIN_DAYS + 20, ['old.js']), marker(RETAIN_DAYS + 10, ['prev.js']), marker(RETAIN_DAYS + 1, ['last.js'])];
  const jsKeys = ['js/new.js', 'js/last.js', 'js/prev.js', 'js/old.js', 'js/stray.wasm', ...markers.map((m) => m.key), ...map];
  const p = plan({ now, current: ['new.js'], markers, jsKeys, legacyKeys: [] });
  assert.deepEqual(p.del.sort(), ['js/_deploys/27.json', 'js/_deploys/17.json', 'js/old.js', 'js/prev.js', 'js/stray.wasm'].sort());
}
// an older deploy stays for RETAIN_DAYS after the next one replaced it
{
  const markers = [marker(RETAIN_DAYS + 20, ['old.js']), marker(RETAIN_DAYS + 10, ['prev.js']), marker(RETAIN_DAYS - 1, ['last.js'])];
  const p = plan({ now, current: ['new.js'], markers, jsKeys: ['js/new.js', 'js/last.js', 'js/prev.js', 'js/old.js', ...map], legacyKeys: [] });
  assert.deepEqual(p.del.sort(), ['js/_deploys/27.json', 'js/old.js']);
}
// no deploy record at all, and a map directory of a later version
{
  const p = plan({ now, current: ['new.js'], markers: [], jsKeys: ['js/new.js', 'js/stray.js', ...map, 'js/dunya-9999-v2/map.json'], legacyKeys: [] });
  assert.deepEqual(p.del, ['js/stray.js']);
}

// the whole script against a stand-in for the AWS CLI: the delete request itself names no map file
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-test-'));
  try {
    fs.mkdirSync(path.join(tmp, 'dist/js'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'dist/js/new.js'), '');
    fs.writeFileSync(path.join(tmp, 'keys.json'), JSON.stringify(['js/new.js', 'js/stray.js', ...map]));
    fs.writeFileSync(path.join(tmp, 'aws'), `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), dir = ${JSON.stringify(tmp)};
if (a[1] === 'list-objects-v2') console.log(a[a.indexOf('--prefix') + 1] === 'js/' ? fs.readFileSync(dir + '/keys.json', 'utf8') : 'null');
else if (a[1] === 'delete-objects') fs.appendFileSync(dir + '/deleted', fs.readFileSync(a[a.indexOf('--delete') + 1].slice(7), 'utf8') + '\\n');
else if (a[1] === 'cp') fs.readFileSync(0);
else process.exit(9);
`, { mode: 0o755 });
    const script = fileURLToPath(new URL('../tools/build/prune_js.mjs', import.meta.url));
    const r = spawnSync(process.execPath, [script, 's3://test-bucket', '--dist', path.join(tmp, 'dist')],
      { encoding: 'utf8', env: { ...process.env, PATH: `${tmp}${path.delimiter}${process.env.PATH}` } });
    assert.equal(r.status, 0, r.stderr);
    const deleted = fs.readFileSync(path.join(tmp, 'deleted'), 'utf8').trim().split('\n').flatMap((l) => JSON.parse(l).Objects.map((o) => o.Key));
    assert.deepEqual(deleted, ['js/stray.js']);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
console.log('prune_js: OK');
