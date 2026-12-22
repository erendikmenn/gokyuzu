// Published display-team liveries (owner's decision 2026-12-09; ASSETS-LICENSE.md "Display-team liveries"): the public
// asset pack's livery rule (tools/assets/lib/public-liveries.mjs) and the repository's livery modules
// (blender/aircraft/<id>/liveries/, blender/common/brand.py).
// Run: node tests/public-liveries.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PUBLIC_LIVERIES, publicLiveryOf, withheldLivery, publicLiveryIndex, checkPublicLiveries, withoutPublicLiveryPaths, scanFile } from '../tools/assets/lib/public-liveries.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

// ---- which livery files go into the pack
check('published: SoloTürk on the F-16, Türk Yıldızları on the NF-5A',
  JSON.stringify(PUBLIC_LIVERIES) === JSON.stringify({ f16: ['soloturk'], nf5: ['turkishstars'] }));
for (const rel of ['aircraft/f16/f16_livery_soloturk.glb', 'aircraft/f16/f16_livery_soloturk.phone.glb',
  'aircraft/nf5/nf5_livery_turkishstars.glb', 'aircraft/nf5/nf5_livery_turkishstars.phone.glb',
  'aircraft/f16/liveries.json', 'aircraft/nf5/liveries.json']) check(`in the pack: ${rel}`, !withheldLivery(rel) && publicLiveryOf(rel));
for (const rel of ['aircraft/a320neo/a320neo_livery_thy.glb', 'aircraft/b737/b737_livery_thy.phone.glb', 'aircraft/a320neo/liveries.json',
  'aircraft/f16/f16_livery_other.glb', 'aircraft/nf5/f16_livery_soloturk.glb', 'aircraft/f16/sub/f16_livery_soloturk.glb'])
  check(`left out: ${rel}`, withheldLivery(rel));
for (const rel of ['refuel/kc135.glb', 'refuel/kc135.phone.glb', 'refuel/kc135_operator.glb', 'refuel/kc135_lod.glb'])
  check(`left out (real markings in the model's own paint): ${rel}`, withheldLivery(rel) && !publicLiveryOf(rel));
check('other files are not liveries', !withheldLivery('aircraft/f16/f16.glb') && !withheldLivery('aircraft/nf5/nf5.phone.glb') && !publicLiveryOf('aircraft/f16/f16.glb'));
const ix = { soloturk: { name: 'SoloTürk', url: 'f16_livery_soloturk.glb', default: true }, thy: { name: 'X', url: 'f16_livery_thy.glb' } };
const pix = publicLiveryIndex('f16', ix);
check('livery index: only the published entries stay', Object.keys(pix).join() === 'soloturk' && pix.soloturk.default === true);
check('livery index of an aircraft without published liveries: empty', Object.keys(publicLiveryIndex('a320neo', ix)).length === 0);

// ---- pack check of the published liveries (checkPublicLiveries, run by pack_public before the ZIP is written)
const good = {
  f16: { soloturk: { name: 'SoloTürk', url: 'f16_livery_soloturk.glb', default: true } },
  nf5: { turkishstars: { name: 'Türk Yıldızları', url: 'nf5_livery_turkishstars.glb', default: true } },
};
const allFiles = new Set(['assets/aircraft/f16/f16_livery_soloturk.glb', 'assets/aircraft/f16/f16_livery_soloturk.phone.glb',
  'assets/aircraft/nf5/nf5_livery_turkishstars.glb', 'assets/aircraft/nf5/nf5_livery_turkishstars.phone.glb']);
const goodPv = { 'assets/aircraft/f16/f16_livery_soloturk.glb': 'assets/aircraft/f16/f16_livery_soloturk.phone.glb',
  'assets/aircraft/nf5/nf5_livery_turkishstars.glb': 'assets/aircraft/nf5/nf5_livery_turkishstars.phone.glb' };
const pc = (over = {}) => checkPublicLiveries({ has: (r) => (over.files || allFiles).has(r), index: (ac) => (ac in (over.index || {}) ? over.index[ac] : good[ac]), phone: over.phone || goodPv });
check('pack check: the complete set passes', pc().length === 0, pc());
check('pack check: missing index fails', pc({ index: { f16: null } }).some((b) => /f16\/liveries\.json missing/.test(b)));
check('pack check: an old index without default: true fails', pc({ index: { f16: { soloturk: { url: 'f16_livery_soloturk.glb' } } } }).some((b) => /default/.test(b)));
check('pack check: a second default fails', pc({ index: { nf5: { ...good.nf5, x: { url: 'nf5.glb', default: true } } } }).length >= 1);
check('pack check: a url other than the exact package fails', pc({ index: { f16: { soloturk: { url: 'f16.glb', default: true } } } }).some((b) => /url/.test(b)));
check('pack check: missing package or phone copy fails',
  pc({ files: new Set([...allFiles].filter((f) => !f.endsWith('soloturk.phone.glb'))) }).some((b) => /phone\.glb missing/.test(b)) &&
  pc({ files: new Set([...allFiles].filter((f) => !f.endsWith('turkishstars.glb'))) }).some((b) => /turkishstars\.glb missing/.test(b)));
