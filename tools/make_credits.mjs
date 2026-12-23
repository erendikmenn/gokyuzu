// Writes kaynaklar.html, the page with the sources of the aircraft paints and photographs, from ASSETS-LICENSE.md
// (CC BY and CC BY-SA ask for the author, the licence, a link to both and a note of the changes, where players see it:
// the credits window in src/ui/panels.js links here). No script and no outside font, style or picture on the page.
// Every list line of the two photograph sections becomes one entry; a line, a heading or a licence this file does not
// know stops it, so a new source cannot be left out silently. tests/credits-page.test.mjs compares the page with the file.
// Usage: node tools/make_credits.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LICENCE_FILE = path.join(root, 'ASSETS-LICENSE.md');
export const PAGE_FILE = path.join(root, 'kaynaklar.html');

// what was done with a photograph
const TRACED = 'çizime çevrildi';
const BY_HAND = 'yalnız leke sınırları elle nokta nokta çıkarıldı; fotoğrafın kendisi oyunda yok';
const LOOKED = 'yalnız bakıldı ve ölçüldü; oyunda kopyası yok';

// the start of a heading in ASSETS-LICENSE.md -> [heading on the page, what was done]
const GROUPS = [
  ['The F-4E 2020 (', 'F-4E 2020 boyaları', TRACED],
  ['Kamuflaj (67-0273)', 'F-4E 2020, Kamuflaj boyası (67-0273)', BY_HAND],
  ['Looked at and measured only:', 'F-4E 2020, bakılan öteki fotoğraflar', LOOKED],
  ['Front cockpit (', 'F-4E 2020 kokpiti', LOOKED],
  ['The UH-60\'s Turkish Land Forces camouflage', 'UH-60, Kara Kuvvetleri boyası', TRACED],
  ['NF-5A Türk Yıldızları:', 'NF-5A Türk Yıldızları boyası', LOOKED],
  ['F-16C, the seven further paints', 'F-16C’nin öteki yedi boyası', TRACED],
  ['F-22A, the cockpit:', 'F-22A kokpiti', LOOKED],
  ['F-16C, the cockpit:', 'F-16C kokpiti', LOOKED],
  ['NF-5A airframe (', 'NF-5A gövdesi', LOOKED],
  ['NF-5A cockpit (', 'NF-5A kokpiti', LOOKED],
  ['F-16C SoloTürk:', 'F-16C SoloTürk boyası', LOOKED],
  ['The three models and their textures are procedural.', 'İstanbul’un üç Boğaz köprüsü', LOOKED],
];

const by = (v) => [`CC BY ${v}`, `https://creativecommons.org/licenses/by/${v}/`];
const sa = (v) => [`CC BY-SA ${v}`, `https://creativecommons.org/licenses/by-sa/${v}/`];
// licence in ASSETS-LICENSE.md -> [text on the page, link to the licence]
export const LICENCES = new Map([
  ...['2.0', '2.5', '4.0'].map((v) => [`CC BY ${v}`, by(v)]),
  ...['2.0', '3.0', '4.0'].map((v) => [`CC BY-SA ${v}`, sa(v)]),
  ['CC0', ['CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/']],
  ['GFDL 1.2', ['GFDL 1.2', 'https://www.gnu.org/licenses/old-licenses/fdl-1.2.html']],
  ['public domain', ['kamu malı', '']],
  ['free use with attribution', ['kaynak gösterilerek serbest kullanım', '']],
  ['Attribution (Konflikty.pl)', ['kaynak gösterilerek serbest kullanım (Konflikty.pl)', '']],
  ['all rights reserved', ['tüm hakları saklı', '']],
]);
const LICENCE_RE = /CC BY(?:-SA)? \d\.\d|CC0|GFDL 1\.2|public domain|free use with attribution|Attribution \(Konflikty\.pl\)|all rights reserved/g;

