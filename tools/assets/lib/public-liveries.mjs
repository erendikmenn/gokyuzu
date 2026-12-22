// Display-team liveries in the public asset pack (tools/assets/pack_public.mjs), and the pack's trademark scan.
//
// The owner publishes two real display-team liveries with the game and in the pack (decision 2026-12-09): SoloTürk on
// the F-16C and Türk Yıldızları on the NF-5A. They are built from blender/aircraft/<id>/liveries/<name>.py (git) and
// are NOT under CC BY-NC 4.0: ASSETS-LICENSE.md, "Display-team liveries". pack_public builds them afresh from those
// modules (never takes them from assets/), checks their index and phone copies (checkPublicLiveries), and every other
// livery package or index entry (the F-16C's further Turkish paints, local brand files: blender/common/brand.py) stays out.
//
// Paths without a prefix are relative to assets/ (posix), e.g. 'aircraft/f16/f16_livery_soloturk.phone.glb'; pack
// paths start with 'assets/'.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/** aircraft id -> livery ids that go into the pack. */
export const PUBLIC_LIVERIES = Object.freeze({ f16: Object.freeze(['soloturk']), nf5: Object.freeze(['turkishstars']) });

/** How pack_public builds a published livery: the texture script (with --livery <id>, GOKYUZU_TEX_OUT) and the images
 *  it writes, as livery_glb.py material=image pairs (as blender/aircraft/<id>/make_all.sh does). */
export const LIVERY_BUILD = Object.freeze({
  f16: { script: 'blender/aircraft/f16/textures.py', images: (id) => [['skin', `skin_color_${id}.jpg`], ['skin_lod', `skin_color_${id}_lod.jpg`]] },
  nf5: { script: 'blender/aircraft/nf5/textures.py', images: (id) => [['skin', `nf5_color_${id}.jpg`], ['skin_lod', `nf5_color_${id}_lod.jpg`]] },
});

/** Models whose own texture carries real military markings (the KC-135R tanker: Turkish Air Force): not in the pack
 *  until the owner decides so; without them the game draws its plain stand-in tanker. */
const PAINTED = /^refuel\/kc135[^/]*\.glb$/;
const PACKAGE = /^aircraft\/([^/]+)\/([^/]+)_livery_([^/.]+)(\.phone)?\.glb$/;
const INDEX = /^aircraft\/([^/]+)\/liveries\.json$/;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const allowed = (aircraft, id) => own(PUBLIC_LIVERIES, aircraft) && PUBLIC_LIVERIES[aircraft].includes(id);

/** The published display livery a file belongs to: { aircraft, id } for a package GLB (or its phone copy), { aircraft }
 *  for a livery index of an aircraft that has published liveries; null otherwise. */
export function publicLiveryOf(rel) {
  const m = PACKAGE.exec(rel);
  if (m) return m[1] === m[2] && allowed(m[1], m[3]) ? { aircraft: m[1], id: m[3] } : null;
  const i = INDEX.exec(rel);
  return i && own(PUBLIC_LIVERIES, i[1]) ? { aircraft: i[1] } : null;
}

/** True for a livery file that stays out of the pack: any livery package or index that is not a published one. */
export function withheldLivery(rel) {
  if (PAINTED.test(rel)) return true;
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  const isLivery = /_livery_[^/]*\.glb$/i.test(name) || /^liveries\.json$/i.test(name);
  return isLivery && !publicLiveryOf(rel);
}

/** A livery index (parsed liveries.json of `aircraft`) reduced to its published entries. */
export function publicLiveryIndex(aircraft, index) {
  const out = {};
  for (const [id, e] of Object.entries(index || {})) if (allowed(aircraft, id)) out[id] = e;
  return out;
}

/** Problems of the published liveries in a pack about to be written (empty: fine). `has(packPath)`: the file is in the
 *  pack; `index(aircraft)`: the pack's parsed liveries.json of that aircraft, or null; `phone`: the pack's
 *  phone-variants.json. Every published livery: in its index, default: true (the only default), url exactly
 *  <aircraft>_livery_<id>.glb, that package in the pack, mapped one to one to its .phone.glb, which is in the pack. */
