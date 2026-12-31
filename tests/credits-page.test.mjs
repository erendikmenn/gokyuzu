// kaynaklar.html and sources.html (the same in English), the page with the sources of the aircraft paints and photographs (tools/make_credits.mjs): every source
// of ASSETS-LICENSE.md is on it with its author and licence, it asks nothing of other sites, it goes into the published
// package, and the credits window links to it.
// Run: node tests/credits-page.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCredits, creditsPage, esc, LICENCES, LICENCE_FILE, PAGE_FILES } from '../tools/make_credits.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
const throws = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };

const md = fs.readFileSync(LICENCE_FILE, 'utf8');
const page = fs.readFileSync(PAGE_FILES.tr, 'utf8'), english = fs.readFileSync(PAGE_FILES.en, 'utf8');
check('the page is the one written from today\'s ASSETS-LICENSE.md (else: node tools/make_credits.mjs)', page === creditsPage(md) && english === creditsPage(md, 'en'));
const links = (p) => [...p.matchAll(/href="(http[^"]+)"/g)].map((m) => m[1]), people = (p) => [...p.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => m[1]);
check('the English page has the same photographs, licences and people', links(page).join() === links(english).join() && people(page).join() === people(english).join());
const own = english.replace(/<div class="ad">.*?<\/div>|<b>.*?<\/b>|<a [^>]*>.*?<\/a>|İrtifa|SoloTürk|50\. Yıl|60\. Yıl|Atatürk/g, '');
check('and no Turkish of its own', /<html lang="en">/.test(english) && !/[çğıöşüİ]/.test(own), own.match(/.{20}[çğıöşüİ].{20}/g));

// ---- counted straight from the file, without the generator's own reading of it
const cut = (title) => md.slice(md.indexOf(`\n## ${title}`)).slice(1).split('\n## ')[0];
const photos = `${cut('Display-team liveries')}\n${cut('Bosphorus bridge references')}`;
const urls = [...photos.matchAll(/https?:\/\/(?:commons\.wikimedia\.org|www\.flickr\.com)[^\s>]+/g)].map((m) => m[0]);
const missing = urls.filter((u) => !page.includes(`href="${esc(u)}"`));
check('the file has its long list of photographs', urls.length > 120, urls.length);
check('every photograph link of the file is on the page', missing.length === 0, missing);
// a list line that names a licence is a source
const LIC = /CC BY(?:-SA)? \d\.\d|CC0|GFDL 1\.2|public domain|free use with attribution|Attribution \(|all rights reserved/;
const lines = photos.split('\n').filter((l) => (/^\s*- /.test(l) || /^\[/.test(l)) && LIC.test(l));
const items = page.split('<li>').slice(1);
check('one entry on the page for every source line of the file', items.length === lines.length, { page: items.length, file: lines.length });
const wrong = [];
for (const l of lines) {
  const u = (l.match(/https?:\/\/(?:commons\.wikimedia\.org|www\.flickr\.com)[^\s>]+/) || [])[0];
  if (!u) continue;
  const it = items.find((x) => x.includes(`href="${esc(u)}"`)) || '';
  const lic = l.replace(/\[[^\]]*\]\(<[^>]*>\)/g, '').match(LIC)[0];
  const who = (it.match(/Kişi: <b>([^<]+)<\/b>/) || [])[1] || '';
  if (/^(CC|GFDL)/.test(lic) && !it.includes(`>${lic === 'CC0' ? 'CC0 1.0' : lic}</a>`)) wrong.push(['licence', l]);
  if (!who || !esc(l).includes(who)) wrong.push(['author', l]);
}
check('each entry carries the author and the licence of its own line', wrong.length === 0, wrong);
const entries = parseCredits(md).flatMap((g) => g.entries);
check('authors are names (no rest of a link or of the licence)', entries.every((e) => e.author && !/[<>[\]()]{2}|https?:|\.jpg|CC BY/i.test(e.author)), entries.filter((e) => /[<>]|https?:|\.jpg|CC BY/i.test(e.author)).map((e) => e.author));
check('a Creative Commons or GFDL licence has a link to its text', [...LICENCES].every(([k, [, url]]) => !/^(CC|GFDL)/.test(k) || /^https:\/\//.test(url)));
check('photographs that were traced say so, those only looked at do not', entries.some((e) => /çizime çevrildi/.test(e.done)) && entries.filter((e) => e.lookedAt).length >= 4 && entries.filter((e) => e.lookedAt).every((e) => !/çevrildi/.test(e.done)));

// ---- a new source cannot be left out silently
const add = (line) => md.replace('\n- F-16C SoloTürk:\n', `\n- F-16C SoloTürk:\n${line}\n`);
check('a new line with a new photograph reaches the page', creditsPage(add('  - [New one](<https://commons.wikimedia.org/wiki/File:New_(1).jpg>), A. Person, CC BY 4.0.')).includes('File:New_(1).jpg'));
check('a line without a licence stops the script', /licences in/.test(throws(() => parseCredits(add('  - [New one](<https://commons.wikimedia.org/wiki/File:New.jpg>), A. Person.')))));
check('a list under a heading the script does not know stops it',
  /licences in/.test(throws(() => parseCredits(add('- F-99, the cockpit:\n  - [New one](<https://commons.wikimedia.org/wiki/File:New.jpg>), A. Person, CC0.')))) &&
  /known heading/.test(throws(() => parseCredits(add('\nThe F-99, new paints:\n\n- [New one](<https://commons.wikimedia.org/wiki/File:New.jpg>), A. Person, CC0.')))));

// ---- the page itself
check('Turkish page under the game\'s new name', /<html lang="tr">/.test(page) && /İrtifa/.test(page) && !/Gökyüzü/i.test(page));
check('nothing is loaded from another site, and no script', !/<script|@import|url\(/i.test(page) && [...page.matchAll(/<(?:link|img|iframe|source)[^>]*(?:href|src)="([^"]+)"/g)].every((m) => !/^(?:https?:)?\/\//.test(m[1])));
check('links open beside the game', [...page.matchAll(/<a [^>]*>/g)].every((m) => /target="_blank" rel="noopener noreferrer"/.test(m[0])));

// ---- reachable: in the package, linked from the credits window
check('the page goes into the published package', /addFile\('kaynaklar\.html'\);\naddFile\('sources\.html'\)/.test(read('tools/deploy/build_dist.mjs')) && /'kaynaklar\.html'/.test(read('tools/deploy/check_dist.mjs')));
check('the credits window has one row for it', (read('src/ui/panels.js').match(/'kaynaklar\.html'/g) || []).length === 1 && /\[\$t\('Uçak boyaları ve fotoğraflar'\), \$t\('[^']+'\), LANG === 'tr' \? 'kaynaklar\.html' : 'sources\.html'\]/.test(read('src/ui/panels.js')));

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `  ${JSON.stringify(r.detail).slice(0, 1500)}`}`);
const bad = results.filter((r) => !r.ok).length;
console.log(`${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
