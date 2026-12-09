// Main menu layout (src/ui/menu.js, src/ui/touch-menu.js): on desktop (1280–2560) and phones (portrait, landscape),
// on both maps, by day and by night, no text or card overlaps another or is cut by the screen or a box that does not
// scroll (bounding-box check: tools/qa/menu-layout.mjs). Also the menu's keys (←/→, ↑/↓, 1–6, F1, Enter) and the
// "Gündüz / Gece" choice. Starts its own dev server (tools/serve.mjs, no network: missing pictures show the planform
// fallback); needs Playwright's Chromium (skipped with a note when it is not installed).
// Run: node tests/menu-layout.test.mjs
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS, openMenu, menuLayoutIssues } from '../tools/qa/menu-layout.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const done = (code) => {
  for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? `  ${r.detail}` : ''}`);
  const failed = rows.filter((r) => !r.ok).length;
  console.log(`menu-layout: ${rows.length - failed}/${rows.length} passed`);
  process.exit(code != null ? code : failed ? 1 : 0);
};

let chromium;
try { ({ chromium } = await import('playwright')); } catch { console.log('menu-layout: SKIP (playwright not installed)'); process.exit(0); }
let browser;
try { browser = await chromium.launch(); } catch (e) { console.log(`menu-layout: SKIP (no Chromium for Playwright: ${String(e.message).split('\n')[0]})`); process.exit(0); }

const port = 5400 + Math.floor(Math.random() * 500);
const server = spawn(process.execPath, [path.join(REPO, 'tools/serve.mjs'), String(port)], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
const base = `http://localhost:${port}/`;
const stop = () => { try { server.kill(); } catch { /* gone */ } };
process.on('exit', stop);
for (let i = 0; i < 100; i++) {
  try { const r = await fetch(`${base}index.html`); if (r.ok) break; } catch { /* not yet */ }
  await new Promise((r) => setTimeout(r, 100));
}

try {
  // ---- layout: every viewport, both maps; night on one pass (its backdrop / labels must not move anything)
  for (const map of ['sf', 'ist']) {
    for (const vp of VIEWPORTS) {
      const night = map === 'ist' && /1920|430p|667l/.test(vp.id);
      const { ctx, page } = await openMenu(browser, base, vp, { map, night });
      const issues = await menuLayoutIssues(page);
      check(`layout ${map} ${vp.id}${night ? ' (gece)' : ''}: nothing overlaps or is cut`, issues.length === 0,
        issues.slice(0, 4).map((x) => `${x.kind} ${x.a} × ${x.b} (${x.px})`).join(' | '));
      if (!vp.touch && vp.id === 'desk-1440') {
        // a 3 × 2 grid: two rows of three cards of one size
        const g = await page.evaluate(() => [...document.querySelectorAll('.gkm-card')].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)]; }));
        const tops = [...new Set(g.map((x) => x[0]))], widths = new Set(g.map((x) => x[1]));
        check(`cards ${map}: one even grid (3 per row, same width)`, g.length === 6 && tops.length === 2 && widths.size === 1, JSON.stringify(g));
        const cred = await page.evaluate(() => { const c = document.querySelector('.gkm-credit'); const r = c && c.getBoundingClientRect(); return c && r.height > 4 && r.bottom <= innerHeight && /OpenStreetMap/.test(c.textContent); });
        check(`credit line ${map}: on screen with the OpenStreetMap attribution`, cred);
      }
      if (vp.touch) {
        const cred = await page.evaluate(() => { const c = document.querySelector('.gkm-credit'); const r = c && c.getBoundingClientRect(); return !!c && r.height > 4 && r.bottom <= innerHeight + 1; });
        check(`credit line ${map} ${vp.id}: on screen`, cred);
        const fly = await page.evaluate(() => { const r = document.querySelector('.gkm-fly').getBoundingClientRect(); return r.height >= 40 && r.bottom <= innerHeight && r.top >= 0; });
        check(`"Uç" ${map} ${vp.id}: whole on screen`, fly);
      }
      await ctx.close();
    }
  }

  // ---- keys and day / night (desktop)
  const { ctx, page } = await openMenu(browser, base, VIEWPORTS[2], { map: 'ist' });
  const st = () => page.evaluate(() => ({
    ac: [...document.querySelectorAll('.gkm-card')].findIndex((c) => c.getAttribute('aria-checked') === 'true'),
    sp: document.querySelector('.gkm-spawn[aria-checked="true"] .gkm-sp-t')?.textContent || '',
    sel: document.querySelector('.gkm-sel')?.textContent || '',
    ctrl: !document.querySelector('.gkm-ctrl').hidden,
    night: document.querySelector('.gkm').classList.contains('gkm-night'),
  }));
  await page.locator('.gkm-card').first().click();
  await page.locator('.gkm-fly').focus();
  await page.keyboard.press('ArrowRight');
  check('key →: next aircraft', (await st()).ac === 1);
  await page.keyboard.press('ArrowLeft');
  check('key ←: previous aircraft', (await st()).ac === 0);
  await page.keyboard.press('Digit6');
  check('key 6: sixth aircraft', (await st()).ac === 5);
  await page.keyboard.press('Digit1');
  const s0 = await st();
  await page.keyboard.press('ArrowDown');
  const s1 = await st();
  check('key ↓: next start point (list and summary follow)', s1.sp && s1.sp !== s0.sp && s1.sel.includes(s1.sp), `${s0.sp} → ${s1.sp} / ${s1.sel}`);
  await page.keyboard.press('ArrowUp');
  check('key ↑: previous start point', (await st()).sp === s0.sp);
  await page.keyboard.press('F1');
  const c1 = await st();
  const ctrlRows = await page.evaluate(() => document.querySelectorAll('.gkm-ctrl-row').length);
  check('key F1: the controls card opens with the basic keys', c1.ctrl && ctrlRows >= 6, `rows ${ctrlRows}`);
  await page.keyboard.press('Escape');
  check('key Esc: the controls card closes', !(await st()).ctrl);
  await page.locator('.gkm-tod [data-tod="night"]').click();
  const n1 = await st();
  const stored = await page.evaluate(() => localStorage.getItem('gokyuzu-sf.menu.tod'));
  check('"Gece": the menu turns to night and remembers it', n1.night && /night/.test(stored || ''), String(stored));
  await page.locator('.gkm-tod [data-tod="day"]').click();
  check('"Gündüz": back to day', !(await st()).night);
  await page.locator('.gkm-tod [data-tod="night"]').click();
  await ctx.close();

  // the choice survives a reload; Enter closes the menu
  const again = await openMenu(browser, base, VIEWPORTS[2], { map: 'ist' });
  await again.page.evaluate(() => localStorage.setItem('gokyuzu-sf.menu.tod', JSON.stringify('night')));
  await again.page.reload({ waitUntil: 'load' });
  await again.page.waitForSelector('.gkm-fly');
  check('"Gece" kept after a reload', await again.page.evaluate(() => document.querySelector('.gkm').classList.contains('gkm-night')));
  await again.page.locator('.gkm-fly').focus();
  await again.page.keyboard.press('Enter');
  await again.page.waitForSelector('.gkm.gkm-out', { timeout: 3000 }).catch(() => {});
  check('key Enter: "Uç" closes the menu', await again.page.evaluate(() => !!document.querySelector('.gkm.gkm-out') || !document.querySelector('.gkm')));
  await again.ctx.close();
} catch (e) {
  check('menu test ran', false, e && e.stack);
} finally {
  await browser.close().catch(() => {});
  stop();
}
done();
