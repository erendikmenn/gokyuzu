// node tools/serve.mjs 5825 --loopback, then node tests/world-runway.mjs [--full]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const full = process.argv.includes('--full');
const base = 'http://127.0.0.1:5825';
const chart = base + '/src/maps/world/?map=world&experimental=1&catalog=1&telemetry=0';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--mute-audio', '--disable-background-networking', '--disable-component-update',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
] });
try {
  const page = await newSilentPage(browser, { serviceWorkers: 'block', viewport: { width: 1100, height: 740 } });
  const requests = [], errors = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => { console.error(e); errors.push(String(e)); });
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) console.warn(m.text()); });
  page.on('response', r => { if (!r.ok()) errors.push(r.status() + ' ' + r.url()); });
  await page.context().route('**/*', r => {
    const { pathname, origin } = new URL(r.request().url());
    if (origin !== base || pathname === '/_e') { errors.push(origin + pathname); return r.abort(); }
    requests.push(pathname);
    return r.continue();
  });
  // Count actual GL draws per presented frame, including shadows. The first frames include shader setup.
  await page.addInitScript(() => {
    let calls = 0, last = 0;
    window.frames3D = [];
    const gl = WebGL2RenderingContext.prototype;
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const draw = gl[name];
      gl[name] = function (...args) { calls++; return draw.apply(this, args); };
    }
    const raf = requestAnimationFrame.bind(window);
    function sample(t) {
      if (calls && window.frames3D.length < 100) window.frames3D.push({ calls, ms: t - last });
      calls = 0;
      last = t;
      raf(sample);
    }
    raf(sample);
    // After measurement, exercise the normal fixed-step loop at up to 100 ms per browser frame.
    let offset = 0;
    window.requestAnimationFrame = fn => raf(now => fn(now + offset));
    function fast() { if (window.fast) offset += 100; raf(fast); }
    raf(fast);
  });
  const wait = (selector, text) => page.locator(selector).filter({ hasText: text }).waitFor();
  const open = async (a, b) => {
    await page.click('#catalog');
    for (const [side, code] of [['departure', a], ['arrival', b]]) {
      await page.fill('#' + side, code);
      await page.press('#' + side, 'Enter');
      await page.locator('.results button').filter({ hasText: code }).click();
    }
    await page.click('.fly');
    await wait('#leg', a + ' → ' + b);
    await page.locator('#progress').evaluate(el => {
      el.value = 4200;
      el.dispatchEvent(new Event('input'));
    });
    await wait('#mode', 'Duraklatıldı');
  };
  const untouched = () => !requests.some(p => /runway-(play|view|surface|trial)|\/assets\/aircraft\/|\/flight\/fixedwing|\.wasm$/.test(p));
  const sameMap = async () => {
    await page.locator('#trial').waitFor({ state: 'detached' });
    assert.equal(await page.inputValue('#progress'), '4200');
    assert.equal(await page.textContent('#mode'), 'Duraklatıldı');
    assert.equal(await page.inputValue('#route'), 'catalog');
  };
  const action = name => page.locator('#trial').getByRole('button', { name, exact: true });
  await page.goto(chart + '&runway=true');
  await open('LTFM', 'KJFK');
  assert.ok(await page.isHidden('#runway') && untouched());
  assert.ok(!requests.some(p => p.includes('runway-ui')));
  await page.goto(chart + '&runway=1');
  await wait('#leg', 'KSFO → KLAX');
  assert.ok(await page.isHidden('#runway'));
  await open('EGLC', 'LTFD');
  await page.click('#runway');
  await wait('#trial', 'Pist kısa');
  await wait('#trial', 'İki kayıtlı ucu');
  assert.equal(await page.locator('#trial article button:disabled').count(), 4);
  await page.keyboard.press('Escape');
  await sameMap();
  await open('LTFM', 'KJFK');
  await page.click('#runway');
  await wait('#trial', /17R\/35L.*179,1°/);
  await wait('#trial', /04R\/22L.*30,7°/);
  assert.ok(untouched());
  console.log('PASS  explicit gate, unavailable strips, selected directions and lazy aircraft');
  await page.locator('#trial article').first().getByText('Kalkış', { exact: true }).click();
  await wait('#trial-title', 'LTFM 17R · Kalkış · A320neo · JS');
  await wait('.callout', 'Temas 3/3');
  await page.waitForFunction(() => window.frames3D.length >= 48);
  const frames = await page.evaluate(() => window.frames3D.slice(18, 48));
  const calls = frames.map(f => f.calls), ms = frames.map(f => f.ms).sort((a, b) => a - b);
  assert.ok(Math.min(...calls) > 3 && Math.max(...calls) < 280 && Math.min(...calls) < 180);
  console.log('JS  30 frames, draws min/mean/max', Math.min(...calls), (calls.reduce((a, b) => a + b) / calls.length).toFixed(1), Math.max(...calls), 'RAF ms p50/p95', ms[14].toFixed(2), ms[28].toFixed(2));
  console.log('WebGL', await page.locator('#trial canvas').evaluate(c => {
    const gl = c.getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info');
    return [c.width, c.height, ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)];
  }));
  await action('Takım kamerası').click();
  await page.keyboard.down('b');
  await page.keyboard.press('0');
  await wait('.callout', 'Gaz %100 · Fren %100');
  await page.keyboard.up('b');
  await wait('.callout', 'Fren %0');
  await page.keyboard.press('p');
  await wait('.callout', 'Duraklatıldı');
  await page.keyboard.press('c');
  await action('Takım kamerası').waitFor();
  await action('Yeniden dene').click();
  await wait('.callout', 'Gaz %0 · Fren %100');
  assert.equal(await page.locator('.instruments b').first().textContent(), '0');
  assert.ok(!requests.some(p => p.includes('gokyuzu_wasm')));
  assert.ok(requests.some(p => p.endsWith('/a320neo.glb')));
  await page.evaluate(() => { window.fast = true; });
  await action('Tam gaz').click();
  await page.waitForFunction(() => Number(document.querySelector('.instruments b').textContent) > 5);
  if (full) {
    await page.locator('.callout').filter({ hasText: 'Burnu kaldır' }).waitFor({ timeout: 35000 });
    await page.keyboard.down('s');
    await wait('.callout', 'Tırmanış');
    await page.keyboard.up('s');
    await wait('.callout', 'Kalkış tamamlandı');
    await wait('.callout', 'Temas 0/3');
    console.log('PASS  JS lift-off');
  }
  await action('Haritaya dön').click();
  await sameMap();
  assert.equal(await page.textContent('#leg'), 'LTFM → KJFK');
  await page.selectOption('#route', 'LTFM-KJFK');
  assert.ok(await page.isHidden('#runway'));
  console.log('PASS  JS rig, full power and brakes, pause, camera, reset, takeoff roll and chart restore');

  await page.goto(chart + '&runway=1&fdm=wasm');
  await page.setViewportSize({ width: 390, height: 844 });
  await open('RJTT', 'YSSY');
  await page.click('#runway');
  await wait('#trial', /16L.*149,9°/);
  await wait('#trial', /16R.*167,8°/);
  assert.ok(await page.locator('#trial').evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.locator('#trial article').last().getByText('Son yaklaşma').click();
  await wait('#trial-title', 'YSSY 16R · Son yaklaşma · A320neo · WASM');
  await wait('.callout', 'Temas 0/3');
  assert.ok(await page.locator('#trial').evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.ok(requests.some(p => p.endsWith('gokyuzu_wasm.wasm')));
  await page.setViewportSize({ width: 940, height: 620 });
  await action('Otopilot').click();
  await wait('.callout', 'Elle');
  await page.keyboard.press('r');
  await wait('.callout', 'Otopilot LOC G/S');
  if (full) {
    await page.evaluate(() => { window.fast = true; });
    await page.locator('.callout').filter({ hasText: 'Pistte yavaşla' }).waitFor({ timeout: 40000 });
    await wait('.callout', /Fren %[1-9].*Temas 3\/3/);
    await page.locator('.callout').filter({ hasText: 'İniş tamamlandı' }).waitFor({ timeout: 30000 });
    await wait('.callout', 'Temas 3/3');
    await wait('.callout', 'Merkezden');
    await wait('.callout', /En yumuşak temas|Yeni rekor/);
    assert.equal(await page.locator('.instruments b').first().textContent(), '0');
    console.log('PASS  WASM touchdown, brakes and full stop');
  }
  await action('Yeniden dene').click();
  await wait('.callout', 'Temas 0/3');
  await page.keyboard.press('Escape');
  await sameMap();
  assert.equal(await page.textContent('#leg'), 'RJTT → YSSY');
  assert.deepEqual(errors, []);
  console.log('PASS  WASM final, manual/AP, retry, Escape and no offsite requests');
} finally {
  await browser.close();
}