export function checkPublicLiveries({ has, index, phone, extra = false }) {
  const bad = [];
  for (const [ac, ids] of Object.entries(PUBLIC_LIVERIES)) {
    const ix = index(ac);
    const where = `assets/aircraft/${ac}/liveries.json`;
    if (!ix || typeof ix !== 'object') { bad.push(`${where} missing`); continue; }
    const keys = Object.keys(ix).sort();
    const listed = extra ? keys.filter((k) => ids.includes(k)) : keys;   // extra: other (local brand) entries allowed
    if (listed.join() !== [...ids].sort().join()) bad.push(`${where}: entries ${keys.join(',') || '(none)'}, expected ${ids.join(',')}`);
    const defaults = keys.filter((k) => ix[k] && ix[k].default === true);
    if (defaults.length !== 1 || !ids.includes(defaults[0])) bad.push(`${where}: default ${defaults.join(',') || '(none)'}, expected exactly one of ${ids.join(',')}`);
    for (const id of ids) {
      const e = ix[id];
      if (!e) continue;
      const url = `${ac}_livery_${id}.glb`;
      if (e.url !== url) { bad.push(`${where}: ${id}.url ${JSON.stringify(e.url)}, expected ${url}`); continue; }
      const glb = `assets/aircraft/${ac}/${url}`, ph = glb.replace(/\.glb$/, '.phone.glb');
      if (!has(glb)) bad.push(`${glb} missing`);
      if (!phone || phone[glb] !== ph) bad.push(`phone-variants.json: ${glb} -> ${phone ? phone[glb] : '(no file)'}, expected ${ph}`);
      else if (!has(ph)) bad.push(`${ph} missing`);
    }
  }
  // one to one both ways: a published phone copy belongs to its own package only (<x>.glb -> <x>.phone.glb)
  for (const [k, v] of Object.entries(phone || {})) {
    const p = typeof v === 'string' && v.startsWith('assets/') ? publicLiveryOf(v.slice(7)) : null;
    if (p && p.id && k !== v.replace(/\.phone\.glb$/, '.glb')) bad.push(`phone-variants.json: ${k} -> ${v}, a published livery's phone copy`);
  }
  return bad;
}

// ------------------------------------------------------------------------------------------------ trademark scan
// company names that must not appear in the pack (checked in every text / metadata chunk, see scan())
export const BRAND_TERMS = [/\bTHY\b/, /turkish/i, /t[üu]rk hava/i, /technic/i, /star alliance/i, /\bcoke\b|_coke\b|coca.?cola/i,
  /solo.?t[üu]rk/i, /y[ıi]ld[ıi]zlar/i];
// long names searched in the raw bytes of every file (a 3-letter pattern would match compressed data by chance)
export const RAW_TERMS = ['Turkish', 'TURKISH', 'Technic', 'TECHNIC', 'Star Alliance', 'STAR ALLIANCE'];
// and in the published livery files: an airline's name next to the air force / team names
const AIRLINE_TERMS = [/airlines?/i, /hava yollar/i, /cargo/i];
const AIRLINE_RAW = ['Airline', 'AIRLINE', 'Cargo', 'CARGO'];

// The exact names a published display livery carries by design (menu name, file and image names, lettering): cut out
// of those files only before the scan, so "Turkish Airlines" or "THY" next to them is still found.
const DISPLAY_NAMES = ['Türk Hava Kuvvetleri', 'TÜRK HAVA KUVVETLERİ', 'Turkish Air Force', 'TURKISH AIR FORCE',
  'Türk Yıldızları', 'TÜRK YILDIZLARI', 'Turkish Stars', 'TURKISH STARS', 'turkishstars', 'SoloTürk', 'SOLOTÜRK',
  'Solo Türk', 'SOLO TÜRK', 'soloturk'];
const cutForms = [...new Set(DISPLAY_NAMES.flatMap((n) => [n, Buffer.from(n, 'utf8').toString('latin1')]))].sort((a, b) => b.length - a.length);
const cutNames = (s) => cutForms.reduce((t, n) => t.split(n).join(' '), s);

/** Text of a JSON index with the published livery package paths cut out: assets/phone-variants.json (and packs.json)
 *  name them by path; nothing else in such a file may carry a team name. */
