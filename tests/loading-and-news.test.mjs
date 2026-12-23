// The loading screen (src/ui/loading.js) and the menu's "Yenilikler" card (src/retention/whatsnew.js) on a small page: progress, error and "Tekrar
// dene", what a link may put on the screen, and that every line of a release is shown.
// Run: node tests/loading-and-news.test.mjs
import { readFileSync } from 'node:fs';
import { setupPage, Ev } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';
import CHANGELOG from '../src/data/changelog.json' with { type: 'json' };
const page = setupPage();
readMarkup();
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, screen: { width: 1280, height: 720 } });
globalThis.fetch = () => Promise.resolve(new Response('{}'));
const { createLoadingScreen, CONNECTION_ERROR_TEXT } = await import('../src/ui/loading.js');
const { showWhatsNew } = await import('../src/retention/whatsnew.js');
const { SEEN_KEY } = await import('../src/retention/news.js');
const { shared } = await import('../src/ui/shared.js');
const { AIRCRAFT } = await import('../src/aircraft/registry.js');
const { MAPS, loadMap, useMap, mapHooks } = await import('../src/maps/index.js');
const { AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS } = await import('../src/ui/data.js');
Object.assign(mapHooks, { BRIDGES: [], AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS, TOWERS: {}, setNavData() {} });   // (as src/app/main.js)

