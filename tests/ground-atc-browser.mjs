import assert from 'node:assert/strict';

// Leg metrics import the runway and taxi geometry on every flight. All
// ground service modules must still stay unloaded until ground ops are enabled.
export function isGroundService(url) {
  const path = new URL(url).pathname;
  return path.startsWith('/src/ground/') && path !== '/src/ground/runways.js' && path !== '/src/ground/taxi-graph.js';
}

// Run in normal presentation time. The physical action is separate and
// must remain unavailable all the way through the pilot's readback.
export async function acknowledgeDeparture(page, op = 'next', keyboard = false) {
  const card = page.locator('.gk-apron article');
  const action = card.locator('[data-op="' + op + '"]:visible');
  const radio = card.locator('.gk-atc');
  const call = radio.locator('[data-op="atc"]');
  const reply = radio.locator('[data-op="atc-readback"]');
  const send = async button => {
    if (!keyboard) return button.click();
    assert.equal(await button.getAttribute('aria-keyshortcuts'), 'F9');
    assert.equal(await button.locator('kbd').innerText(), 'F9');
    await page.keyboard.press('F9');
  };
  const capture = async (stage) => {
    const path = process.env.GK_ATC_CAPTURE;
    if (path) await page.screenshot({ path: path + '-' + op + '-' + stage + '.jpg', quality: 92 });
  };
  await call.waitFor({ state: 'visible', timeout: 10000 });
  await capture('call');
  assert.equal(await action.count(), 0);
  await send(call);
  await reply.waitFor({ state: 'visible', timeout: 24000 });
  await capture('instruction');
  assert.equal(await action.count(), 0);
  await send(reply);
  assert.equal(await action.count(), 0);
  await action.waitFor({ state: 'visible', timeout: 12000 });
  assert.match(await radio.innerText(), /Teyit edildi/);
  assert.ok(await page.evaluate(() => __game.view.parkingBrake));
  await capture('readback');
}
