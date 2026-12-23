// What a player does besides flying a mission through (fly.mjs --do …). play(what, id, O) → the run, like flyMission's, plus `line`.
//   retry:10   the whole mission, "Tekrar dene", then crash after crash with "Tekrar dene" each time, the last attempt flown through again:
//              what is left behind after every round (geometries, textures, programs, scene objects, page elements, memory)
//   pause      pause in the middle, wait, go on: nothing moved, nothing was counted; then to the card
//   menu       from the main menu by hand (Görevler → the mission → start), leave to the menu in flight, start it again and fly it through
//   lose       the graphics context goes away in flight: the game comes back by itself, at the same place
import fs from 'node:fs';
import path from 'node:path';
import { openMission, untilCard, endsFor, line } from './fly.mjs';
import { sleep } from '../perf/lib.mjs';

const count = async (L) => {
  if (L.cdp) await L.cdp.send('HeapProfiler.collectGarbage').catch(() => {});
  return L.page.evaluate(() => {
    const g = window.__game, i = g.renderer.info; let objs = 0; g.scene.traverse(() => objs++);
    return { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length, objects: objs, elements: document.getElementsByTagName('*').length, heap: Math.round(performance.memory.usedJSHeapSize / 1048576), crafts: g.mission.systems?.air?.crafts?.length ?? null, markers: g.mission.markers?.group?.children.length ?? null };
  });
};
/** Where the player and everybody else is, and the clock. */
const place = (L) => L.page.evaluate(() => { const g = window.__game, f = g.view, p = (v) => [v.x, v.y, v.z].map((q) => +q.toFixed(2)); return { t: g.mission.debug().t, phase: g.mission.phase, me: p(f.position), others: (g.mission.systems?.air?.crafts || []).map((c) => p(c.pos)), shown: !!document.querySelector('.show.gkh-pause, .gkh-pause.show') }; });
const until = async (L, test, sec = 120) => { const t0 = Date.now(); let s; while ((Date.now() - t0) / 1000 < sec) { s = await L.now().catch(() => null); if (s && test(s)) return s; await sleep(150); } throw new Error(`waited ${sec} s in vain (phase ${s?.phase}, t ${s?.t})`); };
const fly = (L, o, seed = +o.seed) => L.start({ skill: o.skill || 'good', hands: o.hands || (o.device ? 'touch' : 'pad'), seed, ends: endsFor(o.map || 'tr') });

