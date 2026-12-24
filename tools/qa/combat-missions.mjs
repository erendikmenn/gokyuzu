#!/usr/bin/env node
// The air combat missions in the browser, flown by the common test pilot with a pad, keys or fingers (tools/missions/fly.mjs): pictures of
// what matters there, taken when it happens (the opponent near, pressure on him, somebody behind, one on his way out, the way home), and
// whether the box, the warning and the arrow lie over words on the screen.
//
//   node tools/qa/combat-missions.mjs --base http://127.0.0.1:5202/ --out <dir> [mission …] [--skill good] [--hands pad|keys|touch]
//        [--device phone-land] [--view cockpit (with the player's key or button)] [--day YYYYMMDD] [--rate 2] [--quality high] [--limit 900]
//        [--close]  the other aircraft from beside them too, their paint and marks to be read, each at the first stop it is there: <name>-yakin-<id>.jpg
import { mkdirSync, writeFileSync } from 'node:fs';
import { openMission, untilCard, endsFor, DEVICES } from '../missions/fly.mjs';
import { MISSIONS } from '../../src/missions/tr/combat.js';

const args = process.argv.slice(2), at = args.indexOf('--close'), close = at >= 0 && !!args.splice(at, 1), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const o = { base: opt('base', 'http://127.0.0.1:5202/'), out: opt('out', 'combat-out'), skill: opt('skill', 'good'), hands: opt('hands', ''), device: opt('device', ''), day: opt('day', ''), rate: opt('rate', '2'), quality: opt('quality', 'high'), limit: opt('limit', '900') };
const view = opt('view', ''); o.hands ||= DEVICES[o.device] ? 'touch' : 'pad';
mkdirSync(o.out, { recursive: true });

/** In the page: what the combat system sees, what lies over its box or its warning, and which pictures are due (`done`: taken already).
 *  When one is, the game stands still from this very frame until go(). */
function look(done) {
  const g = window.__game, y = g.mission?.systems?.combat, me = y?.enc.units[0]; if (!me) return null;
  const shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.2 ? r : null; };
  const over = []; for (const [name, q] of [['uyarı', '.gkb-warn.on'], ['kutu', '.gkb-box.on i'], ['ok', '.gkq-ptr.on.edge b']]) {
    const e = document.querySelector(q), a = e && shown(e); if (!a) continue; if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) over.push(`${name}: ekran dışı`);
    for (const x of document.querySelectorAll(name === 'kutu' ? '.gkh-toast.show, .gkh-strip, .gkq-strip' : '[class*="gk"]')) { if (x.contains(e) || e.contains(x) || (name !== 'kutu' && x.children.length) || !(x.textContent || '').trim()) continue; const b = shown(x); if (b && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top) over.push(`${name} / ${x.className || x.tagName}: ${x.textContent.trim().slice(0, 24)}`); }
  }
  const f = y.focus, p = g.flight.position, u = f && y.enc.units.find((x) => x.craft.pos === f), box = document.querySelector('.gkb-box.on');
  const near = f ? Math.hypot(f.x - p.x, (f.y || p.y) - p.y, f.z - p.z) : 1e9, now = !!box?.classList.contains('in'), t = g.mission.debug().t, warn = !!document.querySelector('.gkb-warn.on');
  const due = { '1-basta': t > 4, '2-yakin': box && near < 1500, '3-baski': now && (me.holds > 2.5 || me.shot > 0.3), '4-arkada': warn && me.held > 1, '5-cekiliyor': box && u?.stage === 'waver' && near < 1500, '6-kurtarildi': y.saved, '6-lider': y.saves > 0, '7-donus': !!y.clear,
    '8-telsiz': t > 20 && !!f && /^(Lider|BHM|Hakem|Kızıl Bir|Keşif|Kule): /.test(document.querySelector('.gkh-toast')?.textContent || '') };
  const want = Object.keys(due).filter((k) => due[k] && !done.includes(k)), raf = window.requestAnimationFrame;
  if (want.length) { const q = []; window.requestAnimationFrame = (fn) => { q.push(fn); return 0; }; window.__go = () => { window.requestAnimationFrame = raf; for (const fn of q) raf(fn); }; }
  return { want, others: g.mission.systems.air?.crafts.length, over };
}