let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`); };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const open = (search = '') => { for (const n of [...document.body.children]) n.remove(); globalThis.location.search = search; const s = createLoadingScreen(document.body); return { s, $: (q) => document.body.querySelector(q), root: document.body.children[0] }; };

// ---- progress -----------------------------------------------------------------------------------------------------------------------------------
{
  const { s, $, root } = open(), bar = $('[role=progressbar]'), seen = [];
  check('the bar is a progressbar with a name and its ends; nothing else is inside that role', bar?.classList.contains('gkl-track') && bar.getAttribute('aria-label') && bar.getAttribute('aria-valuemin') === '0' && bar.getAttribute('aria-valuemax') === '100'
    && !bar.querySelector('button') && !bar.querySelector('[role=alert]') && $('[role=alert]').contains($('.gkl-retry')) && root.getAttribute('role') === null);
  for (const p of [0.1, 0.4, 0.2, NaN, -3, undefined, 0.6, 0.5, 7]) { s.setProgress(p, 'Arazi hazırlanıyor…'); await wait(60); seen.push(Number(bar.getAttribute('aria-valuenow'))); }
  check('the number never goes back and is never out of 0–100', seen.every((v, i) => v >= (seen[i - 1] ?? 0) && v <= 100) && seen.at(-1) > 60, seen.join(' '));
  check('the step ends with one ellipsis, "Hazır" with none', $('.gkl-step').textContent === 'Arazi hazırlanıyor…' && (s.setProgress(1, 'Hazır'), $('.gkl-step').textContent === 'Hazır'));
  await wait(900);
  check('it arrives at 100 %', $('.gkl-pct').textContent === '100%' && bar.getAttribute('aria-valuenow') === '100');

  s.thin();
  check('before the end it lets the page below through, too little to be seen', root.classList.contains('gkl-thin') && /\.gkl\.gkl-thin \{ animation: none; opacity: \.99\d; \}/.test(readFileSync(new URL('../src/ui/loading.js', import.meta.url), 'utf8')));

  // ---- the error ----
  let tries = 0;
  check('an error: said, with the button', s.showError(null, () => { tries++; }) === true && $('.gkl-err-msg').textContent === CONNECTION_ERROR_TEXT && root.classList.contains('gkl-failed'));
  await wait(80);
  check('the button has the focus', document.activeElement === $('.gkl-retry'));
  $('.gkl-retry').click(); $('.gkl-retry').click();
  check('"Tekrar dene" tries once, however often it is pressed, and the bar is back', tries === 1 && !root.classList.contains('gkl-failed') && /Yeniden deneniyor/.test($('.gkl-step').textContent));
  s.showError('Harita gelmedi', () => { tries++; });
  $('.gkl-retry').click();
  check('a second error in the same screen: its own text and handler', tries === 2 && $('.gkl-err-msg').textContent === 'Harita gelmedi');
  s.hide(); s.hide(); s.setProgress(0.2, 'geç gelen adım');
  check('after the end nothing changes any more', $('.gkl-pct').textContent === '100%' && $('.gkl-step').textContent === 'Hazır' && s.showError('x') === false);
  await wait(900);
  check('and the screen is gone', !$('.gkl'));
}

// ---- what a link may write on it ----------------------------------------------------------------------------------------------------------------
{
  const shown = (search) => { const { s, $ } = open(search); const t = $('.gkl-flight')?.textContent ?? null, all = document.body.textContent; s.hide(); return { t, all }; };
  const bad = ['<b>merhaba</b>', 'constructor', '__proto__', 'toString', 'F16', ''].filter((a) => shown(`?aircraft=${encodeURIComponent(a)}&spawn=KSFO-28R`).t !== null);
  check('an unknown aircraft in the link names nothing', !bad.length, bad.join());
  const w = shown(`?aircraft=f16&spawn=${encodeURIComponent('<i>merhaba</i>')}`), k = shown('?aircraft=f16&spawn=constructor'), z = shown('?aircraft=f16&spawn=KXXX-09');
  check('an unknown start point: the aircraft alone', [w, k, z].every((x) => x.t === AIRCRAFT.find((a) => a.id === 'f16').name) && !/merhaba/.test(w.all), JSON.stringify([w.t, k.t, z.t]));
  const odd = [];
  let points = 0;
  for (const id of Object.keys(MAPS)) {
    const { spawns } = await loadMap(id, { loadJSON: async (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')) });
    useMap(id); points += spawns.length;
    for (const a of AIRCRAFT) { const t = shown(`?map=${id}&aircraft=${a.id}`).t; if (!t || !t.startsWith(a.name)) odd.push(`${id} ${a.id}: ${t}`); }
    for (const sp of spawns) { const t = shown(`?map=${id}&aircraft=f16&spawn=${sp.id}`).t; if (!t || /undefined|null|NaN|·\s*$|^\s*·/.test(t) || t === AIRCRAFT.find((a) => a.id === 'f16').name) odd.push(`${id} ${sp.id}: ${t}`); }
  }
  check(`every aircraft and each of the ${points} start points of the ${Object.keys(MAPS).length} maps has its name`, !odd.length && points > 40, odd.slice(0, 6).join(' | '));
}

// ---- "Yenilikler" -------------------------------------------------------------------------------------------------------------------------------
{
  const E = CHANGELOG.entries, newest = E.reduce((a, b) => (b.id > a.id ? b : a)), before = E.filter((e) => e.id < newest.id).map((e) => e.id).sort().at(-1) || '2000-01-01';
  const card = (seen) => { for (const n of [...document.body.children]) n.remove(); page.window._l = []; page.store.clear(); page.store.set('gokyuzu.player', 'x'); if (seen) page.store.set(SEEN_KEY, seen); const root = document.createElement('div'); document.body.appendChild(root); const on = showWhatsNew(root, {}); return { on, root, items: root.querySelectorAll('li').map((l) => l.textContent), heads: root.querySelectorAll('h3').length }; };
  check('no release has more lines than the card shows (8)', E.every((e) => e.items.length <= 8), E.map((e) => `${e.id}: ${e.items.length}`).join());
  const c = card(before);
  check('the newest release: every one of its lines', c.on && newest.items.every((t) => c.items.includes(t)) && c.heads === 1, `${c.items.length} of ${newest.items.length}`);
  check('seen once: not again', page.store.get(SEEN_KEY) === newest.id && !card(newest.id).on);
  const keep = [...E];
  const many = (...n) => { E.length = 0; n.forEach((k, i) => E.push({ id: `2027-0${9 - i}-01`, title: `Sürüm ${i}`, items: Array.from({ length: k }, (_, j) => `madde ${i}.${j}`) })); return card('2027-01-01'); };
  const a = many(7, 7), b = many(5, 6), d = many(3, 3, 3), f = many(8, 1);
  check('older releases only while all fit in 12 lines (the card has no scroll bar on desktops)', a.items.length === 7 && a.heads === 1 && b.items.length === 11 && b.heads === 2 && d.items.length === 9 && d.heads === 3 && f.items.length === 9, [a, b, d, f].map((x) => x.items.length).join());
  E.length = 0; E.push(...keep);
  const e = card(before); page.window.dispatchEvent(new Ev('keydown', { code: 'Escape' }));
  check('Esc closes it', e.on && !e.root.querySelector('.gkr-news'));
  const g = card(before); g.root.querySelectorAll('button').at(-1).click();
  check('"Tamam" closes it', g.on && !g.root.querySelector('.gkr-news'));
}
console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);