const SCENES = {
  async retry(L, id, o, R, n = 10) {
    R.rounds = [];
    await L.press('Başla'); L.flying = true; await fly(L, o); let s = await untilCard(L, { limit: +o.limit }); R.first = s.result;
    let byKey = false, keys = 0;
    for (let k = 1; k <= n; k++) {
      R.rounds.push({ k, ...(await count(L)) });
      if (!byKey) await L.press(/Tekrar dene|Yeniden uç/); byKey = false; s = await until(L, (x) => x.phase === 'brief' && x.card, 30); if (s.t) R.problems.push(`round ${k}: the clock shows ${s.t} s at the new briefing`);
      if (k === 1) R.shots.push(await L.shot(`${R.name}-again`));
      await L.press(/başla/i); await until(L, (x) => x.phase === 'run', 20);
      if (k === n) { await fly(L, o); s = await untilCard(L, { limit: +o.limit }); R.last = s.result; } else {
        // a beginner's crash: the nose down until the card comes; an aircraft on the ground takes the restart key after a while
        await L.page.evaluate(() => { window.__fly.stop(); const g = window.__game, h = window.__pilot.createHands('pad', { target: window, doc: document, state: () => g.input.state, detent: () => null, category: g.def.spec.category }); window.__crash = setInterval(() => h.move({ pitch: -1, roll: 0.3, yaw: 0, lever: 0.9, brake: 0, press: [] }), 30); });
        s = await untilCard(L, { limit: 25, real: 120 }); await L.page.evaluate(() => clearInterval(window.__crash));
        if (s.gaveUp) { await L.page.keyboard.press('KeyR'); s = await until(L, (x) => x.phase === 'brief' && x.card, 20); if (s.phase === 'brief') { byKey = true; keys++; } else R.problems.push(`round ${k}: R does not start it again`); }      // (the assisted flight does not let it crash)
      }
    }
    await sleep(500); R.rounds.push({ k: n + 1, ...(await count(L)) }); R.shots.push(await L.shot(`${R.name}-last`));
    const a = R.rounds[1] || R.rounds[0], z = R.rounds[R.rounds.length - 1];   // (the second round: what the first one loads late is there)
    for (const [key, slack] of [['geometries', 4], ['textures', 4], ['programs', 1], ['objects', 6], ['elements', 40], ['heap', 60], ['crafts', 0]]) if (z[key] != null && z[key] - a[key] > slack) R.problems.push(`${key}: ${a[key]} → ${z[key]} after ${n} rounds`);
    if (R.first?.ok !== R.last?.ok) R.problems.push(`first attempt ${R.first?.ok ? 'won' : 'lost'}, last one ${R.last?.ok ? 'won' : `lost (${R.last?.reason})`}`);
    return `${n} rounds${keys ? ` (${keys} by the key R)` : ''} · ${['geometries', 'textures', 'programs', 'objects', 'elements', 'heap'].map((q) => `${q} ${R.rounds.map((r) => r[q]).filter((v, i, arr) => !i || v !== arr[i - 1]).join('→')}`).join(' · ')}`;
  },
  async pause(L, id, o, R) {
    await L.press('Başla'); await fly(L, o); const out = [];
    for (const at of [6, 30]) {
      const s = await until(L, (x) => x.t > at || x.phase !== 'run', 300); if (s.phase !== 'run') break;
      await L.page.keyboard.press('KeyP'); await until(L, (x) => x.paused, 10); await sleep(300); const a = await place(L); await sleep(4000); const b = await place(L);
      if (at === 6) R.shots.push(await L.shot(`${R.name}-pause`));
      if (JSON.stringify(a) !== JSON.stringify(b)) R.problems.push(`moved while paused: ${JSON.stringify(a)} → ${JSON.stringify(b)}`.slice(0, 400));
      await L.page.keyboard.press('KeyP'); await until(L, (x) => !x.paused && x.t > b.t, 20); const c = await place(L), d = Math.hypot(...c.me.map((v, i) => v - b.me[i]));
      const flown = Math.max(1, c.t - b.t) * 420; if (d > flown) R.problems.push(`jumped ${Math.round(d)} m in ${(c.t - b.t).toFixed(1)} s on going on`); out.push(`paused at ${a.t} s, went on at ${c.t} s`);
    }
    const s = await untilCard(L, { limit: +o.limit }); R.result = s.result; R.tribute = s.tribute; if (s.gaveUp) R.problems.push(s.gaveUp); if (!s.result?.ok && !s.tribute) R.problems.push(`lost after the pause: ${s.result?.reason}`);
    return `${out.join('; ')}; ${s.result?.ok ? `${s.result.stars}★` : s.tribute ? 'ended' : 'lost'}`;
  },
  async menu(L, id, o, R) {
    const { page } = L, title = await page.evaluate(() => window.__game.mission.mission.title), pick = async (tag) => {
      await page.waitForSelector('.gkmm-eb.main', { state: 'visible', timeout: 120000 }); await sleep(800); await page.locator('.gkmm-eb.main').click();
      await page.waitForSelector('.gkmm-card', { timeout: 20000 }); const c = page.locator('.gkmm-card', { hasText: title }).first(); await c.scrollIntoViewIfNeeded(); await c.click(); await sleep(500); R.shots.push(await L.shot(`${R.name}-${tag}`));
      const cut = await page.evaluate(() => [...document.querySelectorAll('.gkmm-card .t, .gkmm-det *')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => e.textContent.slice(0, 50))); if (cut.length) R.problems.push(`cut off in the list: ${cut.slice(0, 5).join(' | ')}`);
      const go = page.locator('.gkmm-side .gkmm-go').first(); await go.click();
      await page.waitForFunction(() => window.__game?.readyAt && window.__fly?.now().phase, null, { timeout: 240000, polling: 200 });
      const now = await L.now(); if (now.id !== id) R.problems.push(`the menu started ${now.id}`);
    };
    const b = new URL(L.url); b.searchParams.delete('mission'); await page.goto(b.href, { waitUntil: 'load' }); await pick('list');
    await L.press('Başla'); await fly(L, o); await until(L, (x) => x.t > 15 || x.phase !== 'run', 200);
    page.on('dialog', (d) => { R.problems.push(`a dialog on leaving: ${d.type()}`); d.accept().catch(() => {}); });
    await page.keyboard.press('Tab'); await pick('list2');
    await L.press('Başla'); await fly(L, o); const s = await untilCard(L, { limit: +o.limit }); R.result = s.result; R.tribute = s.tribute; if (s.gaveUp) R.problems.push(s.gaveUp); if (!s.result?.ok && !s.tribute) R.problems.push(`lost: ${s.result?.reason}`);
    R.shots.push(await L.shot(`${R.name}-card`));
    await L.press('Menü'); await page.waitForSelector('.gkmm-eb.main', { state: 'visible', timeout: 120000 }); await sleep(500); R.shots.push(await L.shot(`${R.name}-back`));
    return `menu → mission → menu → mission → card (${s.result?.ok ? `${s.result.stars}★` : s.tribute ? 'ended' : 'lost'}) → menu`;
  },
  async lose(L, id, o, R) {
    await L.press('Başla'); await fly(L, o); const a = await until(L, (x) => x.t > 12 || x.phase !== 'run', 200);
    await L.page.addInitScript(() => { const i = setInterval(() => { const g = window.__game; if (!g?.readyAt || !g.view) return; clearInterval(i); window.__backAt = [g.view.position.x, g.view.position.z]; }, 20); });      // (where it is when it comes back, before it flies on)
    await L.page.evaluate(() => { window.__lost = 1; window.__game.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); }); await sleep(700); R.shots.push(await L.shot(`${R.name}-lost`));
    await L.page.waitForFunction(() => !window.__lost && window.__game?.readyAt && window.__fly, null, { timeout: 240000, polling: 300 }); await sleep(2500);
    // (by design a mission does not start again from its middle: the player comes back in free flight at the same place, src/core/gpu-resume.js)
    const b = await L.page.evaluate(() => { const g = window.__game, f = g.view; return { mission: g.mission?.mission.id || null, free: !g.mission, at: [f.position.x, f.position.y, f.position.z].map(Math.round), crashed: !!f.crashed, kt: Math.round(f.ias / 0.514444), paused: !!g.paused, q: g.quality?.id, left: [...window.__fly.tagged].filter((o) => o.parent).length }; });
    R.after = b; R.shots.push(await L.shot(`${R.name}-back`)); const back = await L.page.evaluate(() => window.__backAt), d = Math.hypot(back[0] - a.at[0], back[1] - a.at[2]);
    if (b.crashed) R.problems.push('crashed after coming back'); if (d > 4000) R.problems.push(`came back ${Math.round(d)} m away`);
    if (b.mission && b.mission !== id) R.problems.push(`came back to ${b.mission}`);
    return `lost at ${a.t} s, back ${b.free ? 'in free flight' : `at the mission's ${(await L.now()).phase}`}, ${Math.round(d)} m from there, ${b.kt} kt, quality ${b.q}${b.paused ? ', paused' : ''}`;
  },
};