// what a photograph was used for, and names that are descriptions rather than titles (English in ASSETS-LICENSE.md)
const TURKISH = {
  'Panterler, fin of the left side (77-0286)': 'Panterler, sol taraftan kuyruk (77-0286)',
  'Shark mouth, eye, signature, stencils; 60. Yıl fin (77-0296)': 'Köpek balığı ağzı, göz, imza, gövde yazıları; 60. Yıl kuyruğu (77-0296)',
  'NATO 70 fin, lines of the brake parachute (77-0288)': 'NATO 70 kuyruğu, fren paraşütü çizgileri (77-0288)',
  '50. Yıl flag, signature and tank lettering; fin of 50. Yıl and Atatürk (77-0303)': '50. Yıl bayrağı, imza ve yakıt tankı yazısı; 50. Yıl ve Atatürk kuyruğu (77-0303)',
  'Panter fin (73-1023)': 'Panter kuyruğu (73-1023)',
  'Panter nose (73-1023)': 'Panter burnu (73-1023)',
  'Panter tank lettering (73-1023)': 'Panter yakıt tankı yazısı (73-1023)',
  'NATO 70 tank lettering (77-0288): the photograph of the NATO 70 fin above; the small Spook on it': 'NATO 70 yakıt tankı yazısının üstündeki küçük Spook (77-0288); yazının kendisi yukarıdaki NATO 70 fotoğrafından',
  'Panel lines and doors of the whole skin, traced by hand from a drawing': 'Bütün gövdenin panel çizgileri ve kapakları, bir çizimden elle çıkarıldı',
  'Close view of the shark mouth, right side (Istrana, December 2023)': 'Köpek balığı ağzının yakından görünüşü, sağ taraf (Istrana, Aralık 2023)',
  'DVIDS image 8166107': 'DVIDS 8166107 numaralı fotoğraf',
  'F-4E 2020 front and rear cockpit': 'F-4E 2020 ön ve arka kokpiti',
  'Northrop F-5A Freedom Fighter 3-view line drawing': 'Northrop F-5A Freedom Fighter, üç görünüş çizimi',
  'front panel': 'ön panel', 'left side': 'sol yan', 'right side': 'sağ yan', 'into the cockpit': 'kokpitin içi',
  'Ostrava series': 'Ostrava dizisi',
};
const tr = (s) => TURKISH[s] || s;
// a description must be translated: English words may stay only in the title of a photograph
function use(s) {
  if (!(s in TURKISH)) throw new Error(`make_credits: no Turkish text for "${s}"`);
  return TURKISH[s];
}

const LINK = /\[([^\]]+)\]\((?:<([^>]+)>|([^()\s]+))\)/g;   // [name](<url>) or [name](url)
const trim = (s) => s.replace(/^[\s,.;:—]+|[\s,;:—]+$/g, '').replace(/\s+/g, ' ');

/** The list lines of a text: [{ text, item }], a paragraph or a list line with its continuation lines joined. */
function blocks(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const item = /^\s*- /.test(line);
    if (!line.trim()) out.push(null);
    else if (item || !out[out.length - 1]) out.push({ item, text: line.replace(/^\s*- /, '').trim() });
    else out[out.length - 1].text += ` ${line.trim()}`;
  }
  return out.filter(Boolean);
}

function entry(text) {
  const links = [...text.matchAll(LINK)].map((m) => ({ name: m[1], url: m[2] || m[3], at: m.index, end: m.index + m[0].length }));
  // - file name — author. [licence](link). [Wikimedia Commons](link).   (the bridges)
  if (/ — /.test(text) && links.length === 2 && LICENCES.has(links[0].name)) {
    const [name, author] = text.slice(0, links[0].at).split(' — ');
    return { use: '', photos: [{ name: trim(name), url: links[1].url }], more: [], author: trim(author).replace(/\.$/, ''), licence: links[0].name };
  }
  // the licence stands outside the links (a photograph's own title may hold such words)
  const bare = links.reduceRight((s, l) => s.slice(0, l.at) + ' '.repeat(l.end - l.at) + s.slice(l.end), text);
  const found = [...bare.matchAll(LICENCE_RE)];
  if (found.length !== 1) throw new Error(`make_credits: ${found.length} licences in "${text.slice(0, 120)}"`);
  const licence = found[0][0], at = found[0].index;
  const before = links.filter((l) => l.at < at), after = links.filter((l) => l.at > at);
  const lookedAt = /looked at only/.test(bare.slice(at));
  if (before.length) {
    const label = trim(text.slice(0, before[0].at));
    const kamuflaj = label.startsWith('Kamuflaj');
    return {
      use: label && !kamuflaj ? use(label) : '', photos: before.map((l) => ({ name: /^\d$/.test(l.name) ? `${before[0].name.replace(/ \d$/, '')} ${l.name}` : l.name, url: l.url })),
      more: after.map((l) => ({ name: tr(l.name), url: l.url })), author: trim(bare.slice(before[before.length - 1].end, at)), licence, lookedAt,
    };
  }
  // no link before the licence: "what it is: name, author, licence" or "name, place, author, licence: [part](link), …"
  let head = trim(bare.slice(0, at)), label = '';
  const colon = head.indexOf(': ');
  if (colon > 0) { label = use(head.slice(0, colon)); head = head.slice(colon + 2); }
  const cut = after.length ? head.lastIndexOf(', ') : head.indexOf(', ');
  const name = head.slice(0, cut), author = head.slice(cut + 2);
  return { use: label, photos: after.length ? after.map((l) => ({ name: `${name}, ${tr(l.name)}`, url: l.url })) : [{ name: use(name), url: '' }], more: [], author, licence, lookedAt };
}

