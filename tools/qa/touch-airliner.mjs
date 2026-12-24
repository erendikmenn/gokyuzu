#!/usr/bin/env node
// node tools/qa/touch-airliner.mjs http://127.0.0.1:8000/ [--webkit]
// Project the actual pilot screens. A button can cover the 3D instruments without intersecting another DOM node.
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const args = process.argv.slice(2);
const base = new URL(args.find(v => !v.startsWith('--')) || 'http://127.0.0.1:8000/');
const gpu = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [];
const browser = await (args.includes('--webkit') ? webkit.launch() : chromium.launch({ args: gpu }));
const sizes = [[844, 390], [568, 320], [667, 375], [740, 360], [812, 375], [932, 430], [1024, 768]];

// A drag may begin on the landing control, well outside the visible stick
// ring but within its floating zone. Releasing back over the same element
// would ordinarily send a click, starting or cancelling an approach.
async function dragOver(page, button, approaching) {
  const b = await button.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  const read = () => page.evaluate(() => window.__game.touch.debug().stick);
  // Chromium can generate a real tap/click sequence. In WebKit exercise
  // pointer capture with the mouse, then use actual taps to confirm.
  const session = browser.browserType() === chromium ? await page.context().newCDPSession(page) : null;
  const dispatch = (type, offset = 0) => session.send('Input.dispatchTouchEvent',
    { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + offset, y, id: 1 }] });
  if (session) await dispatch('touchStart');
  else { await page.mouse.move(x, y); await page.mouse.down(); }
  const move = offset => session ? dispatch('touchMove', offset) : page.mouse.move(x + offset, y);
  await move(3);
  assert.equal((await read()).live, false, 'a tap should not move the stick');
  await move(18);
  await page.waitForTimeout(65);
  const during = await read();
  await move(0);
  if (session) { await dispatch('touchEnd'); await session.detach(); }
  else await page.mouse.up();
  await page.waitForTimeout(120);
  assert.ok(during.live && during.x > 0.15, 'drag should steer from the landing control');
  assert.deepEqual(await read(), { x: 0, y: 0, live: false });
  assert.equal(await page.evaluate(() => !!window.__game.view.assist.app), approaching, 'no click after drag');
}

function inspect() {
  const { camera, rig } = window.__game;
  const box = sel => document.querySelector(sel).getBoundingClientRect();
  const panel = document.querySelector('.gka-app.on');
  const button = document.querySelector('.gka-btn.on, .gka-app.on .gka-x');
  const tap = button.getBoundingClientRect();
  const target = panel ? panel.getBoundingClientRect() : tap;
  const collides = r => target.right > r.left && target.left < r.right && target.top < r.bottom && target.bottom > r.top;
  const problems = [];
  if (tap.height < (panel ? 32 : 40) || target.left < 0 || target.right > innerWidth || target.bottom > innerHeight || target.top < 0)
    problems.push('tap area');
  if (!button.contains(document.elementFromPoint(tap.x + tap.width / 2, tap.y + tap.height / 2)))
    problems.push('unreachable');
  if (panel && panel.scrollWidth > panel.clientWidth + 1) problems.push('clipped guidance');
  if (collides(box('.gkx-stick'))) problems.push('stick');
  for (const el of document.querySelectorAll('.gkx-thr,.gkx-btn,.gka-cue.on')) {
    const rect = el.getBoundingClientRect();
    if (rect.width && rect.height && collides(rect)) problems.push(el.className);
  }
  for (const name of ['screen_pfd_capt', 'screen_nd_capt']) {
    const mesh = rig.screens[name];
    const pos = mesh.geometry.attributes.position;
    const point = mesh.position.clone();
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let i = 0; i < pos.count; ++i) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera);
      const x = (1 + point.x) * innerWidth / 2, y = (1 - point.y) * innerHeight / 2;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    if (!(left < innerWidth && top < innerHeight && right > 0 && bottom > 0)) problems.push(name + ' offscreen');
    if (collides({ left, right, top, bottom })) problems.push(name);
  }
  return problems;
}

try {
  const failures = [];
  for (const aircraft of ['b737', 'a320neo']) {
    const page = await newSilentPage(browser, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    page.on('pageerror', e => failures.push(e.message));
    await page.addInitScript(() => localStorage.setItem('gokyuzu.settings',
      JSON.stringify({ tutorial: false, assist: true, assistChosen: true, muted: true, radio: 'off' })));
    const url = new URL('?map=tr&spawn=TR-AIR-IST&to=ANK&quality=low&telemetry=0&device=phone&touch=1', base);
    url.searchParams.set('aircraft', aircraft);
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.readyAt && window.__game.view.visual.time > 2);
    const view = page.locator('.gkx-btn[data-id="view"]');
    const land = page.locator('.gka-btn.on');
    await view.tap();
    await page.waitForFunction(() => window.__game.cameraRig.view === 'cockpit' &&
      window.__game.rig.cockpitReady && window.__game.displays.length > 0);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(480);
      assert.equal(await land.innerText(), 'YAKIN PİSTE İN');
      const problems = await page.evaluate(inspect);
      if (problems.length) failures.push([aircraft, width, height, ...problems]);
    }
    await page.setViewportSize({ width: 568, height: 320 });
    await page.waitForTimeout(500);
    if (aircraft === 'b737') await dragOver(page, land, false);
    await land.tap();
    await page.locator('.gka-app.on').waitFor();
    for (const [width, height] of [[568, 320], [844, 390], [1024, 768]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(450);
      const problems = await page.evaluate(inspect);
      if (problems.length) failures.push([aircraft, 'approach', width, ...problems]);
    }
    const cancel = page.locator('.gka-app.on .gka-x');
    if (aircraft === 'b737') await dragOver(page, cancel, true);
    await cancel.tap();
    await page.setViewportSize({ width: 568, height: 320 });
    await page.waitForTimeout(450);
    await page.evaluate(() => window.__game.navRoute.clear());
    await page.waitForFunction(() => document.querySelector('.gka-btn.on')?.innerText === 'İNİŞE GEÇ');
    const problems = await page.evaluate(inspect);
    if (problems.length) failures.push([aircraft, 'local', ...problems]);
    await view.tap();
    await page.waitForFunction(() => window.__game.cameraRig.view === 'exterior');
    await page.close();
  }
  assert.deepEqual(failures, []);
  console.log('PASS touch landing, cockpit screens and route changes', sizes.length, 'sizes per airliner');
} finally {
  await browser.close();
}
