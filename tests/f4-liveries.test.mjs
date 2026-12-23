// The seven paints of the F-4: order and names of the menu, packages and menu pictures there, the parts a paint hides exist in
// the model and in its stand-in, sizes inside the budget, none in the public asset pack, every traced photograph credited.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { withheldLivery } from '../tools/assets/lib/public-liveries.mjs';

const at = (p) => new URL('../' + p, import.meta.url), dir = 'assets/aircraft/f4/', size = (p) => fs.statSync(at(p)).size;
if (!fs.existsSync(at(dir + 'liveries.json'))) { console.log('SKIP F-4 paints: no assets/aircraft/f4'); process.exit(0); }
const index = JSON.parse(fs.readFileSync(at(dir + 'liveries.json'), 'utf8')), ids = Object.keys(index);
assert.deepEqual(ids, ['panterler', '50yil', 'ataturk', '60yil', 'nato70', 'panter', 'kamuflaj']);
assert.deepEqual(ids.filter((id) => index[id].default), ['panterler']);
const names = (f) => new Set(glbJson(fs.readFileSync(at(dir + f))).nodes.map((n) => n.name)), nodes = names('f4.glb'), far = names('f4_lod.glb'), phone = JSON.parse(fs.readFileSync(at('assets/phone-variants.json'), 'utf8'));
for (const [id, l] of Object.entries(index)) {
  assert.ok(l.name.length <= 24 && l.name[0] === l.name[0].toLocaleUpperCase('tr'), l.name);
  assert.ok(l.swatch.length === 2 && l.swatch.every((c) => /^#[0-9a-f]{6}$/.test(c)), id);
  for (const n of l.hide ?? []) assert.ok(nodes.has(n) && far.has(n), `${id} hides ${n}, near and far away`);
  const g = glbJson(fs.readFileSync(at(dir + l.url)));
  assert.deepEqual(g.materials.map((m) => m.name).sort(), ['skin', 'skin_lod'], id);
  assert.ok(g.images.every((i) => i.mimeType === 'image/ktx2'), `${id}: not compressed, run tools/assets/textures.mjs --only aircraft/f4`);
  assert.ok(size(dir + l.url) < 2.6e6, `${id}: ${size(dir + l.url)} bytes`);
  const small = l.url.replace('.glb', '.phone.glb');
  assert.ok(phone[dir + l.url] === dir + small || JSON.stringify(phone).includes(small), `${id}: no phone copy`);
  assert.ok(size(dir + small) < .75e6, `${id} phone: ${size(dir + small)} bytes`);
  assert.ok(withheldLivery(`aircraft/f4/${l.url}`), `${id} must stay out of the public pack`);
  const shot = `renders/aircraft/f4/thumb_${id}.jpg`;
  assert.ok(fs.existsSync(at(shot)) && size(shot) > 15000, 'menu picture: blender/aircraft/f4/build.py --thumb');
}
for (const [f, most] of [['f4.glb', 5.5e6], ['f4.phone.glb', 1.8e6], ['f4_cockpit.glb', 2.25e6], ['f4_cockpit.phone.glb', .5665e6], ['f4_lod.glb', .65e6]]) assert.ok(size(dir + f) < most, `${f}: ${size(dir + f)} bytes`);
const licence = fs.readFileSync(at('ASSETS-LICENSE.md'), 'utf8');
for (const photo of ['54046936718', '48382664702', '48382661727', 'F-4E_Terminator_77-0303', '77-0288_F-4E_Phantom_Turkish_Air_Force_Konya', '8543012', '53877372465']) assert.ok(licence.includes(photo), photo);
console.log('PASS F-4 paints: seven packages, phone copies, menu pictures, licences');
