// Putting repaired city tiles into an assets folder (tools/assets/city_install.py): all or nothing, never through a link. On made-up tiles in a temporary folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../tools/assets/city_install.py', import.meta.url)), env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 9)']).status === 0);
const skip = python ? false : 'no python3 ≥ 3.9 on this machine';
const sha = (b) => createHash('sha256').update(b).digest('hex'), WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'city-install-'));
process.on('exit', () => fs.rmSync(WORK, { recursive: true, force: true }));
const put = (root, file, data) => { const f = path.join(root, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return f; };
const install = (...args) => { const r = spawnSync(python, [SCRIPT, ...args], { encoding: 'utf8', env }); return { code: r.status, text: r.stdout + r.stderr }; };
/** Everything below a folder: { path: contents }. */
const all = (root) => Object.fromEntries(fs.readdirSync(root, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(root, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]));

// two tiles of İstanbul (files in assets/ist only, rows in Türkiye's index too) and two of Türkiye; one of each is repaired, Türkiye's second as well
const row = (i, bytes) => ({ i, j: 0, bytes, tris: bytes * 2, buildings: 3, minX: i }), level = (tiles) => ({ version: 1, levels: [{ level: 0, dir: 'l0', tiles }] });
const REPAIRED = { ist: [1], tr: [10, 11] };
function tree(name) {
  const root = path.join(WORK, name);
  for (const [map, ids] of [['ist', [1, 2]], ['tr', [10, 11]]]) for (const i of ids) {
    put(root, `assets/${map}/city/l0/${i}_0.glb`, `old ${i}`);
    put(root, `assets/${map}/city/l0/${i}_0.json`, JSON.stringify(row(i, 5)));
  }
  put(root, 'assets/ist/city/index.json', JSON.stringify(level([row(1, 5), row(2, 5)])));
  put(root, 'assets/tr/city/index.json', JSON.stringify(level([row(1, 5), row(2, 5), row(10, 5), row(11, 5)])));
  return root;
}
const SET = path.join(WORK, 'set'), first = tree('first');
put(SET, 'varlik.tsv', ['path\told\tnew\told_sha256\tnew_sha256\treason', ...Object.entries(REPAIRED).flatMap(([map, ids]) => ids.map((i) => {
  put(SET, `assets/${map}/city/l0/${i}_0.glb`, `new tile ${i}`);
  return [`assets/${map}/city/l0/${i}_0.glb`, 5, 10, sha(`old ${i}`), sha(`new tile ${i}`), 'test'].join('\t');
}))].join('\n') + '\n');
for (const [map, ids] of Object.entries(REPAIRED)) put(SET, `karo-${map}.json`, JSON.stringify({ index_sha256: sha(fs.readFileSync(path.join(first, `assets/${map}/city/index.json`))), tiles: ids.map((i) => ({ level: 0, old: row(i, 5), new: row(i, 10) })) }));

test('a fitting folder gets every file and index row, and a second run changes nothing', { skip }, () => {
  const root = tree('fits'), before = all(root), other = path.join(WORK, 'hard-link.glb');
  fs.linkSync(path.join(root, 'assets/tr/city/l0/10_0.glb'), other);
  assert.equal(install(root, '--set', SET, '--dry').code, 0);
  assert.deepEqual(all(root), before, '--dry writes nothing');
  const run = install(root, '--set', SET), after = all(root);
  assert.equal(run.code, 0, run.text);
  const rows = (map) => JSON.parse(after[`assets/${map}/city/index.json`]).levels[0].tiles.map((t) => [t.i, t.bytes, t.tris]);
  assert.deepEqual(rows('ist'), [[1, 10, 20], [2, 5, 10]]);
  assert.deepEqual(rows('tr'), [[1, 10, 20], [2, 5, 10], [10, 10, 20], [11, 10, 20]], 'Türkiye lists İstanbul\'s tiles too');
  assert.equal(after['assets/tr/city/l0/10_0.glb'], 'new tile 10');
  assert.equal(JSON.parse(after['assets/tr/city/l0/10_0.json']).bytes, 10);
  assert.equal(after['assets/ist/city/l0/2_0.glb'], 'old 2');
  assert.equal(fs.readFileSync(other, 'utf8'), 'old 10', 'a hard link elsewhere keeps the old file');
  assert.deepEqual(Object.keys(after), Object.keys(before), 'nothing is left behind');
  assert.equal(install(root, '--set', SET).code, 0);
  assert.deepEqual(all(root), after);
});

test('a run that was cut off is finished by the next one', { skip }, () => {
  const root = tree('cut'), whole = tree('whole');
  put(root, 'assets/tr/city/l0/11_0.glb', 'new tile 11');
  assert.equal(install(root, '--set', SET).code, 0);
  assert.equal(install(whole, '--set', SET).code, 0);
  assert.deepEqual(all(root), all(whole));
});

test('one file or row that does not fit: an error, and nothing is written', { skip }, () => {
  for (const [name, change, says] of [
    ['other-file', (root) => put(root, 'assets/tr/city/l0/11_0.glb', 'a third one'), /11_0\.glb: another file/],
    ['no-file', (root) => fs.rmSync(path.join(root, 'assets/ist/city/l0/1_0.glb')), /1_0\.glb: missing/],
    ['other-row', (root) => put(root, 'assets/tr/city/index.json', JSON.stringify(level([row(1, 5), row(2, 5), row(10, 5), row(11, 7)]))), /row l0 11_0 is another one[^]*put that set in first/],
  ]) {
    const root = tree(name);
    change(root);
    const before = all(root), run = install(root, '--set', SET);
    assert.equal(run.code, 1, `${name}: ${run.text}`);
    assert.match(run.text, says);
    assert.match(run.text, /nothing written/);
    assert.deepEqual(all(root), before, name);
  }
});

test('assets that are a link are not written through', { skip }, () => {
  const real = tree('real'), before = all(real);
  for (const [name, link] of [['linked', 'assets'], ['linked-map', 'assets/tr'], ['linked-level', 'assets/tr/city/l0']]) {
    const root = path.join(WORK, name);
    fs.mkdirSync(path.dirname(path.join(root, link)), { recursive: true });
    if (link !== 'assets') { fs.cpSync(path.join(real, 'assets'), path.join(root, 'assets'), { recursive: true }); fs.rmSync(path.join(root, link), { recursive: true }); }
    fs.symlinkSync(path.join(real, link), path.join(root, link));
    const run = install(root, '--set', SET);
    assert.equal(run.code, 1, run.text);
    assert.match(run.text, /nothing written: .* is a link to /);
    assert.deepEqual(all(real), before, name);
  }
});

test('a wrong call ends with 2', { skip }, () => {
  const root = tree('call'), before = all(root);
  for (const args of [[root, '--set', SET, '--map', 'trr'], [root, '--set', SET, '--map', 'sf'], [path.join(root, 'assets/tr'), '--set', SET], [root, '--set', root]]) assert.equal(install(...args).code, 2, args.join(' '));
  assert.deepEqual(all(root), before);
});
