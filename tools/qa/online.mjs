#!/usr/bin/env node
// Two independent Chromium processes use the actual menu, relay, map, aircraft,
// HUD and pilot controls. The socket subclass observes the browser's real
// connections and allows exactly one deliberate network interruption.
//   node tools/serve.mjs 8000 --online
//   node tools/qa/online.mjs http://127.0.0.1:8000/ [--shots <dir>] [--regional]
//   Add --case ground|air|tag|regional|landing for a single scenario.
//   Add --takeoff for a real-time assisted runway roll and climb on ground.
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const value = (flag) => args.includes(flag) ? args[args.indexOf(flag) + 1] : null;
const base = new URL(args[0] && !args[0].startsWith('-') ? args[0] : 'http://127.0.0.1:8000/');
const shots = value('--shots');
if (shots) fs.mkdirSync(shots, { recursive: true });
const scenarios = {
  ground: { map: 'ist', spawn: 'LTBA-05', host: 'a320neo', guest: 'b737' },
  landing: { map: 'ist', spawn: 'IST-AIR-LTFM-FINAL', host: 'a320neo', guest: 'b737' },
  air: { map: 'sf', spawn: 'AIR-GGB', host: 'f16', guest: 'nf5' },
  tag: { map: 'ist', spawn: 'IST-AIR-BOGAZ', host: 'f16', guest: 'f22' },
  regional: { map: 'tr', spawn: 'TR-AIR-ANK', host: 'kaan', guest: 'f35', to: 'IZM', route: 'Ankara → İzmir' },
  cigli: { map: 'tr', spawn: 'TR-LTBL-27', host: 'a320neo', guest: 'b737', to: 'ANK', route: 'İzmir → Ankara' },
};
const only = value('--case');
const queue = only ? [only] : ['ground', 'air', 'tag'];
if (!only && args.includes('--regional')) queue.push('regional', 'cigli');
for (const name of queue) assert.ok(Object.hasOwn(scenarios, name), 'unknown scenario ' + name);