check('pack check: another package mapped to a published phone copy fails (one to one both ways)',
  pc({ phone: { ...goodPv, 'assets/aircraft/nf5/nf5.glb': 'assets/aircraft/nf5/nf5_livery_turkishstars.phone.glb' } }).some((b) => /nf5\.glb ->/.test(b)));
check('pack check: no phone mapping (phones would load the full-size package) fails',
  pc({ phone: { 'assets/aircraft/nf5/nf5_livery_turkishstars.glb': goodPv['assets/aircraft/nf5/nf5_livery_turkishstars.glb'] } }).some((b) => /phone-variants/.test(b)));

// ---- trademark scan, through the scan the pack runs (scanFile): team / air force names only, only in those files
function jpegWithComment(text) {   // SOI, COM segment, EOI: enough for the metadata reader
  const c = Buffer.from(text, 'latin1');
  const seg = Buffer.alloc(4); seg[0] = 0xff; seg[1] = 0xfe; seg.writeUInt16BE(c.length + 2, 2);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg, c, Buffer.from([0xff, 0xd9])]);
}
function glbWith(imageName, jpeg) {   // a livery-package-like GLB with one embedded JPEG
  const bin = Buffer.concat([jpeg, Buffer.alloc((4 - (jpeg.length % 4)) % 4)]);
  const json = { asset: { version: '2.0' }, buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: jpeg.length }],
    images: [{ name: imageName, mimeType: 'image/jpeg', bufferView: 0 }] };
  let js = Buffer.from(JSON.stringify(json), 'utf8'); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (t, b) => { const x = Buffer.alloc(8); x.writeUInt32LE(b.length, 0); x.writeUInt32LE(t, 4); return Buffer.concat([x, b]); };
  return Buffer.concat([h, ch(0x4e4f534a, js), ch(0x004e4942, bin)]);
}
const solo = 'assets/aircraft/f16/f16_livery_soloturk.glb';
check('scan: a published package with team / air force names passes',
  scanFile(solo, glbWith('skin_color_soloturk', jpegWithComment('SoloTürk F-16C, TURKISH AIR FORCE'))).length === 0,
  scanFile(solo, glbWith('skin_color_soloturk', jpegWithComment('SoloTürk F-16C, TURKISH AIR FORCE'))));
for (const bad of ['Turkish Airlines', 'TURKISH AIRLINES livery', 'Türk Hava Yolları', 'THY', 'Turkish Technic', 'Turkish Cargo', 'Star Alliance'])
  check(`scan: "${bad}" in the embedded image metadata of a published package is caught`,
    scanFile(solo, glbWith('skin_color_soloturk', jpegWithComment(`SoloTürk ${bad}`))).length > 0);
{
  const zlib = await import('node:zlib');
  const crcless = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, data, Buffer.alloc(4)]); };
  const png = (chunk) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk, crcless('IEND', Buffer.alloc(0))]);
  const z = crcless('zTXt', Buffer.concat([Buffer.from('Comment\0\0', 'latin1'), zlib.deflateSync(Buffer.from('Turkish Airlines'))]));
  const it = crcless('iTXt', Buffer.concat([Buffer.from('Comment\0\x01\0en\0\0', 'latin1'), zlib.deflateSync(Buffer.from('Türk Hava Yolları'))]));
  check('scan: compressed PNG text (zTXt / iTXt) is inflated and caught', scanFile('assets/x/a.png', png(z)).length > 0 && scanFile('assets/x/b.png', png(it)).length > 0);
}
check('scan: "Turkish" alone is caught in a published package (only the full names are allowed)',
  scanFile(solo, glbWith('skin_color_soloturk', jpegWithComment('Turkish paint'))).length > 0);
check('scan: the same names are caught in any other file', scanFile('assets/aircraft/f16/f16.glb', glbWith('skin_color', jpegWithComment('SoloTürk'))).length > 0 &&
  scanFile('assets/aircraft/a320neo/liveries.json', Buffer.from('{"x":{"name":"Turkish Air Force"}}')).length > 0);
check('scan: published livery index with its names passes, an airline name in it does not',
  scanFile('assets/aircraft/nf5/liveries.json', Buffer.from(JSON.stringify(good.nf5))).length === 0 &&
  scanFile('assets/aircraft/nf5/liveries.json', Buffer.from(JSON.stringify({ turkishstars: { name: 'Türk Yıldızları / Turkish Airlines' } }))).length > 0);

const pvText = JSON.stringify({ ...goodPv, 'assets/aircraft/a320neo/a320neo_livery_thy.glb': 'x', 'assets/aircraft/f16/f16.glb': 'assets/aircraft/f16/f16.phone.glb' });
const cutPv = withoutPublicLiveryPaths(pvText);
check('phone-variants.json: the published livery paths are cut before the scan, nothing else',
  !/turkish|soloturk/i.test(cutPv) && cutPv.includes('a320neo_livery_thy.glb') && cutPv.includes('f16.phone.glb'), cutPv);