export async function play(what, id, o) {
  const [scene, n] = what.split(':'), name = `${id}-${scene}`, R = { id, skill: o.skill || 'good', scene: what, name, device: o.device || 'desktop', hands: o.hands || 'pad', shots: [], problems: [], when: new Date().toISOString() }; let L, said = '';
  try { L = await openMission(id, o); said = await SCENES[scene](L, id, o, R, n ? +n : undefined); } catch (e) { R.error = String(e.stack || e).split('\n').slice(0, 4).join(' | '); if (L) R.shots.push(await L.shot(`${name}-error`)); }
  if (L) { R.errors = [...new Set(L.log.errors)].slice(0, 30); R.http = [...new Set([...L.log.http.filter((x) => !/telemetry|\/_e\b|\/api\/|favicon/.test(x)), ...L.failed])].slice(0, 30); await L.browser.close().catch(() => {}); }
  if (scene === 'lose') R.errors = R.errors?.filter((e) => !/context lost|CONTEXT_LOST/i.test(e));
  if (R.problems.length && !R.error) R.gaveUp = R.problems.join(' · ');
  R.line = `${R.error ? 'ERROR' : R.problems.length ? 'FAIL ' : 'PASS '} ${id} ${what}: ${R.error || said}${R.problems.length ? ` · ${R.problems.join(' · ')}` : ''}${R.errors?.length ? ` · ${R.errors.length} console errors: ${R.errors[0].slice(0, 160)}` : ''}${R.http?.length ? ` · ${R.http.length} failed downloads` : ''}`;
  fs.writeFileSync(path.join(o.out, `${name}.json`), JSON.stringify(R)); void line;
  return R;
}