/** The photograph sections of ASSETS-LICENSE.md: [{ title, done, entries: [{ use, photos, more, author, licence, done }] }] */
export function parseCredits(md) {
  const section = (title) => {
    const m = md.match(new RegExp(`^## ${title}\\n([\\s\\S]*?)(?=^## )`, 'm'));
    if (!m) throw new Error(`make_credits: no section "${title}" in ASSETS-LICENSE.md`);
    return m[1];
  };
  const groups = [];
  let open = null;
  for (const b of [...blocks(section('Display-team liveries')), null, ...blocks(section('Bosphorus bridge references'))]) {
    if (!b) { open = null; continue; }
    const g = GROUPS.find(([start]) => b.text.startsWith(start));
    if (g) { open = { title: g[1], done: g[2], entries: [] }; groups.push(open); }
    const links = LINK.test(b.text); LINK.lastIndex = 0;
    if (g && !(links && /67-0273/.test(b.text))) continue;
    if (!b.item && !g) { if (links) throw new Error(`make_credits: a link outside a list: "${b.text.slice(0, 120)}"`); open = null; continue; }
    if (!open) { if (links) throw new Error(`make_credits: a source under no known heading: "${b.text.slice(0, 120)}"`); continue; }   // the lists of file names
    const e = entry(b.text);
    open.entries.push({ ...e, done: e.lookedAt ? LOOKED : open.done });
  }
  for (const g of groups) if (!g.entries.length) throw new Error(`make_credits: no source under "${g.title}"`);
  if (groups.length !== GROUPS.length) throw new Error(`make_credits: ${groups.length} headings found, ${GROUPS.length} expected`);
  return groups;
}

export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const link = (name, url, cls = '') => (url ? `<a${cls} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>` : `<span${cls}>${esc(name)}</span>`);

function entryHtml(e) {
  const [text, url] = LICENCES.get(e.licence);
  return `      <li>
        <div class="ad">${e.photos.map((p) => link(p.name, p.url)).join(' · ')}</div>
        <div>${e.use ? `${esc(e.use)}. ` : ''}Kişi: <b>${esc(e.author)}</b> · Lisans: ${link(text, url)} · ${esc(e.done)}${e.more.length ? ` · ${e.more.map((l) => link(l.name, l.url)).join(' · ')}` : ''}</div>
      </li>`;
}

/** The whole page for the text of ASSETS-LICENSE.md. */
export function creditsPage(md) {
  const groups = parseCredits(md);
  return `<!doctype html>
<!-- written by tools/make_credits.mjs from ASSETS-LICENSE.md: change that file, then run the script -->
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>İrtifa · Uçak boyaları ve fotoğraflar</title>
  <link rel="icon" href="favicon.ico" sizes="32x32" />
  <link rel="icon" href="favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="favicon-180.png" />
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #0b1622; color: #e8f0fa; font: 15px/1.55 -apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif; }
    main { max-width: 860px; margin: 0 auto; padding: 32px 20px 56px; }
    h1 { margin: 0 0 12px; font-size: 28px; line-height: 1.2; }
    h2 { margin: 32px 0 6px; font-size: 19px; }
    p { margin: 0 0 12px; }
    ul { margin: 0; padding: 0; list-style: none; }
    li { padding: 10px 0; border-top: 1px solid #22364a; color: #a9bace; overflow-wrap: anywhere; }
    li .ad { color: #e8f0fa; }
    li div + div a { white-space: nowrap; }
    b { color: #e8f0fa; font-weight: 600; }
    a { color: #ffab5e; text-underline-offset: 3px; }
    a:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  </style>
</head>
<body>
  <main>
    <h1>Uçak boyaları ve fotoğraflar</h1>
    <p>İrtifa’daki Türk Hava Kuvvetleri, Kara Kuvvetleri, SoloTürk ve Türk Yıldızları boyaları resmî değildir; projenin kendi hayran çizimleridir. Adlar, boya düzenleri, ay yıldız ve armalar sahiplerine aittir. İrtifa’nın Türk Silahlı Kuvvetleri ya da gösteri ekipleriyle bir bağı yoktur.</p>
    <p>Aşağıda bu çizimlerin ve kokpitlerin kaynağı olan fotoğraflar, çekenleri ve lisansları var. “Çizime çevrildi” yazanlarda fotoğraf değiştirildi: ışık, doku ve arka plan atıldı, şekiller birkaç düz renkle yeniden çizildi, bazı yazılar yeniden yazıldı. CC BY-SA lisanslı fotoğraflardan çıkarılan çizimler aynı CC BY-SA lisansıyla sunulur. Fotoğrafları çekenlerin oyunla bir bağı yoktur; adlarının burada olması oyunu onayladıkları anlamına gelmez.</p>
${groups.map((g) => `    <h2>${esc(g.title)}</h2>\n    <ul>\n${g.entries.map(entryHtml).join('\n')}\n    </ul>`).join('\n')}
  </main>
</body>
</html>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const groups = parseCredits(fs.readFileSync(LICENCE_FILE, 'utf8'));
  fs.writeFileSync(PAGE_FILE, creditsPage(fs.readFileSync(LICENCE_FILE, 'utf8')));
  console.log(`${path.relative(root, PAGE_FILE)}: ${groups.length} headings, ${groups.reduce((n, g) => n + g.entries.length, 0)} entries`);
}
