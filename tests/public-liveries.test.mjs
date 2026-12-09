// Published display-team liveries (owner's decision 2026-12-09; ASSETS-LICENSE.md "Display-team liveries"): the public
// asset pack's livery rule (tools/assets/lib/public-liveries.mjs) and the repository's livery modules
// (blender/aircraft/<id>/liveries/, blender/common/brand.py).
// Run: node tests/public-liveries.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PUBLIC_LIVERIES, publicLiveryOf, withheldLivery, publicLiveryIndex, scanAllows, withoutPublicLiveryPaths, extraScanTerms } from '../tools/assets/lib/public-liveries.mjs';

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
check('other files are not liveries', !withheldLivery('aircraft/f16/f16.glb') && !withheldLivery('aircraft/nf5/nf5.phone.glb') && !publicLiveryOf('aircraft/f16/f16.glb'));
const ix = { soloturk: { name: 'SoloTürk', url: 'f16_livery_soloturk.glb', default: true }, thy: { name: 'X', url: 'f16_livery_thy.glb' } };
const pix = publicLiveryIndex('f16', ix);
check('livery index: only the published entries stay', Object.keys(pix).join() === 'soloturk' && pix.soloturk.default === true);
check('livery index of an aircraft without published liveries: empty', Object.keys(publicLiveryIndex('a320neo', ix)).length === 0);

// ---- trademark scan: the team / air force names only, only in those files
const T = [/\bTHY\b/, /turkish/i, /t[üu]rk hava/i, /technic/i, /star alliance/i, /\bcoke\b|_coke\b|coca.?cola/i, /solo.?t[üu]rk/i, /y[ıi]ld[ıi]zlar/i];
const pub = 'assets/aircraft/nf5/liveries.json';
check('scan: team and air force names allowed in a published livery file',
  [1, 2, 6, 7].every((i) => scanAllows(pub, T[i])) && scanAllows('assets/aircraft/f16/f16_livery_soloturk.glb', 'TURKISH'));
check('scan: airline / other marks still caught in a published livery file',
  [0, 3, 4, 5].every((i) => !scanAllows(pub, T[i])) && !scanAllows(pub, 'Technic') && !scanAllows(pub, 'Star Alliance'));
check('scan: nothing allowed elsewhere', T.every((re) => !scanAllows('assets/aircraft/f16/f16.glb', re)) &&
  !scanAllows('assets/aircraft/a320neo/liveries.json', T[1]) && !scanAllows('aircraft/nf5/liveries.json', T[1]));

const pvText = JSON.stringify({ 'assets/aircraft/f16/f16_livery_soloturk.glb': 'assets/aircraft/f16/f16_livery_soloturk.phone.glb',
  'assets/aircraft/nf5/nf5_livery_turkishstars.glb': 'assets/aircraft/nf5/nf5_livery_turkishstars.phone.glb',
  'assets/aircraft/a320neo/a320neo_livery_thy.glb': 'x', 'assets/aircraft/f16/f16.glb': 'assets/aircraft/f16/f16.phone.glb' });
const cut = withoutPublicLiveryPaths(pvText);
check('phone-variants.json: the published livery paths are cut before the scan, nothing else',
  !/turkish|soloturk/i.test(cut) && cut.includes('a320neo_livery_thy.glb') && cut.includes('f16.phone.glb'), cut);
const live = path.join(ROOT, 'assets', 'phone-variants.json');
if (fs.existsSync(live)) {
  const pv = JSON.parse(fs.readFileSync(live, 'utf8'));
  for (const k of Object.keys(pv)) if (withheldLivery(k.replace(/^assets\//, ''))) delete pv[k];
  check('the built phone-variants.json passes the scan terms once the published paths are cut',
    !T.some((re) => re.test(withoutPublicLiveryPaths(JSON.stringify(pv)))));
}
check('scan: airline names stay forbidden in the published livery files',
  extraScanTerms(pub).some((re) => re.test('Turkish Airlines')) && extraScanTerms(pub).some((re) => re.test('Türk Hava Yolları')) &&
  extraScanTerms('assets/aircraft/f16/f16.glb').length === 0);

// ---- the livery modules live in the repository and are the default paint of their aircraft
for (const [ac, ids] of Object.entries(PUBLIC_LIVERIES)) for (const id of ids) {
  const p = path.join(ROOT, 'blender', 'aircraft', ac, 'liveries', `${id}.py`);
  const src = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  check(`${ac}/${id}: module in git, default: True, fan-depiction note`, src && /'default':\s*True/.test(src) && /unofficial\s+fan depiction/.test(src));
}
const py = spawnSync('python3', ['-I', path.join(ROOT, 'blender', 'common', 'brand.py'), 'liveries', 'f16'], { env: { ...process.env, GOKYUZU_BRAND: 'off' }, encoding: 'utf8' });
if (!py.error) {   // (no python3: skipped)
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
