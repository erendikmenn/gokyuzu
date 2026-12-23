// node tools/qa/silent-page-check.mjs
// Exercise the output boundary without playing a sound or accessing a device.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { newAudioProbePage, newSilentPage } from './silent-page.mjs';

for (const type of [chromium, webkit]) {
  const browser = await type.launch(type === chromium ? { args: ['--mute-audio'] } : {});
  const errors = [];
  try {
    const page = await newSilentPage(browser);
    page.on('pageerror', e => errors.push(e.message));
    await page.route('http://qa.invalid/**', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>QA</title>',
    }));
    await page.goto('http://qa.invalid/test');
    for (let i = 0; i < 2; i++) {
      const checks = await page.evaluate(async () => {
        const prefs = JSON.parse(localStorage.getItem('gokyuzu.settings'));
        localStorage.clear();
        const ctx = new AudioContext();
        const sink = ctx.destination;
        const offline = new OfflineAudioContext(1, 128, 44100);
        const media = new Audio();
        media.muted = false;
        await media.play();
        const result = [prefs.muted, prefs.radio, sink === ctx.destination, sink instanceof GainNode,
          sink.gain.value, offline.destination instanceof AudioDestinationNode, media.muted, media.paused];
        await ctx.close();
        return result;
      });
      assert.deepEqual(checks, [true, 'off', true, true, 0, true, true, true]);
      if (!i) await page.reload();
    }
    const probe = await newAudioProbePage(browser);
    probe.on('pageerror', e => errors.push(e.message));
    await probe.route('http://qa.invalid/**', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Meter</title>',
    }));
    await probe.goto('http://qa.invalid/meter');
    const inspection = await probe.evaluate(async () => {
      const ctx = new AudioContext(), sink = ctx.destination;
      const offline = new OfflineAudioContext(1, 128, 44100);
      const ok = sink === ctx.destination && sink instanceof MediaStreamAudioDestinationNode &&
        sink.stream.getAudioTracks().length === 1 && offline.destination instanceof AudioDestinationNode &&
        localStorage.getItem('gokyuzu.settings') === null;
      await ctx.close();
      return ok;
    });
    assert.equal(inspection, true);
    assert.deepEqual(errors, []);
    console.log('PASS', type.name(), 'silent browser output before and after reload');
  } finally { await browser.close(); }
}
