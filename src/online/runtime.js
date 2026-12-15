// Adapter for the existing SimHost. Free rooms keep the normal reset,
// instruments and landing cards. A light duel uses the mission hold hook
// to keep the two players on the same round, without running a local bot.
import { FLAGS, PILOTS, SIGNALS } from './protocol.js';
import { createFleet, displayPaint } from './remote.js';
import { flightOverlay } from './overlay.js';
import { tagOverlay } from './tag.js';
import { nearSpawn } from './spawns.js';
import { mapPilots } from './map-pilots.js';

export function createOnline(ctx) {
  const { state, session, audio, input, resetFlight, goToMenu } = ctx;
  const tag = session.setup.mode === 'tag';
  const fleet = createFleet(ctx);
  const traffic = tag ? null : mapPilots(ctx, fleet.seats);
  const hud = flightOverlay({ ...ctx, fleet, regroup, leave });
  const game = tag ? tagOverlay({ ...ctx, leave, shield, ready, hud }) : null;
  const paint = displayPaint(session.plane, state.liveryName);
  const phase = () => session.online ? session.round?.phase || 'waiting' : session.status;
  const covered = () => !!(state.paused || state.helpVisible || state.navMap?.isOpen || document.hidden);
  let started = false, disposed = false, held = false, muted = false;
  let round = 0, first = true, resetAt = -Infinity, oldRoster = 0;

  function dispose() {
    if (disposed) return;
    disposed = true;
    session.onChange = session.onPose = null;
    session.close();
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('keyup', key, true);
    window.removeEventListener('blur', blur);
    input.setExtraBindings([], 'room');
    if (muted) audio.setPaused(false, 'mission');
    hud.dispose();
    traffic?.dispose();
    fleet.dispose();
    if (!tag) state.online = null;
  }

  function leave() {
    dispose();
    if (tag) goToMenu();
    else state.hud.showMessage(session.message, 3700);
  }

  function canReset() {
    if (tag) { hud.tell('Tur bitince yeniden başlayabilirsin.'); return false; }
    if (performance.now() - resetAt < 1200) { hud.tell('Yeniden başlamak için biraz bekle.'); return false; }
    return true;
  }

  function regroup(id) {
    if (tag || !session.online || covered()) return 'Uçuşa dönüp tekrar dene.';
    if (!canReset()) return 'Yeniden başlamak için biraz bekle.';
    const s = nearSpawn(fleet.seats[id]?.track, performance.now(), session.setup.map, state.world.terrain);
    if (!s) return 'Pilot havada ve yeterince yüksekte olmalı.';
    const original = state.spawn;
    state.spawn = { ...s, name: original.name, id: original.id };
    try { resetFlight(); } finally { state.spawn = original; }
    hud.tell(PILOTS[id] + ' adlı pilotun yakınına geldin.');
    return '';
  }

  function blur() { held = false; }
  function ready() {
    if (session.online && ['waiting', 'result'].includes(phase()) && !session.round?.ready[session.id]) {
      if (session.emit({ t: 'ready' })) first = false;
    }
  }
  function shield() {
    if (phase() === 'run' && !covered() && !session.round.rest[session.id]) session.emit({ t: 'shield' });
  }
  function key(e) {
    if (e.code === 'Space' && e.type === 'keyup') held = false;
    if (!started || disposed || covered() || hud.handleKey(e)) return;
    if (!tag || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Space') held = e.type === 'keydown' && phase() === 'run';
      else if (e.type === 'keydown' && !e.repeat) {
        if (phase() === 'run') shield(); else ready();
      }
    }
  }

  function roster(announce) {
    let mask = 0;
    for (const p of session.pilots) if (p.id !== session.id) mask |= 1 << p.id;
    if (announce && mask !== oldRoster) {
      for (let i = 0; i < PILOTS.length; i++) {
        if ((oldRoster ^ mask) & (1 << i)) hud.tell(PILOTS[i] + (mask & (1 << i) ? ' katıldı.' : ' odadan ayrıldı.'));
      }
    }
    oldRoster = mask;
    fleet.sync(session.pilots, session.id);
    hud.roster();
  }

  function change(type, msg) {
    if (disposed) return;
    switch (type) {
      case 'pong': hud.ping(); return;
      case 'signal': hud.tell(PILOTS[msg.from] + ' · ' + SIGNALS[msg.id]); return;
      case 'roster': roster(true); return;
      case 'retry':
        fleet.sync([], session.id);
        hud.ping(); hud.tell('Bağlantı kesildi. Yeniden bağlanılıyor…');
        break;
      case 'welcome':
        roster(false);
        hud.tell('Aynı odaya yeniden bağlandın.');
        if (tag && first) ready();
        break;
      case 'round':
        if (msg.phase === 'countdown' && msg.round !== round) {
          round = msg.round;
          held = false;
          resetFlight();
          state.cameraRig.select('chase');
        }
        break;
      case 'closed':
        if (!tag) { leave(); return; }
        fleet.sync([], session.id);
        hud.toggle(false);
        break;
    }
    game?.refresh();
  }

  function begin() {
    if (started || disposed) return;
    started = true;
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    window.addEventListener('blur', blur);
    const keys = [{ keys: 'F2', touch: 'Pilotlar', label: 'Uçuş odası' }];
    if (tag) keys.push({ keys: 'Boşluk', touch: 'Işık', label: 'Çemberde ışığı aç' },
      { keys: 'Enter', touch: 'Kalkan', label: 'Kısa süreli kalkan' });
    input.setExtraBindings(keys, 'room');
    session.onChange = change;
    session.onPose = fleet.push;
    if (session.status === 'closed') { change('closed'); return; }
    roster(false);
    session.enterFlight();
    if (tag) { if (!covered()) ready(); game.refresh(); }
  }

  function update() {
    if (!started || disposed) return;
    const now = performance.now(), blocked = covered();
    const f = state.view;
    const playing = tag && phase() === 'run';
    if (tag) {
      session.setCovered(blocked);
      if (first && !blocked) ready();
      if (!playing || blocked) held = false;
      const pause = !playing || blocked;
      if (muted !== pause) { muted = pause; audio.setPaused(pause, 'mission'); }
    }
    if (!tag || (!blocked && (playing || phase() === 'countdown'))) {
      let flags = state.paused || (tag && !playing) ? FLAGS.paused : 0;
      if (playing && (held || game.automatic)) flags |= FLAGS.light;
      if (state.smoke?.on >= 0 && !f.onGround && !f.crashed) flags |= FLAGS.smoke;
      session.sendPose(f, flags, now, paint, !!(flags & FLAGS.smoke) && state.smoke.colors[state.smoke.on] === 'red');
    }
    fleet.update(now, f.position);
    traffic?.update(now);
    const hidden = blocked || (state.hud.mode === 'off' && (!tag || playing));
    hud.update(now, hidden);
    if (tag && !hidden) game.update();
  }

  return {
    tag, mission: { id: 'online-tag' },
    get hold() { return tag && (!started || phase() !== 'run' || covered()); },
    get moving() { return fleet.moving; },
    get drawerOpen() { return hud.open; },
    get status() { return session.status; },
    get phase() { return tag ? phase() : 'free'; },
    get pilots() { return session.pilots; },
    get score() { return session.round?.score; },
    get id() { return session.id; },
    get latency() { return session.latency; },
    canReset,
    noteReset() { resetAt = performance.now(); session.noteReset(); },
    resetFlight() {
      const s = state.spawn;
      state.view.reset({ x: s.x, z: s.z, heading: s.heading, altitude: s.altitude, speed: state.def.spec.spawnSpeed }, state.world);
      state.view.setAssist?.(state.settings?.assist !== false);
    },
    claimCrash: () => true,
    begin, update, dispose,
  };
}
