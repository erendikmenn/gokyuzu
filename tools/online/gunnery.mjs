// A second pilot follows the nose so the real flight, controls, room and
// return can be exercised on the same route on every machine.
import assert from 'node:assert/strict';
import path from 'node:path';
import { FLARE } from '../../src/online/armament.js';
import { createBot } from './bots.mjs';

export async function gunnery(page, out, options) {
  const target = await createBot({ ...options, follow: 0, ahead: 750, aircraft: 'f16', mode: 'armed', k: 1 });
  const events = [];
  const waitFor = (kind, count = 1) => page.waitForFunction(([k, n]) => window.__shots.filter((m) => m.kind === k).length >= n, [kind, count], { timeout: 12000 });
  target.client.on('combat', (m) => {
    events.push(m);
    if (m.kind === 'launch' && events.filter((s) => s.kind === 'launch').length === 1) target.client.action(FLARE);
  });
  try {
    await page.evaluate(() => {
      window.__shots = [];
      window.__game.online.client.on('combat', (m) => window.__shots.push(m));
      if (document.querySelector('.gko-panel').hidden) document.querySelector('.gko-pill').click();
    });
    // A pilot managing the room must still be able to defend.
    await page.keyboard.press('Space');
    await waitFor('flare');
    await page.evaluate(() => document.querySelector('.gko-pill').click());
    await page.waitForSelector('.gko-aim[data-lock=yes]', { timeout: 15000 });
    await page.keyboard.press('Backspace');
    await waitFor('flare', 2); await waitFor('end');
    assert.ok(!events.some((m) => m.kind === 'hit'));
    await page.waitForSelector('.gko-arms button:last-child:enabled');
    await page.click('.gko-arms button:last-child');
    await waitFor('hit');
    await page.screenshot({ path: path.join(out, 'missile.png') });
    await page.keyboard.down('1');
    try { await waitFor('hit', 5); } finally { await page.keyboard.up('1'); }
    await waitFor('return');
    await page.waitForTimeout(300);
    const shots = await page.evaluate(() => window.__shots);
    const hits = (list) => list.filter((m) => m.kind === 'hit').map((m) => m.hp);
    assert.deepEqual(hits(shots), [40, 28, 16, 4, 0]);
    assert.deepEqual(hits(events), hits(shots));
    assert.equal(target.client.players.find((p) => p.slot === 0).score, 1);
    assert.equal(target.client.players.find((p) => p.slot === target.client.slot).hp, 100);
    return { launches: shots.filter((m) => m.kind === 'launch').length, flare: true, health: hits(shots), score: 1, returned: true };
  } finally { target.stop(); }
}