/** In the page, while it stands still: every other aircraft of the fight from beside it, 16 m away, on the side the sun is on. → [{ id, side, pic: data URL }] */
function portraits(had) {
  const g = window.__game, R = g.renderer, air = g.mission.systems.air, cam = g.camera.clone(), out = []; cam.fov = 50; cam.updateProjectionMatrix();
  let sun = null; g.scene.traverse((x) => { if (x.isDirectionalLight && x.visible && (!sun || x.intensity > sun.intensity)) sun = x; }); const to = sun ? sun.position.clone().sub(sun.target.position) : null;
  for (const u of g.mission.systems.combat.enc.units) {
    if (u.player || !u.craft || u.out || u.craft.visible === false || had.includes(u.id)) continue; const c = u.craft, right = cam.position.clone().set(1, 0, 0).applyQuaternion(c.quat), side = cam.position.clone().set(to && to.dot(right) < 0 ? -13 : 13, 4, -9).applyQuaternion(c.quat);
    cam.position.copy(c.pos).add(side); cam.up.set(0, 1, 0); cam.lookAt(c.pos); cam.updateMatrixWorld(); air.fleet.update(0.016, air.crafts, cam, air.player.pos, innerHeight);
    R.setRenderTarget(null); R.render(g.scene, cam); out.push({ id: u.id, side: u.side, pic: R.domElement.toDataURL('image/jpeg', 0.9) });
  }
  air.fleet.update(0.016, air.crafts, g.camera, air.player.pos, innerHeight); return out;
}

let bad = 0;
for (const id of MISSIONS.map((m) => m.id).filter((x) => !args.length || args.includes(x))) {
  const name = `${id}-${o.device || o.hands}${view ? `-${view}` : ''}${o.day ? `-${o.day}` : ''}`, done = [], seen = [], over = new Set(); let L, s, most = 0;
  try {
    L = await openMission(id, o); await L.shot(`${name}-0-kart`); await L.press('Başla'); await L.start({ skill: o.skill, hands: o.hands, seed: 1, ends: endsFor('tr') });
    if (view === 'cockpit') { if (DEVICES[o.device]) await L.page.getByText('KOKPİT', { exact: true }).first().tap({ timeout: 8000 }).catch(() => {}); else await L.page.keyboard.press('KeyT'); }
    s = await untilCard(L, { limit: +o.limit, each: async (s) => {
      if (s.phase !== 'run') return; const q = await L.page.evaluate(look, done); if (!q) return; for (const x of q.over) over.add(x); most = Math.max(most, q.others || 0);
      if (q.want.length) { for (const k of q.want) { done.push(k); await L.shot(`${name}-${k}`); }
        if (close) for (const x of await L.page.evaluate(portraits, seen)) { seen.push(x.id); writeFileSync(`${o.out}/${name}-yakin-${x.id}.jpg`, Buffer.from(x.pic.split(',')[1], 'base64')); }
         await L.page.evaluate(() => window.__go()); }
    } });
    await new Promise((r) => setTimeout(r, 600)); await L.shot(`${name}-9-son`); s = { ...await L.now(), gaveUp: s.gaveUp };
  } catch (e) { s = { gaveUp: String(e.message).split('\n')[0] }; if (L) await L.shot(`${name}-9-hata`); }
  const R = { id, ...o, view, result: s.result, card: s.card, gaveUp: s.gaveUp, shots: done, over: [...over], others: most, errors: L ? [...new Set(L.log.errors)] : [], warnings: L ? [...new Set(L.log.warnings)].slice(0, 8) : [], ...(L ? await L.page.evaluate(() => window.__fly.report()).catch(() => ({})) : {}) };
  writeFileSync(`${o.out}/${name}.json`, JSON.stringify(R)); await L?.browser.close().catch(() => {});
  if (R.gaveUp || R.errors.length || R.over.length) bad++;
  console.log(`${R.gaveUp ? 'TAKILDI' : R.result?.ok ? `${R.result.stars}★ ${R.result.score}` : R.result?.reason} ${name} · ${R.gaveUp || `${Math.round(R.result?.time || 0)} sn`} · resimler ${R.shots.join(' ')} · en çok ${most} uçak · CPU ${R.frames ? `${R.frames.cpu.med}/${R.frames.cpu.p99}` : '-'} ms, görev ${R.mission?.cpu} (en çok ${R.mission?.max}) · 50 ms üstü ${R.frames?.over50}${R.over.length ? `\n   üst üste: ${R.over.slice(0, 6).join(' | ')}` : ''}${R.errors.length ? `\n   hata: ${R.errors.slice(0, 4).join(' | ')}` : ''}`);
}
process.exit(bad ? 1 : 0);
