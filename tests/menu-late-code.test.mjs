// The menu on a bad connection, whose late files get lost (src/core/load-code.js asks again for a quarter of a minute): the menu goes on
// while the Dogfight window is on its way, its button says so, and a window opened meanwhile stays alone; the missions' row is there once,
// however often the player changed the map before it came. Run: node tests/menu-late-code.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const CASES = ['lost', 'late', 'there', 'maps'], what = process.argv[2];
if (typeof registerHooks !== 'function') { console.log(`SKIP  the menu's late files: Node ${process.version} has no registerHooks`); process.exit(0); }
if (!what) {
  for (const c of CASES) { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), c], { encoding: 'utf8', timeout: 300000 }); assert.equal(r.status, 0, `${c}:\n${(r.stderr || r.stdout).slice(-3000)}`); }
  console.log(`PASS the menu goes on while late files are lost (${CASES.length} pages)`); process.exit(0);
}
const file = what === 'maps' ? /missions-menu\.js/ : /duel\/lobby\.js/, lost = { lost: Infinity, late: 2, there: 0, maps: 3 }[what], GONE = 'https://example.org/late/x.js';
let asked = 0;
registerHooks({ resolve(s, c, next) {
  if (file.test(s) && /\/src\//.test(c.parentURL || '') && ++asked <= lost) throw new TypeError(`Failed to fetch dynamically imported module: ${GONE}`);
  return next(s.startsWith(GONE.slice(0, 25)) ? 'data:text/javascript,throw new TypeError("Failed to fetch dynamically imported module")' : s, c);
} });
const { openPage, aircraftGlb } = await import('./small-page.mjs'), spec = (await import('../src/aircraft/f16/spec.js')).default;
const page = await openPage('?telemetry=0&map=sf', { files: { '.glb': aircraftGlb(spec) }, store: { 'gokyuzu.settings': JSON.stringify({ tutorial: false }) } });
{ let P = Object.getPrototypeOf(page.document.createElement('div')); while (Object.getPrototypeOf(P) && !Object.hasOwn(P, 'appendChild')) P = Object.getPrototypeOf(P);
  P.replaceWith ??= function (x) { const p = this.parentNode; if (p) { p.insertBefore(x, this); this.remove(); } }; }
const q = (s) => page.document.body.querySelector(s), all = (s) => page.document.body.querySelectorAll(s);
const chosen = () => all('.gkm-card').findIndex((x) => ['aria-checked', 'aria-selected', 'aria-pressed'].some((a) => x.getAttribute(a) === 'true') || x.classList.contains('on') || x.classList.contains('sel'));
const windows = () => all('dialog').filter((x) => x.open).length;
await page.until(() => q('.gkm-fly'), 30, 'the menu');
if (what === 'maps') {
  await page.fly(0.1); const to = (t) => all('button').find((b) => b.closest('.gkm-maps') && b.textContent.includes(t));
  for (const t of ['İstanbul', 'San Francisco']) { to(t).click(); await page.until(() => q('.gkm-sub')?.textContent.includes(t), 30, t); }
  await page.fly(25); assert.ok(asked > lost, `asked ${asked} times`); assert.equal(all('.gkmm-entry').length, 1, 'rows of missions');
} else {
  await page.fly(1); const b = page.find('Dogfight'), from = chosen(); b.click(); await page.fly(0.7);
  if (what === 'there') { assert.equal(windows(), 1, 'the window opens'); process.exit(0); }
  assert.match(b.textContent, /Yükleniyor/); page.key('ArrowRight'); await page.fly(0.1); assert.notEqual(chosen(), from, 'the arrow keys choose an aircraft meanwhile');
  if (what === 'late') { page.find('Ayarlar').click(); await page.fly(8); assert.ok(asked > lost); assert.equal(windows(), 0, 'the window opened over the settings'); assert.match(b.textContent, /Dogfight/); }
  else { await page.fly(20); assert.match(b.textContent, /Tekrar dene/); page.find('Tekrar dene').click(); await page.fly(1); assert.match(b.textContent, /Yükleniyor/); q('.gkm-fly').click(); await page.fly(0.5); assert.ok(!q('.gkm-fly') || q('.gkm-out'), '"Uç" starts the flight meanwhile'); }
}
process.exit(0);