check('phone-variants.json with the published entries passes the scan', scanFile('assets/phone-variants.json', Buffer.from(JSON.stringify(goodPv))).length === 0);
// the built files of this machine, when there (gitignored assets/)
for (const rel of ['aircraft/f16/f16_livery_soloturk.glb', 'aircraft/f16/f16_livery_soloturk.phone.glb', 'aircraft/nf5/nf5_livery_turkishstars.glb',
  'aircraft/nf5/nf5_livery_turkishstars.phone.glb', 'aircraft/f16/liveries.json', 'aircraft/nf5/liveries.json']) {
  const f = path.join(ROOT, 'assets', rel);
  if (!fs.existsSync(f)) continue;
  let buf = fs.readFileSync(f);
  if (rel.endsWith('liveries.json')) buf = Buffer.from(JSON.stringify(publicLiveryIndex(rel.split('/')[1], JSON.parse(buf))));
  const hits = scanFile(`assets/${rel}`, buf);
  check(`scan: the built assets/${rel} passes`, hits.length === 0, hits);
}
const live = path.join(ROOT, 'assets', 'phone-variants.json');
if (fs.existsSync(live)) {
  const pv = JSON.parse(fs.readFileSync(live, 'utf8'));
  for (const k of Object.keys(pv)) if (withheldLivery(k.replace(/^assets\//, ''))) delete pv[k];
  const hits = scanFile('assets/phone-variants.json', Buffer.from(JSON.stringify(pv)));
  check('scan: the built phone-variants.json (brand liveries left out) passes', hits.length === 0, hits);
}

// ---- one default per livery index: a repository livery wins over a local brand one (blender/common/brand.py)
const tmp = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'gk-liv-'));
const idxPy = spawnSync('python3', ['-I', '-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'blender', 'common'))}); import brand
p = sys.argv[1]
brand.write_livery_index(p, 'f16', 'demo', {'url': 'f16_livery_demo.glb', 'default': True})
brand.write_livery_index(p, 'f16', 'soloturk', {'url': 'f16_livery_soloturk.glb', 'default': True})
brand.write_livery_index(p, 'f16', 'aaa', {'url': 'f16_livery_aaa.glb', 'default': True})
print(json.dumps(json.load(open(p))))`, path.join(tmp, 'liveries.json')], { encoding: 'utf8' });
check('python3 runs (livery index check)', !idxPy.error, idxPy.error && idxPy.error.message);
if (!idxPy.error) {
  let out = null; try { out = JSON.parse(idxPy.stdout); } catch { /* reported below */ }
  check('livery index: one default, the repository livery (whatever the build order and names)',
    out && Object.keys(out).filter((k) => out[k].default === true).join() === 'soloturk', idxPy.stdout || idxPy.stderr);
}
fs.rmSync(tmp, { recursive: true, force: true });

// ---- the livery modules live in the repository and are the default paint of their aircraft
for (const [ac, ids] of Object.entries(PUBLIC_LIVERIES)) for (const id of ids) {
  const p = path.join(ROOT, 'blender', 'aircraft', ac, 'liveries', `${id}.py`);
  const src = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  check(`${ac}/${id}: module in git, default: True, fan-depiction note`, src && /'default':\s*True/.test(src) && /unofficial\s+fan depiction/.test(src));
}
const py = spawnSync('python3', ['-I', path.join(ROOT, 'blender', 'common', 'brand.py'), 'liveries', 'f16'], { env: { ...process.env, GOKYUZU_BRAND: 'off' }, encoding: 'utf8' });
check('python3 runs (needed by the livery build checks below)', !py.error, py.error && py.error.message);
if (!py.error) {
  const nf = spawnSync('python3', ['-I', path.join(ROOT, 'blender', 'common', 'brand.py'), 'liveries', 'nf5'], { env: { ...process.env, GOKYUZU_BRAND: 'off' }, encoding: 'utf8' });
  check('brand.py builds the published liveries without brand files (GOKYUZU_BRAND=off)',
    py.status === 0 && py.stdout.trim().split('\n').includes('soloturk') && nf.status === 0 && nf.stdout.trim().split('\n').includes('turkishstars'), py.stderr || nf.stderr);
}
const lic = fs.readFileSync(path.join(ROOT, 'ASSETS-LICENSE.md'), 'utf8');
check('ASSETS-LICENSE.md: display-team liveries section, outside CC BY-NC', /## Display-team liveries/.test(lic) && /\*\*not\*\* under CC BY-NC 4\.0/.test(lic));

const bad = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.ok || !r.detail ? '' : ` — ${typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail)}`}`);
console.log(`\n${results.length - bad.length}/${results.length} passed`);
if (bad.length) process.exit(1);
