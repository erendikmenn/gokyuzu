// Main menu layout (src/ui/menu.js, src/ui/touch-menu.js): on desktop (1280–2560) and phones (portrait, landscape),
// on both maps, by day and by night, no text or card overlaps another or is cut by the screen or a box that does not
// scroll (bounding-box check: tools/qa/menu-layout.mjs). Also the menu's keys (←/→, ↑/↓, 1–9, F1, Enter) and the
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
try { browser = await chromium.launch(); } catch (e) {
  // not installed (CI skips the browser download): skip; any other launch failure is a failure
  if (/Executable doesn't exist|npx playwright install/i.test(String(e.message))) { console.log('menu-layout: SKIP (Playwright Chromium not installed: npx playwright install chromium)'); process.exit(0); }
  console.log(`FAIL  Chromium launch  ${String(e.message).split('\n')[0]}`); process.exit(1);
}

const port = 5400 + Math.floor(Math.random() * 500);
const server = spawn(process.execPath, [path.join(REPO, 'tools/serve.mjs'), String(port), '--loopback'], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
const base = `http://127.0.0.1:${port}/`;
const stop = () => { try { server.kill(); } catch { /* gone */ } };
process.on('exit', stop);
for (let i = 0; i < 100; i++) {
  try { const r = await fetch(`${base}index.html`); if (r.ok) break; } catch { /* not yet */ }
  await new Promise((r) => setTimeout(r, 100));
}

try {
  // ---- layout: every viewport, both maps; night on one pass (its backdrop / labels must not move anything)
  // (own browser contexts, four at a time: nothing is shared between them)
  const queue = ['sf', 'ist'].flatMap((map) => VIEWPORTS.map((vp) => [map, vp]));
  const checkViewports = async () => {
    for (let job; (job = queue.shift());) {
      const [map, vp] = job;
      const night = map === 'ist' && /1920|3840|430p|667l/.test(vp.id);
      const { ctx, page } = await openMenu(browser, base, vp, { map, night });
      const issues = await menuLayoutIssues(page);
      check(`layout ${map} ${vp.id}${night ? ' (gece)' : ''}: nothing overlaps or is cut`, issues.length === 0,
        issues.slice(0, 4).map((x) => `${x.kind} ${x.a} × ${x.b} (${x.px})`).join(' | '));
      if (page.hintHits) check(`quality hint ${map} ${vp.id}: over nothing`, page.hintHits.length === 0, page.hintHits.join(', '));
      if (!vp.touch && vp.id === 'desk-1440') {
        // Two rows, five and four, with enough room left for the streak / mission strip.
        const g = await page.evaluate(() => [...document.querySelectorAll('.gkm-card')].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)]; }));
        const tops = [...new Set(g.map((x) => x[0]))], widths = new Set(g.map((x) => x[1]));
        check(`cards ${map}: one even grid (rows of 5 and 4, same width)`, g.length === 9 && tops.length === 2 && widths.size === 1 &&
          tops.map(top => g.filter(([y])=>y===top).length).join() === '5,4', JSON.stringify(g));
        const cred = await page.evaluate(() => { const c = document.querySelector('.gkm-credit'); const r = c && c.getBoundingClientRect(); return c && r.height > 4 && r.bottom <= innerHeight && /OpenStreetMap/.test(c.textContent); });
        check(`credit line ${map}: on screen with the OpenStreetMap attribution`, cred);
      }
      if (vp.touch) {
        const cred = await page.evaluate(() => { const c = document.querySelector('.gkm-credit'); const r = c && c.getBoundingClientRect(); return !!c && r.height > 4 && r.bottom <= innerHeight + 1; });
        check(`credit line ${map} ${vp.id}: on screen`, cred);
        const fly = await page.evaluate(() => { const r = document.querySelector('.gkm-fly').getBoundingClientRect(); return r.height >= 40 && r.bottom <= innerHeight && r.top >= 0; });
        check(`"Uç" ${map} ${vp.id}: whole on screen`, fly);
        if (map === 'sf' && vp.id === 'phone-667l') {
          const visibleCard = async (id, action) => {
            const visible = await page.waitForFunction(id => {
              const row = document.querySelector('.gkm-row');
              const card = row?.querySelector('.gkm-card[aria-checked="true"]');
              if (!card || card.dataset.id !== id) return false;
              const r = row.getBoundingClientRect(), c = card.getBoundingClientRect();
              return c.width > 0 && c.left >= r.left - 1 && c.right <= r.right + 1 &&
                !document.querySelector('.gkm').scrollLeft && !window.scrollX;
            }, id, { timeout: 3000 }).then(() => true, () => false);
            check('phone selection ' + id + ' visible after ' + action, visible);
          };
          await page.keyboard.press('Digit8');
          await visibleCard('f35', 'keyboard selection');
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForSelector('.gkm-row');
          await visibleCard('f35', 'reload');
          await page.keyboard.press('Digit7');
          await visibleCard('kaan', 'key 7');
          await page.setViewportSize({ width: 375, height: 667 });
          await visibleCard('kaan', 'portrait rotation');
          await page.setViewportSize({ width: 667, height: 375 });
          await visibleCard('kaan', 'landscape rotation');
          await page.keyboard.press('Digit1');
          await visibleCard('f16', 'return to first card');
        }
      }
      await ctx.close();
    }
  };
  await Promise.all(Array.from({ length: 4 }, checkViewports));

  // ---- keys and day / night (desktop)
  const { ctx, page } = await openMenu(browser, base, VIEWPORTS[2], { map: 'ist' });
  const st = () => page.evaluate(() => ({
    ac: [...document.querySelectorAll('.gkm-card')].findIndex((c) => c.getAttribute('aria-checked') === 'true'),
    sp: document.querySelector('.gkm-spawn[aria-checked="true"] .gkm-sp-t')?.textContent || '',
    sel: document.querySelector('.gkm-sel')?.textContent || '',
    ctrl: !document.querySelector('.gkm-ctrl').hidden,
    night: document.querySelector('.gkm').classList.contains('gkm-night'),
  }));
  for (const [selector,key] of [['.gkm-prefs','Enter'],['.gkm-about','Space']]) {
    await page.locator(selector).focus();
    await page.keyboard.press(key);
    await page.locator('.gkp-card').waitFor({timeout:4000});
    check(key+' on '+selector+' opens the focused panel and stays in the menu',
      await page.locator('.gkm:not(.gkm-out)').isVisible());
    await page.keyboard.press('Escape');
    await page.locator('.gkp-card').waitFor({state:'detached',timeout:4000});
  }
  await page.locator('.gkm-card').first().click();
  await page.locator('.gkm-fly').focus();
  await page.keyboard.press('ArrowRight');
  check('key →: next aircraft', (await st()).ac === 1);
  await page.keyboard.press('ArrowLeft');
  check('key ←: previous aircraft', (await st()).ac === 0);
  await page.keyboard.press('Digit6');
  check('key 6: sixth aircraft', (await st()).ac === 5);
  for (const [key,id] of [['Digit7','kaan'],['Digit8','f35'],['Digit9','f4']]) {
    await page.keyboard.press(key);
    check(key+' selects '+id, await page.locator('.gkm-card[aria-checked="true"]').getAttribute('data-id') === id);
  }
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
  // the menu never scrolls sideways (focus inside the card, the backdrop's bleed: overflow clip, not just hidden)
  const sl = await page.evaluate(() => { const g = document.querySelector('.gkm'); g.scrollLeft = 60; g.scrollTop = 60; return [g.scrollLeft, g.scrollTop]; });
  check('the menu cannot be scrolled sideways (controls card open)', sl[0] === 0 && sl[1] === 0, JSON.stringify(sl));
  await page.keyboard.press('Escape');
  check('key Esc: the controls card closes', !(await st()).ctrl);
  await page.locator('.gkm-tod [aria-checked="true"]').focus();
  await page.keyboard.press('ArrowRight');
  const n1 = await st();
  check('"Gece" with the keyboard (arrows in the day / night group; the aircraft stays)', n1.night && n1.ac === 0, JSON.stringify(n1));
  const stored = await page.evaluate(() => localStorage.getItem('gokyuzu-sf.menu.tod'));
  check('"Gece": the menu remembers it', /night/.test(stored || ''), String(stored));
  await page.locator('.gkm-tod [data-tod="day"]').click();
  check('"Gündüz": back to day', !(await st()).night);
  await page.locator('.gkm-tod [data-tod="night"]').click();
  // fuel: "Gerçekçi" by default, "Sınırsız" with the arrows inside its segment (the aircraft stays), remembered
  const fuel = () => page.evaluate(() => { const b = document.querySelector('.gkm-set[data-set="fuel"] [aria-checked="true"]'); return b && b.dataset.v; });
  check('fuel: "Gerçekçi" by default', (await fuel()) === 'real', String(await fuel()));
  await page.locator('.gkm-set[data-set="fuel"] [aria-checked="true"]').focus();
  await page.keyboard.press('ArrowRight');
  const f1 = { fuel: await fuel(), ac: (await st()).ac, stored: await page.evaluate(() => localStorage.getItem('gokyuzu-sf.menu.fuel')) };
  check('fuel: "Sınırsız" with the keyboard (arrows stay in the group), remembered', f1.fuel === 'unlimited' && f1.ac === 0 && /unlimited/.test(f1.stored || ''), JSON.stringify(f1));
  // flares: fighters only (the F-16 is selected), "Sınırlı" by default, remembered; hidden for an airliner
  const flare = () => page.evaluate(() => { const r = document.querySelector('.gkm-set[data-set="flares"]'); const b = r && r.querySelector('[aria-checked="true"]'); return { shown: !!r && !r.hidden, v: b && b.dataset.v }; });
  check('flares: shown for the F-16, "Sınırlı" by default', JSON.stringify(await flare()) === JSON.stringify({ shown: true, v: 'limited' }), JSON.stringify(await flare()));
  await page.locator('.gkm-set[data-set="flares"] [data-v="unlimited"]').click();
  const fl1 = { ...(await flare()), stored: await page.evaluate(() => localStorage.getItem('gokyuzu-sf.menu.flares')) };
  check('flares: "Sınırsız" remembered', fl1.v === 'unlimited' && /unlimited/.test(fl1.stored || ''), JSON.stringify(fl1));
  await page.locator('.gkm-fly').focus();
  await page.keyboard.press('Digit3');   // Airbus A320neo
  check('flares: hidden for an airliner (fuel stays)', !(await flare()).shown && (await fuel()) === 'unlimited', JSON.stringify(await flare()));
  await page.keyboard.press('Digit1');
  // the streak card opens on screen (the pill sits at the bottom of the menu)
  await page.locator('.gkr-pill').click();
  const pop = await page.evaluate(() => { const p = document.querySelector('.gkr-pop'); if (!p) return null; const r = p.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
  check('streak card: opens inside the screen', pop && pop.top >= 0 && pop.bottom <= pop.h + 1, JSON.stringify(pop));
  await page.keyboard.press('Escape');
  // San Francisco has its night too (assets/sf/terrain/night_lights.png): the choice goes with the player
  await page.locator('.gkm-maps [aria-checked="true"]').focus();
  await page.keyboard.press('ArrowLeft');   // İstanbul → San Francisco with the keyboard
  await page.waitForFunction(() => document.querySelector('.gkm-sub').textContent.includes('San Francisco'), null, { timeout: 10000 }).catch(() => {});
  const sfTod = await page.evaluate(() => ({ shown: !document.querySelector('.gkm-tod').hidden, night: document.querySelector('.gkm').classList.contains('gkm-night') }));
  check('San Francisco: "Gündüz / Gece" is there, the choice is kept', sfTod.shown && sfTod.night, JSON.stringify(sfTod));
  await page.keyboard.press('ArrowRight');   // back to İstanbul
  check('map choice with the keyboard: the aircraft stays', (await st()).ac === 0);
  await page.waitForFunction(() => document.querySelector('.gkm-sub').textContent.includes('stanbul'), null, { timeout: 10000 }).catch(() => {});
  check('İstanbul again: "Gece" kept', await page.evaluate(() => document.querySelector('.gkm').classList.contains('gkm-night')));

  // "Görevler" opens the missions panel (the missions row is wired to it)
  await page.locator('.gkmm-eb.main').click();
  check('"Görevler": the missions panel opens', await page.waitForSelector('.gkmm', { timeout: 5000 }).then(() => true).catch(() => false));
  await page.keyboard.press('Escape');
  check('Esc: the missions panel closes', await page.waitForFunction(() => !document.querySelector('.gkmm'), null, { timeout: 3000 }).then(() => true).catch(() => false));
  // the choice survives a reload (same browser storage); Enter flies with it
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.gkm-fly');
  await page.waitForTimeout(1900);
  await page.evaluate(() => { for (const n of document.querySelectorAll('.gkp-hint, [role="alertdialog"]')) if (!n.closest('.gkm')) n.remove(); });
  check('"Gece" kept after a reload', await page.evaluate(() => document.querySelector('.gkm').classList.contains('gkm-night')));
  check('"Sınırsız yakıt" kept after a reload', (await fuel()) === 'unlimited', String(await fuel()));
  await page.locator('.gkm-fly').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.gkm.gkm-out', { timeout: 3000 }).catch(() => {});
  check('key Enter: "Uç" closes the menu', await page.evaluate(() => !!document.querySelector('.gkm.gkm-out') || !document.querySelector('.gkm')));
  const flight = await page.waitForFunction(() => window.__game && window.__game.choice && { night: window.__game.night, choice: window.__game.choice.night, map: window.__game.choice.map }, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
  check('the flight starts at night on İstanbul (state.night)', flight && flight.night === true && flight.choice === true && flight.map === 'ist', JSON.stringify(flight));
  // unlimited fuel reaches the flight (the model side: tests/sim-wasm.test.mjs, tests/sim-view.test.mjs)
  const fu = await page.waitForFunction(() => window.__game && window.__game.choice && { on: window.__game.fuelUnlimited, choice: window.__game.choice.fuel, flares: window.__game.choice.flares }, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
  check('the flight starts with "Sınırsız yakıt" (state.fuelUnlimited) and the flare choice (choice.flares)', fu && fu.on === true && fu.choice === 'unlimited' && fu.flares === 'unlimited', JSON.stringify(fu));
  await ctx.close();
} catch (e) {
  check('menu test ran', false, e && e.stack);
} finally {
  await browser.close().catch(() => {});
  stop();
}
done();
