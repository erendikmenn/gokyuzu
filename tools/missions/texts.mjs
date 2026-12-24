// Every text of the missions a player can read, and what a machine can tell about it (the spelling is read by a person):
//   node tools/missions/texts.mjs [--map tr] [--list]      --list prints them all, one per line
// Texts: titles, briefs, goals, labels, notes of the day over a year, and the lines the systems flash (strings in the source next to say/flash/fail).
// Exit code 1: an open place holder, "undefined"/"NaN", doubled spaces, a missing Turkish letter in a common word, words a tribute may not have, too long.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
/** Common words typed without their Turkish letters, and frequent mistakes. */
const WRONG = [
  [/\b(ucus|ucak|gorev|dus|yuksek|alcak|donus|don(?=\b)|saga|asagi|yukari(?!\p{L})|kopru|agri|dag|gunes|deniz(?=i̇)|inis|kalkis|pist(?=i̇)|ates|hiz(?=\b)|irtifa(?=i̇)|cik|gec(?=\b)|kac(?=\b)|sagda|surec|sure(?=\b)|yaklas|basla|bitis|ust(?=\b)|usten|onunde|arkasi̇nda|kiyi|yangin|kurtarma(?=i̇))\b/iu, 'a Turkish letter is missing'],
  [/\b(herkez|yanlız|yalnış|orjinal|şöför|egzos|direk olarak|bir çok|hiç bir|hiçkimse|pekçok|birşey|herşey|bugünki|süpriz|kirbit|makina|klavuz|ünvan|deyil|birtek|yada|veyahutta|entellektüel|traş|ayrıca da)\b/iu, 'spelling'],
  [/undefined|NaN|\[object|\{[a-zA-Z]+\}/, 'an open place holder'],
  [/ {2,}|\s[,.;:!?](?!\d)|\(\s|\s\)/, 'spacing'],
  [/[,;:](?=\p{L})/u, 'no space after the sign'],
  [/\.\.(?!\.)|,,|;;/, 'doubled sign'],
  [/['"`´]\p{L}+['"`´]\s*\p{L}*$/u, 'quote signs'],
  [/\b(ft|kt|km|m|sn|dk)\.(?!\s|$)/, 'unit with a point'],
];
/** A tribute never says these (GOREVLER.md: no score, no failure, no weapon). */
const TRIBUTE = /başarısız|puan|yıldız|skor|kaybet|kazan(?!ç)|silah|füze|ateş et|düşman|vur(?!g)|rekor/iu;
const MAX = { title: 32, brief: 230, goal: 90, label: 46, note: 48, line: 60 };

export async function texts(map = 'tr', days = 366) {
  const cat = await (await import(path.join(ROOT, 'src/missions/catalog.js'))).loadMissionCatalog(map, JSON.parse(read(`data/${map}/runways.json`))), out = [];
  const put = (id, kind, text, tribute) => { if (text != null && text !== '' && !out.some((o) => o.id === id && o.kind === kind && o.text.replace(/\d+(,\d+)?/g, '8') === String(text).replace(/\d+(,\d+)?/g, '8'))) out.push({ id, kind, text: String(text), tribute: !!tribute }); };
  for (const def of cat.MISSIONS) {
    for (let k = -1; k < days; k += k < 0 ? 1 : 1) {
      const day = k < 0 ? null : new Date(Date.UTC(2026, 11, 24 + k)).toISOString().slice(0, 10).replace(/-/g, ''), m = cat.buildMission(def.id, day);
      put(def.id, 'title', m.title, m.tribute); put(def.id, 'brief', m.brief, m.tribute); put(def.id, 'goal', m.goal, m.tribute); if (day) put(def.id, 'note', m.note, m.tribute);
      put(def.id, 'teaches', m.teaches, m.tribute); put(def.id, 'sky', m.sky, m.tribute);
      if (m.tribute && typeof m.tribute === 'object') for (const [key, v] of Object.entries(m.tribute)) if (typeof v === 'string') put(def.id, `tribute.${key}`, v, true);
      for (const o of m.objectives) { put(def.id, 'label', o.label, m.tribute); for (const g of o.gates || []) put(def.id, 'gate', g.name, m.tribute); put(def.id, 'near', o.near, m.tribute); }
    }
  }
  return out;
}
/** A template with 8 for what is put in; one with a template inside it (the pattern ends at the inner one) is read as far as that. */
const plain = (t) => t.replace(/\$\{[^{}]*\}/g, '8').replace(/\$\{.*$/, '').trim();
/** What the systems and the objectives say in flight: string literals with a Turkish or a capital start next to the calls that show them. */
export function spoken() {
  const out = [], walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.js') ? [`${d}/${e.name}`] : []));
  for (const f of [...walk('src/missions/systems'), 'src/missions/objectives.js', 'src/missions/runtime.js']) {
    read(f).split('\n').forEach((l, i) => {
      const code = l.replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\s\/\/ .*$/, '');
      for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) { const t = (m[1] ?? m[2]).replace(/\\'/g, '\''); if (/[A-ZÇĞİÖŞÜ][\p{L}]{2,}.* |[çğıöşü]/u.test(t) && !/^<svg|#define|\b(attribute|varying|uniform) /.test(t) && !/^[\w./-]+$/.test(t) && !/[{};]\s*$|=>|var\(|^\.|rgba|px/.test(t)) out.push({ id: `${f}:${i + 1}`, kind: 'line', text: plain(t) }); }
    });
  }
  return out;
}
export function problems(list) {
  const bad = [];
  for (const o of list) {
    for (const [re, why] of WRONG) { const m = re.exec(o.text); if (m) bad.push(`${o.id} ${o.kind}: ${why} ("${m[0].trim()}") in "${o.text}"`); }
    if (o.tribute && TRIBUTE.test(o.text)) bad.push(`${o.id} ${o.kind}: a tribute says "${TRIBUTE.exec(o.text)[0]}" in "${o.text}"`);
    const max = o.id.startsWith('src/') && !o.id.includes('/systems/') ? 0 : MAX[o.kind]; if (max && o.text.length > max) bad.push(`${o.id} ${o.kind}: ${o.text.length} characters (at most ${max}): "${o.text}"`);
    if (['brief', 'goal'].includes(o.kind) && !/[.!?]$/.test(o.text)) bad.push(`${o.id} ${o.kind}: no full stop: "${o.text}"`);
  }
  return bad;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--map'), map = i > 0 ? process.argv[i + 1] : 'tr', list = await texts(map), said = map === 'tr' ? spoken() : [];
  if (process.argv.includes('--list')) for (const o of [...list, ...said]) console.log(`${o.id}\t${o.kind}\t${o.text.length}\t${o.text}`);
  const bad = problems([...list, ...said]); for (const b of bad) console.log(`FAIL  ${b}`);
  console.log(`${list.length} texts of ${new Set(list.map((o) => o.id)).size} missions, ${said.length} lines in flight: ${bad.length ? `${bad.length} to look at` : 'nothing to complain about'}`); process.exit(bad.length ? 1 : 0);
}