export function withoutPublicLiveryPaths(text) {
  return text.replace(/(?:assets\/)?aircraft\/[^/"\s]+\/[^/"\s]+_livery_[^/".\s]+(?:\.phone)?\.glb/g, (m) => (publicLiveryOf(m.replace(/^assets\//, '')) ? '' : m));
}

/** Text / metadata of a file where a company name could hide: JSON, text, the GLB JSON chunk and the metadata of the
 *  images embedded in a GLB, KTX2 key/value data, PNG text chunks, JPEG comment / APP segments. */
export function metaText(file, buf) {
  const ext = path.extname(file).toLowerCase();
  if (/\.(json|txt|md|csv|html|js|svg)$/.test(ext) || !ext) return buf.toString('utf8');
  if (ext === '.glb') {
    const n = buf.readUInt32LE(12);
    let s = buf.toString('utf8', 20, 20 + n);
    let json = null;
    try { json = JSON.parse(s); } catch { /* not JSON: its text is still scanned */ }
    const o = 20 + n;
    const bin = o + 8 <= buf.length && buf.readUInt32LE(o + 4) === 0x004e4942 ? buf.subarray(o + 8, o + 8 + buf.readUInt32LE(o)) : null;
    if (json && bin) for (const im of json.images || []) {
      const bv = json.bufferViews && json.bufferViews[im.bufferView];
      const kind = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/ktx2': '.ktx2' }[im.mimeType];
      if (!bv || !kind) continue;
      const off = bv.byteOffset || 0;
      try { s += `\n${metaText(`x${kind}`, bin.subarray(off, off + bv.byteLength))}`; } catch { /* truncated image: raw bytes still scanned */ }
    }
    return s;
  }
  if (ext === '.ktx2') { const off = buf.readUInt32LE(56), len = buf.readUInt32LE(60); return buf.toString('latin1', off, off + len); }
  if (ext === '.png') {
    let s = '';
    for (let o = 8; o + 8 <= buf.length;) {
      const n = buf.readUInt32BE(o), t = buf.toString('latin1', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + n);
      if (t === 'tEXt') s += `\n${d.toString('latin1')}`;
      else if (t === 'zTXt' || t === 'iTXt') s += `\n${pngText(t, d)}`;
      if (t === 'IEND') break;
      o += 12 + n;
    }
    return s;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    let s = '';
    for (let o = 2; o + 4 <= buf.length && buf[o] === 0xff;) { const m = buf[o + 1]; if (m === 0xda) break; const n = buf.readUInt16BE(o + 2); if (m === 0xfe || (m >= 0xe0 && m <= 0xef)) s += buf.toString('latin1', o + 4, o + 2 + n); o += 2 + n; }
    return s;
  }
  return '';
}

/** A zTXt / iTXt chunk as text: keyword, language tags and the (inflated) text; the raw chunk when it does not inflate,
 *  so nothing is skipped. */
function pngText(type, d) {
  const z = d.indexOf(0);
  if (z < 0) return d.toString('latin1');
  const key = d.toString('latin1', 0, z);
  try {
    if (type === 'zTXt') return `${key} ${zlib.inflateSync(d.subarray(z + 2)).toString('latin1')}`;
    const compressed = d[z + 1] === 1;
    const lang = d.indexOf(0, z + 3), tkey = lang < 0 ? -1 : d.indexOf(0, lang + 1);
    if (tkey < 0) return d.toString('latin1');
    const body = d.subarray(tkey + 1);
    return `${key} ${d.toString('utf8', z + 3, tkey)} ${(compressed ? zlib.inflateSync(body) : body).toString('utf8')}`;
  } catch {
    return d.toString('latin1');
  }
}

/** Company names found in one pack file (pack path `rel`, contents `buf`): '<rel>: "<context>"' lines. */
export function scanFile(rel, buf) {
  const hits = [];
  if (!rel.startsWith('assets')) return hits;          // (assets/ and assets-gpl/) the licence / notice texts name the marks they disclaim
  // JSON indexes (phone-variants.json, packs.json) name the published livery packages by path: those paths only
  if (rel.endsWith('.json')) buf = Buffer.from(withoutPublicLiveryPaths(buf.toString('utf8')), 'utf8');
  const display = !!publicLiveryOf(rel.slice(7));
  let t = metaText(rel, buf), raw = buf.toString('latin1');
  if (display) { t = cutNames(t); raw = cutNames(raw); }   // the team / air force names, nothing else
  for (const re of display ? [...BRAND_TERMS, ...AIRLINE_TERMS] : BRAND_TERMS) {
    const m = re.exec(t);
    if (m) hits.push(`${rel}: "${t.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ')}"`);
  }
  for (const w of display ? [...RAW_TERMS, ...AIRLINE_RAW] : RAW_TERMS) if (raw.includes(w)) hits.push(`${rel}: bytes "${w}"`);
  return hits;
}

/** Company names in the pack: files is pack path -> source file. */
export function scan(files) {
  const hits = [];
  for (const [rel, abs] of files) hits.push(...scanFile(rel, fs.readFileSync(abs)));
  return hits;
}
