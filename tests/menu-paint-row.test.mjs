// The row of paints in the menu (src/ui/menu.js, renderPaint) when it is longer than its box: a plain mouse wheel, sideways
// scrolling, the arrow keys and a finger reach every paint; at its ends and with Ctrl the wheel stays the page's; the chosen
// paint is in sight. Starts its own dev server; needs Playwright's Chromium (skipped with a note when it is not installed).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS, openMenu } from '../tools/qa/menu-layout.mjs';

let chromium, browser;
try { ({ chromium } = await import('playwright')); browser = await chromium.launch(); } catch (e) {
  if (!/Cannot find package|Executable doesn't exist|npx playwright install/i.test(String(e.message))) throw e;
  console.log('menu-paint-row: SKIP (Playwright Chromium not installed)'); process.exit(0);
}
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), port = 5901 + Math.floor(Math.random() * 89); // not 5900: macOS Screen Sharing
const server = spawn(process.execPath, [path.join(REPO, 'tools/serve.mjs'), String(port), '--loopback'], { cwd: REPO, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}/`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}index.html`)).ok) break; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); }

// ten paints of its own (the assets are not in git); the chosen one is the last
const paints = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`p${i}`, { name: `Uzun boya adı ${i}`, swatch: ['#111111', '#eeeeee'], default: i === 9 }]));
const withPaints = (n) => ({ newContext: async (o) => {
  const ctx = await browser.newContext(o);
  await ctx.route('**/aircraft/f16/liveries.json*', (r) => r.fulfill({ json: Object.fromEntries(Object.entries(paints).slice(-n)) }));
  return ctx;
} });
const ROW = '.gkm-paint [role=radiogroup]', view = (id) => VIEWPORTS.find((v) => v.id === id);
const open = async (id, n = 10) => {
  const { page } = await openMenu(withPaints(n), base, view(id), { map: 'sf' });
  await page.waitForSelector(`${ROW} button:nth-child(${n + 1})`);
  await page.evaluate((row) => { window.row = document.querySelector(row); window.kept = []; addEventListener('wheel', (e) => kept.push(e.defaultPrevented)); }, ROW);
  const box = await page.locator(ROW).boundingBox();
  const left = () => page.evaluate(() => Math.round(row.scrollLeft)), end = await page.evaluate(() => row.scrollWidth - row.clientWidth);
  const inSight = () => page.evaluate(() => { const g = row.getBoundingClientRect(), r = row.querySelector('[aria-checked=true]').getBoundingClientRect(); return r.left >= g.left - 1 && r.right <= g.right + 1; });
  /** Turns the wheel over the row; true when the row took it from the page. */
  const wheel = async (x, y, key) => {
    if (key) await page.keyboard.down(key);
    await page.mouse.wheel(x, y); await page.waitForFunction(() => kept.length); await page.waitForTimeout(120);
    if (key) await page.keyboard.up(key);
    return page.evaluate(() => kept.splice(0).some(Boolean));
  };
  return { page, box, left, end, inSight, wheel };
};

{ // mouse
  const { page, box, left, end, inSight, wheel } = await open('desk-1440');
  assert.ok(end > 200, 'ten paints are longer than the row');
  assert.ok(await inSight() && await left() > 0, 'the chosen paint is in sight at the start');
  await page.evaluate(() => { row.scrollLeft = 0; });
  await page.mouse.move(box.x + 200, box.y + box.height / 2);
  assert.equal(await wheel(0, -100), false, 'at the left end the wheel is left to the page');
  assert.equal(await wheel(0, 150), true); assert.equal(await left(), 150, 'wheel down: the row moves on');
  assert.equal(await wheel(0, -50), true); assert.equal(await left(), 100, 'wheel up: and back');
  assert.equal(await wheel(60, 0), false, 'sideways scrolling is the browser\'s own'); assert.equal(await left(), 160);
  assert.equal(await wheel(0, 100, 'Control'), false, 'Ctrl + wheel zooms'); assert.equal(await left(), 160);
  await wheel(0, 5000); assert.ok(Math.abs(await left() - end) <= 1, 'as far as the last paint');
  assert.equal(await wheel(0, 100), false, 'at the right end the wheel is left to the page');
  await page.evaluate(() => { row.scrollLeft = 0; });
  await page.evaluate(() => { const g = row.getBoundingClientRect(); [...row.children].find((b) => b.getBoundingClientRect().right > g.right).click(); });
  assert.ok(await inSight(), 'a paint cut by the edge comes into sight when it is chosen');
  await page.locator(`${ROW} [aria-checked=true]`).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  assert.ok(await inSight(), 'arrow keys: the chosen paint stays in sight');
  await page.context().close();
}
{ // a row that fits has nothing to do with the wheel
  const { page, box, left, wheel } = await open('desk-1440', 1);
  await page.mouse.move(box.x + 30, box.y + box.height / 2);
  assert.equal(await wheel(0, 100), false); assert.equal(await left(), 0);
  await page.context().close();
}
{ // finger
  const { page, box, left } = await open('phone-667l');
  await page.evaluate(() => { row.scrollLeft = 0; });
  const cdp = await page.context().newCDPSession(page), y = box.y + box.height / 2, touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] });
  await touch('touchStart', box.x + 300);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', box.x + 300 - i * 20); await page.waitForTimeout(16); }
  await touch('touchEnd'); await page.waitForTimeout(300);
  assert.ok(await left() > 120, 'a finger pulls the row');
}
await browser.close();
console.log('PASS menu: every paint of a long row can be reached');
process.exit(0);