async function createPilot(browser, touch, link, errors, privacy, manual = false) {
  const page = await newSilentPage(browser, { hasTouch: touch, isMobile: touch, viewport: touch
    ? { width: 844, height: 390 } : { width: 1440, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { privacy(r.url()); if (r.method() === 'POST') privacy(r.postData()); });
  page.on('console', (m) => privacy(m.text()));
  const sizes = new Map(), interruptions = [];
  page.on('requestfailed', (r) => {
    const file = new URL(r.url()).pathname;
    if (!file.startsWith('/assets/online/')) return;
    const reason = r.failure()?.errorText || 'failed';
    if (reason === 'net::ERR_ABORTED') interruptions.push(file);
    else errors.push(file + ' ' + reason);
  });
  page.on('response', (r) => {
    const file = new URL(r.url()).pathname;
    if (!file.startsWith('/assets/online/')) return;
    if (!r.ok() && r.status() !== 304) errors.push(file + ' ' + r.status());
    else sizes.set(file, Number(r.headers()['content-length']));
  });
  // Chromium can report a stream abort to Playwright even after all its
  // bytes were delivered. Require independent evidence (HTTP byte count,
  // Resource Timing and the real decoded mesh) before accepting that case.
  page.qaReplica = async () => {
    const proof = await page.evaluate(() => {
      const model = window.__game.scene.children.find((s) => s.name.startsWith('online-seat-')).children[1];
      let triangles = 0;
      model.traverse((o) => { if (o.isMesh) triangles += o.geometry.index.count / 3; });
      const file = '/assets/online/' + model.name + '.glb';
      const timing = performance.getEntriesByType('resource').find((e) => new URL(e.name).pathname === file);
      return { triangles, file, bytes: timing?.encodedBodySize };
    });
    assert.ok(proof.triangles > 200 && proof.triangles <= 27000, 'decoded GLB budget');
    for (const file of interruptions) {
      assert.equal(file, proof.file);
      assert.ok(proof.bytes > 0 && proof.bytes === sizes.get(file), file + ' did not finish');
      console.log('NOTE', file, 'reported an abort after delivery, verified', proof.bytes, 'bytes and', proof.triangles, 'triangles');
    }
    interruptions.length = 0;
  };
  await page.addInitScript((manual) => {
    performance.setResourceTimingBufferSize(15000);
    // Only the disposable desktop test profile flies the rematch manually.
    if (manual) localStorage.setItem('gokyuzu.settings', JSON.stringify({ assist: false, muted: true, radio: 'off' }));
    window.qaRooms = [];
    window.WebSocket = class extends WebSocket {
      constructor(...options) {
        super(...options);
        if (new URL(this.url).pathname === '/mp/v1') window.qaRooms.push(this);
      }
    };
  }, manual);
  page.setDefaultTimeout(15000);
  await page.goto(link.href, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.gkm-online');
  assert.equal(await page.evaluate(() => window.qaRooms.length), 0, 'no connection on menu load');
  return page;
}

async function scene(page) {
  return page.evaluate(() => {
    const g = window.__game;
    const other = g.scene.children.find((s) => s.name.startsWith('online-seat-'));
    return { map: g.choice?.map, spawn: g.spawn?.id, own: g.online?.id, plane: g.aircraftId,
      position: g.view.position.toArray(), remote: other?.position.toArray(), model: other?.children[1]?.name,
      visible: other?.visible, gear: other?.getObjectByName('gear')?.visible,
      rtt: g.online?.latency, sockets: window.qaRooms.length, status: g.online?.status, mode: g.online?.phase };
  });
}

async function check(name, browsers) {
  const c = scenarios[name], errors = [], pages = [];
  let secret = '', printed = '';
  function privacy(value) {
    if (secret && value && (value.includes(secret) || value.includes(printed))) errors.push('room secret exposed');
  }
  const all = (cb) => Promise.all(pages.map(cb));
  const shoot = async (step) => {
    if (!shots) return;
    if (step === 'flight' || step === 'deck' || step === 'round') {
      // readyAt precedes the loading veil's transition and initial assist
      // message. Wait for both to clear on both devices before judging paint.
      await all((p) => p.waitForFunction(() => {
        const note = document.querySelector('.gkh-toast');
        return performance.now() - window.__game.readyAt > 2600 &&
          !document.querySelector('.gkl,.gka-call.on') && (!note || Number(getComputedStyle(note).opacity) < .02);
      }));
    }
    await all((p, i) => p.screenshot({ path: path.join(shots, name + '-' + step + '-' + (i ? 'touch' : 'desktop') + '.png') }));
  };
  const phase = (phase) => all((p) => p.waitForFunction((value) => window.__game.online?.phase === value, phase));
  const pair = () => all((p) => p.waitForFunction(() => {
    const g = window.__game;
    const remote = g?.scene?.children.find((s) => s.name.startsWith('online-seat-'));
    return g?.online?.pilots.length === 2 && g.online.pilots.every((s) => s.connected && s.flying)
      && g.online.status === 'online' && remote?.children[1]?.name;
  }, null, { timeout: 30000 }));
  const area = new URL(base);
  area.searchParams.set('map', c.map);
  area.searchParams.set('telemetry', '0');
  area.searchParams.set('quality', 'low');
  try {
    const host = await createPilot(browsers[0], false, area, errors, privacy, name === 'tag');
    pages.push(host);
    await host.locator('.gkm-online').click();
    await host.locator(name === 'tag' ? '[data-mode=tag]' : '[data-mode=free]').click();
    await host.locator('[name=spawn]').selectOption(c.spawn);
    if (c.to) await host.locator('[name=destination]').selectOption(c.to);
    await host.locator('[name=plane]').selectOption(c.host);
    await host.locator('.gko-primary').click();
    const code = await host.locator('.gko-invite input').inputValue();
    printed = code;
    secret = code.replace('-', '');
    assert.ok(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(code), 'valid invitation format');
    const invitation = new URL(area);
    if (name === 'ground') invitation.searchParams.set('map', 'sf'); // join must load the host's map
    else invitation.hash = 'oda=' + code.replace('-', '');
    const guest = await createPilot(browsers[1], true, invitation, errors, privacy);
    pages.push(guest);
    if (!invitation.hash) {
      await guest.locator('.gkm-online').tap();
      await guest.locator('[data-flow=join]').tap();
      await guest.locator('#gko-entry').fill('invalid');
      await guest.locator('.gko-primary').tap();
      assert.equal(await guest.locator('#gko-entry').getAttribute('aria-invalid'), 'true');
      assert.equal(await guest.evaluate(() => window.qaRooms.length), 0);
      await guest.locator('#gko-entry').fill(code.toLowerCase());
    } else {
      await guest.waitForSelector('#gko-entry');
      assert.equal(new URL(guest.url()).hash, '', 'invite removed from address bar');
    }
    assert.ok(await guest.locator('#gko-entry').inputValue() === code, 'correct invitation prefilled');
    await guest.locator('[name=plane]').selectOption(c.guest);
    await guest.locator('.gko-primary').tap();
    await all((p) => p.waitForFunction(() => document.querySelectorAll('.gko-pilot').length === 2));
    if (c.to) await all(async (p) => {
      assert.equal(await p.locator('.gko-joined strong').textContent(), c.route);
    });
    await shoot('lobby');
    await all((p, i) => i ? p.locator('.gko-primary').tap() : p.locator('.gko-primary').click());
    await all((p) => p.waitForFunction(() => window.__game?.readyAt, null, { timeout: 90000 }));
    // The trailing pilot is beyond the preload distance. Look back once to
    // verify the model, then return to the forward view for the approach.
    if (name === 'landing') await host.keyboard.press('y');
    await pair();
    if (name === 'landing') {
      await host.waitForTimeout(300);
      await host.keyboard.press('y');
      await host.waitForFunction(() => !window.__game.cameraRig.lookingBack);
    }
    await all((page) => page.qaReplica());
    const [a, b] = await all(scene);
    if (c.to) await all(async (p) => {
      assert.ok(await p.evaluate(to => window.__game.choice.destination === to && window.__game.navRoute.waypoints.length, c.to));
    });
    await all(async (p) => privacy(await p.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage, window.__game.choice, window.__game.online]))));
    for (const [self, remote] of [[a, b], [b, a]]) {
      assert.equal(self.map, c.map);
      assert.equal(self.spawn, c.spawn);
      assert.ok(self.model === remote.plane || self.model === remote.plane + '-display');
      assert.equal(self.sockets, 1);
      assert.equal(self.status, 'online');
    }
    assert.equal(a.own, 0); assert.equal(b.own, 1);
    if (name === 'regional') {
      await host.waitForFunction(() => window.__game.refuel?.key === 'F4');
      const bindings = await host.evaluate(() => window.__game.input.bindings.map(row => row.keys));
      assert.ok(bindings.includes('F2') && bindings.includes('F4'),bindings.join(','));
      await host.keyboard.press('F2');
      await host.waitForFunction(() => window.__game.online.drawerOpen);
      await host.keyboard.press('F4');
      assert.equal(await host.evaluate(() => window.__game.refuel.active), false);
      await host.keyboard.press('F2');
      await host.keyboard.press('F4');
      await host.waitForFunction(() => window.__game.refuel.meeting?.routed);
      assert.ok(await host.evaluate(() => window.__game.fuelUnlimited && !window.__game.online.drawerOpen));
      assert.equal(await guest.evaluate(() => window.__game.refuel?.active), false);
      await host.keyboard.press('F4');
      assert.equal(await host.evaluate(() => window.__game.refuel.active), false);
      await guest.locator('[data-qa=refuel]').tap();
      await guest.waitForFunction(() => window.__game.refuel.meeting?.routed);
      await guest.locator('[data-qa=refuel]').tap();
      assert.equal(await guest.evaluate(() => window.__game.refuel.active), false);
    } else if (name === 'tag') {
      await all(async p => assert.equal(await p.evaluate(() => !!window.__game.refuel),false));
    }
    if (await guest.evaluate(() => window.__game.build?.target === 'staging')) {
      const clear = await guest.evaluate(() => {
        const stamp = [...document.body.children].find((el) => el.textContent.startsWith('STAGING · '));
        const a = stamp.getBoundingClientRect();
        return [...document.querySelectorAll('.gkx-btn,.gkx-thr,.gko-flight button')].every((el) => {
          const b = el.getBoundingClientRect();
          return !b.width || !b.height || b.left >= a.right || b.right <= a.left || b.top >= a.bottom || b.bottom <= a.top;
        });
      });
      assert.ok(clear, 'staging version must stay clear of multiplayer controls');
    }
    if (name === 'ground' || name === 'cigli') {
      for (const [self, remote] of [[a, b], [b, a]]) {
        assert.ok(self.remote.every((n, i) => Math.abs(n - remote.position[i]) < .25));
        assert.equal(self.gear, true);
      }
      assert.ok(a.visible);
      await all((p) => p.keyboard.press('t'));
      await all((p) => p.waitForFunction(() => window.__game.cameraRig.view === 'cockpit'));
      await all((p) => p.waitForFunction(() => window.__game.onboarding.assist.on));
      assert.ok(await guest.evaluate(() => {
        const a = document.querySelector('.gko-chip').getBoundingClientRect();
        const b = document.querySelector('.gka-chip').getBoundingClientRect();
        return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
      }), 'room and assist buttons must not overlap');
      await host.waitForTimeout(550);
      await shoot('deck');
      await host.keyboard.press('F2');
      await guest.locator('.gko-chip').tap();
      await host.locator('.gko-say button').first().click();
      await guest.waitForFunction(() => document.querySelector('.gko-alert')?.textContent.includes('Hazırım'));
      await shoot('signal');
      await guest.locator('.gko-close').tap();
      if (args.includes('--takeoff')) {
        await all(async (p) => {
          await p.keyboard.press('0');
          await p.waitForFunction(() => {
            const f = window.__game.view;
            return !f.onGround || f.ias >= (f.vSpeeds?.vr || 72);
          }, null, { timeout: 65000 });
          await p.keyboard.down('s');
          try {
            await p.waitForFunction(() => !window.__game.view.onGround && window.__game.view.agl > 12,
              null, { timeout: 15000 });
          } finally { await p.keyboard.up('s'); }
          if (await p.evaluate(() => window.__game.view.gearHandleDown)) await p.keyboard.press('g');
        });
        await all((p) => p.waitForFunction(() => {
          const g = window.__game, other = g.scene.children.find((s) => s.name.startsWith('online-seat-'));
          return g.view.agl > 50 && !g.view.crashed && g.view.visual.gear < .2 &&
            other?.getObjectByName('gear')?.visible === false;
        }, null, { timeout: 22000 }));
        assert.ok(await guest.evaluate(() => {
          const button = document.querySelector('.gka-btn.on');
          if (!button) return true;
          const a = button.getBoundingClientRect();
          return [...document.querySelectorAll('.gko-mark:not([hidden]) div')].every((m) => {
            const b = m.getBoundingClientRect();
            return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
          });
        }), 'peer markers must leave the touch landing shortcut clear');
        await shoot('climb');
      }
    } else if (name === 'landing') {
      await all(async (p) => {
        await p.keyboard.press('o');
        await p.keyboard.press('t');
        await p.waitForFunction(() => window.__game.view.autopilot.on && window.__game.cameraRig.view === 'cockpit');
      });
      await shoot('deck');
      await all((p) => p.waitForFunction(() => {
        const f = window.__game.view;
        return f.crashed || f.onGround;
      }, null, { timeout: 210000 }));
      await all((p) => p.waitForFunction(() => !!window.__game.landing?.last));
      await all(async (p) => {
        assert.ok(await p.evaluate(() => {
          const g = window.__game, f = g.view;
          return !f.crashed && f.onGround && g.world.isOnRunway(f.position.x, f.position.z);
        }), 'both aircraft landed on the runway');
      });
      await shoot('touchdown');
    } else if (name === 'tag') {
      await phase('run');
      // The touch pilot gets one point with auto light during the first pass.
      await all((p) => p.waitForFunction(() => window.__game.online.score[1] === 1));
      await host.keyboard.press('Enter');
      await host.waitForSelector('.gko-shield[data-guard]');
      await shoot('round');
      const room = guest.locator('.gko-chip'), anchor = await room.boundingBox();
      await host.keyboard.press('p');
      await guest.waitForFunction(() => window.__game.online.phase === 'hold');
      assert.deepEqual(await room.boundingBox(), anchor, 'touch target must stay put during a hold');
      await room.tap();
      await guest.locator('.gko-leave').waitFor({ state: 'visible' });
      const exit = await guest.locator('.gko-leave').boundingBox();
      assert.ok(exit.x >= anchor.x + anchor.width || exit.y + exit.height <= anchor.y, 'double tap must not leave the room');
      await host.keyboard.press('p');
      await phase('run');
      assert.ok(await guest.locator('.gko-leave').isVisible(), 'countdown must not dismiss the room panel');
      await guest.locator('.gko-close').tap();
      // Finish by flying down through the game's terrain, then agree to a
      // rematch. No direct writes to poses, score, time or simulation state.
      await host.keyboard.down('w');
      await host.waitForFunction(() => window.__game.online.phase === 'result', null, { timeout: 35000 });
      await host.keyboard.up('w');
      await phase('result');
      assert.deepEqual(await room.boundingBox(), anchor, 'same touch target at the rematch');
      await shoot('result');
      await all((p, i) => i ? p.locator('.gko-ready').tap() : p.locator('.gko-ready').click());
      await phase('run');
      assert.deepEqual(await host.evaluate(() => window.__game.online.score), [0, 0]);
    } else {
      if (name === 'air') assert.deepEqual([a.model, b.model], ['nf5-display', 'f16-display']);
      if (name === 'air') {
        await guest.keyboard.press('n');
        await guest.keyboard.press('n');
        await host.waitForFunction(() => window.__game.scene.getObjectByName('online-trails')?.visible);
        await host.waitForTimeout(900);
      }
      const start = a.remote;
      await host.waitForFunction((initial) => {
        const peer = window.__game.scene.children.find((s) => s.name === 'online-seat-1');
        return peer?.position.toArray().some((n, k) => Math.abs(n - initial[k]) > 15);
      }, start);
      await shoot('flight');
      await host.keyboard.press('j');
      await host.waitForFunction(() => window.__game.navMap.isOpen);
      await host.waitForTimeout(420);
      await shoot('map');
      await host.keyboard.press('j');
      await host.waitForFunction(() => !window.__game.navMap.isOpen);
      await host.waitForTimeout(1500);
      await host.locator('.gko-chip').click();
      await host.locator('.gko-roster button').click();
      await host.waitForSelector('.gko-drawer', { state: 'hidden' });
      if (shots) {
        await host.waitForSelector('.gko-echo', { state: 'hidden' });
        await shoot('formation');
      }
    }

    // Interrupt just the guest. Watch the host keep that seat, receive the
    // new connection, then reclaim it on a deliberate departure.
    await guest.evaluate(() => window.qaRooms.at(-1).close(4010));
    await host.waitForFunction(() => window.__game.online.pilots.some((p) => !p.connected));
    await guest.waitForFunction(() => window.qaRooms.length === 2 && window.__game.online.status === 'online');
    await pair();
    await all((page) => page.qaReplica());
    assert.equal((await scene(guest)).own, 1);
    await guest.locator('.gko-chip').tap();
    await guest.locator('.gko-leave').tap();
    await host.waitForFunction(() => window.__game.online.pilots.length === 1 &&
      !window.__game.scene.children.some((s) => s.name.startsWith('online-seat-')));
    if (name !== 'tag') {
      assert.ok(await guest.evaluate(() => !window.__game.online && !!window.__game.flight && !document.querySelector('.gko-flight')));
    }
    await host.locator('.gko-chip').click();
    await host.locator('.gko-leave').click();
    if (name === 'tag') await all((p) => p.waitForSelector('.gkm-online'));
    assert.deepEqual(errors, []);
    console.log('PASS', name, a.plane, b.plane, c.map, 'room, flight, remote replicas, reconnect and departure');
  } catch (e) {
    await shoot('failure').catch(() => {});
    if (errors.length) console.error(errors);
    throw e;
  } finally {
    await all((p) => p.context().close());
  }
}

const browsers = [];
try {
  const gpu = ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [])];
  for (let i = 0; i < 2; i++) browsers.push(await chromium.launch({ args: gpu }));
  for (const name of queue) await check(name, browsers);
} finally {
  await Promise.all(browsers.map((b) => b.close()));
}
