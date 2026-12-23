#!/usr/bin/env node
// The air combat missions in the browser, flown by the common test pilot with a pad, keys or fingers (tools/missions/fly.mjs): pictures of
// what matters there, taken when it happens (the opponent near, pressure on him, somebody behind, one on his way out, the way home), and
// whether the box and the warning lie over anything else on the screen.
//
//   node tools/qa/combat-missions.mjs --base http://127.0.0.1:5202/ --out <dir> [mission …] [--skill good] [--hands pad|keys|touch]
//        [--device phone-land] [--view cockpit] [--day YYYYMMDD] [--rate 2] [--quality high] [--limit 900]
import { mkdirSync, writeFileSync } from 'node:fs';
import { openMission, untilCard, endsFor, DEVICES } from '../missions/fly.mjs';
import { MISSIONS } from '../../src/missions/tr/combat.js';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const o = { base: opt('base', 'http://127.0.0.1:5202/'), out: opt('out', 'combat-out'), skill: opt('skill', 'good'), hands: opt('hands', ''), device: opt('device', ''), day: opt('day', ''), rate: opt('rate', '2'), quality: opt('quality', 'high'), limit: opt('limit', '900') };
const view = opt('view', ''); if (view) o.query = `&view=${view}`; o.hands ||= DEVICES[o.device] ? 'touch' : 'pad';
mkdirSync(o.out, { recursive: true });

/** In the page: what the combat system sees, and what lies over its box or its warning. */
function look() {
  const g = window.__game, y = g.mission?.systems?.combat, me = y?.enc.units[0]; if (!me) return null;
  const shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.2 ? r : null; };
  const over = []; for (const [name, q] of [['uyarı', '.gkb-warn.on'], ['kutu', '.gkb-box.on i']]) {
    const e = document.querySelector(q), a = e && shown(e); if (!a) continue; if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) over.push(`${name}: ekran dışı`);
    if (name === 'uyarı') for (const x of document.querySelectorAll('[class*="gk"]')) { if (x.contains(e) || e.contains(x) || x.children.length || !(x.textContent || '').trim()) continue; const b = shown(x); if (b && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top) over.push(`${name} / ${x.className || x.tagName}: ${x.textContent.trim().slice(0, 24)}`); }
  }
  const f = y.focus, p = g.flight.position, u = f && y.enc.units.find((x) => x.craft.pos === f), box = document.querySelector('.gkb-box.on');
  return { t: g.mission.debug().t, near: f ? f.distanceTo(p) : 1e9, box: !!box, now: !!box?.classList.contains('in'), will: u ? u.will : null, holds: me.holds, held: me.held, warn: document.querySelector('.gkb-warn.on span')?.textContent || '', waver: u?.stage === 'waver', clear: !!y.clear, saved: y.saved, others: g.mission.systems.air?.crafts.length, over };
}

let bad = 0;
for (const id of MISSIONS.map((m) => m.id).filter((x) => !args.length || args.includes(x))) {
  const name = `${id}-${o.device || o.hands}${view ? `-${view}` : ''}${o.day ? `-${o.day}` : ''}`, done = {}, over = new Set(); let L, s, most = 0;
  try {
    L = await openMission(id, o); await L.shot(`${name}-0-kart`); await L.press('Başla'); await L.start({ skill: o.skill, hands: o.hands, seed: 1, ends: endsFor('tr') });
    const once = async (k, on) => { if (on && !done[k]) { done[k] = 1; await L.shot(`${name}-${k}`); } };
    s = await untilCard(L, { limit: +o.limit, each: async (s) => {
      if (s.phase !== 'run') return; const q = await L.page.evaluate(look); if (!q) return; for (const x of q.over) over.add(x); most = Math.max(most, q.others || 0);
      await once('1-basta', s.t > 4); await once('2-yakin', q.box && q.near < 1500); await once('3-baski', q.box && q.now && q.holds > 2.5); await once('4-arkada', q.warn && q.held > 1); await once('5-cekiliyor', q.box && q.waver && q.near < 1500); await once('6-kurtarildi', q.saved); await once('7-donus', q.clear);
    } });
    await new Promise((r) => setTimeout(r, 600)); await L.shot(`${name}-9-son`); s = { ...await L.now(), gaveUp: s.gaveUp };
  } catch (e) { s = { gaveUp: String(e.message).split('\n')[0] }; if (L) await L.shot(`${name}-9-hata`); }
  const R = { id, ...o, view, result: s.result, card: s.card, gaveUp: s.gaveUp, shots: Object.keys(done), over: [...over], others: most, errors: L ? [...new Set(L.log.errors)] : [], warnings: L ? [...new Set(L.log.warnings)].slice(0, 8) : [], ...(L ? await L.page.evaluate(() => window.__fly.report()).catch(() => ({})) : {}) };
  writeFileSync(`${o.out}/${name}.json`, JSON.stringify(R)); await L?.browser.close().catch(() => {});
  if (R.gaveUp || R.errors.length || R.over.length) bad++;
  console.log(`${R.gaveUp ? 'TAKILDI' : R.result?.ok ? `${R.result.stars}★ ${R.result.score}` : R.result?.reason} ${name} · ${R.gaveUp || `${Math.round(R.result?.time || 0)} sn`} · resimler ${R.shots.join(' ')} · en çok ${most} uçak · CPU ${R.frames ? `${R.frames.cpu.med}/${R.frames.cpu.p99}` : '-'} ms, görev ${R.mission?.cpu} (en çok ${R.mission?.max}) · 50 ms üstü ${R.frames?.over50}${R.over.length ? `\n   üst üste: ${R.over.slice(0, 6).join(' | ')}` : ''}${R.errors.length ? `\n   hata: ${R.errors.slice(0, 4).join(' | ')}` : ''}`);
}
process.exit(bad ? 1 : 0);
