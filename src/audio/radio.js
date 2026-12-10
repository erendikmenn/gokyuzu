// ATC radio player: the transmissions src/audio/radio-logic.js decides on, coloured like VHF AM voice radio, on the
// audio system's ATC bus (settings.volumes.atc). Created by src/audio/index.js once the context exists.
//
// One transmission: key click → clip parts back to back (≈ 0.06 s between them: the call sign and the sentence run
// together) with the carrier hiss under them → squelch tail. The colour is applied live (the clips are dry TTS;
// tools/audio/gen_radio_trial2.py renders the same chain offline, docs/audio/ses-plani.md §8):
//   input → [oxygen mask: low-pass 2.6 kHz + 850 Hz cavity peak, the fighter pilot]
//         → high-pass 300 Hz ×2 → low-pass 3 kHz → compressor (4:1, fast) → soft clip (tanh) → low-pass 3 kHz
//         → presence peak 1.8 kHz → fading (slow level swing; distant background stations: deeper, short drop-outs)
//         → level → [duck] → ATC bus   (carrier hiss and static crackle enter at the soft clipper)
// The first ~50 ms of a transmission are swallowed (the carrier comes up a moment after the key). Per role: the
// controllers and the background pilots are 'far' (more drive and hiss), the player's own read-back is the cleaner
// sidetone. One frequency: one transmission at a time, the player's exchanges before the background, the background
// dropped when it waited too long. While an aural alert sounds (alertActive) no transmission starts (each one is
// checked when it is due, read-backs too) and a running one is ducked by 10 dB: warnings are never covered by speech.
// A player message dropped unheard (expired, a clip missing, stopped) calls its onDrop: the logic gives it again.
// onCaption({ who, text, dur }) for each transmission that starts (the HUD's radio caption line).
const COLOR = {
  // hiss: the carrier noise under the speech; crk: the static crackle (pops and short bursts, the user asked for an
  // audible "cızırtı"); both go into the soft clipper, so they saturate with the voice like a real AM receiver
  ctl: { hp: 300, lp: 3000, drive: 2.6, peak: 4, level: 0.48, hiss: 0.042, crk: 0.34, fade: 0.12, drop: 0 },
  bg: { hp: 340, lp: 2800, drive: 3.2, peak: 5, level: 0.36, hiss: 0.06, crk: 0.5, fade: 0.32, drop: 0.55 },
  pilot: { hp: 280, lp: 3200, drive: 1.8, peak: 2, level: 0.5, hiss: 0.018, crk: 0.12, fade: 0, drop: 0 },
  mask: { hp: 280, lp: 3000, drive: 2.0, peak: 2, level: 0.55, hiss: 0.018, crk: 0.12, fade: 0, drop: 0, mask: true },
};
const PART_GAP = 0.06, KEY_LEAD = 0.07, SWALLOW = 0.05, TX_GAP_MIN = 0.6, TX_GAP_MAX = 1.2, TAIL = 0.26;
const MAX_WAIT = { player: 20, bg: 6 };

export function createRadioPlayer({ ctx, out, getBuffer, dir, alertActive = () => false, rng = Math.random, onCaption = null }) {
  const chains = {};
  let master = null, noise = null, crackle = null;
  const queue = [];
  let cur = null;            // { msg, i (tx index), endAt, srcs[], loading, loadAt, bufs, due }
  let nextFree = 0;          // earliest start of the next transmission
  let ducked = false;
  let lowMode = false;       // 'low': only the player's clearances and frequency changes

  function setup() {
    if (master) return;
    master = ctx.createGain(); master.gain.value = 1; master.connect(out);
    const n = Math.round(ctx.sampleRate * 1.0);
    noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let s = 0x2545f491;
    for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
    // static crackle, 2 s (looped from a random point): sparse pops (≈ 25 a second, 1–3 ms decaying noise) and a few
    // short dense bursts (60–200 ms) like a bad contact or a distant spark
    const sr = ctx.sampleRate, m = Math.round(sr * 2);
    crackle = ctx.createBuffer(1, m, sr);
    const q = crackle.getChannelData(0);
    const u = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    const pop = (at, amp) => {
      const len = Math.round(sr * (0.001 + 0.002 * u())), sign = u() < 0.5 ? -1 : 1;
      for (let j = 0; j < len && at + j < m; j++) q[at + j] += sign * amp * (0.4 + 0.6 * u()) * Math.exp(-4 * j / len);
    };
    for (let k = 0; k < 50; k++) pop(Math.floor(u() * m), 0.25 + 0.75 * u() * u());
    for (let b = 0; b < 3; b++) {
      const at = Math.floor(u() * (m - sr * 0.2)), len = Math.round(sr * (0.06 + 0.14 * u()));
      for (let k = 0; k < len * 0.03; k++) pop(at + Math.floor(u() * len), 0.2 + 0.5 * u());
    }
  }
  const curve = (drive) => {
    const c = new Float32Array(1024), k = Math.tanh(drive);
    for (let i = 0; i < 1024; i++) { const x = (i / 511.5) - 1; c[i] = Math.tanh(drive * x) / k; }
    return c;
  };
  function chain(kind) {
    if (chains[kind]) return chains[kind];
    const C = COLOR[kind];
    const bq = (type, f, q, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; };
    const input = ctx.createGain(); input.gain.value = 0.9;
    let head = input;
    if (C.mask) { const m1 = bq('lowpass', 2600, 0.7), m2 = bq('peaking', 850, 2, 6); head.connect(m1).connect(m2); head = m2; }
    const hp1 = bq('highpass', C.hp, 0.7), hp2 = bq('highpass', C.hp, 0.7);
    const lp1 = bq('lowpass', C.lp, 0.7), lp2 = bq('lowpass', C.lp, 0.7);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.knee.value = 6; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.08;
    const make = ctx.createGain(); make.gain.value = 1.6;
    const sh = ctx.createWaveShaper(); sh.curve = curve(C.drive); sh.oversample = 'none';
    const pk = bq('peaking', 1800, 1.1, C.peak);
    const fade = ctx.createGain(); fade.gain.value = 1;
    const lvl = ctx.createGain(); lvl.gain.value = C.level;
    head.connect(hp1).connect(hp2).connect(lp1).connect(comp).connect(make).connect(sh).connect(lp2).connect(pk).connect(fade).connect(lvl).connect(master);
    // carrier hiss / squelch: band-passed noise into the colour stage after the compressor (it does not pump)
    const hissBp = bq('bandpass', 1500, 0.6);
    const hiss = ctx.createGain(); hiss.gain.value = 0;
    hissBp.connect(hiss).connect(sh);
    const crkHp = bq('highpass', 600, 0.7);
    const crk = ctx.createGain(); crk.gain.value = 0;
    crkHp.connect(crk).connect(sh);
    return (chains[kind] = { input, hissBp, hiss, crkHp, crk, fade, C });
  }

  function say(msg) {
    if (!msg || !msg.tx || !msg.tx.length) return;
    if (lowMode && msg.kind !== 'player') return;
    queue.push({ ...msg, at: ctx.currentTime });
  }
  // reason: 'expired' (waited too long), 'stopped' (pause, restart, mode), 'missing' (a clip not found: not given again)
  const dropped = (msg, reason) => { if (msg && msg.onDrop) { try { msg.onDrop(reason); } catch { /* */ } } };

  /** Load every part of a transmission; resolves to the buffers or null when any is missing. */
  const load = (tx) => Promise.all(tx.ids.map((id) => getBuffer(`${dir}/${id}`))).then((b) => (b.every(Boolean) ? b : null));

  function playTx(c, tx, bufs, t0) {
    const kind = tx.mask ? 'mask' : tx.role === 'ctl' ? 'ctl' : tx.role === 'pilot' ? 'pilot' : 'bg';
    const ch = chain(kind);
    const C = ch.C;
    const srcs = [];
    // key click: a 3 ms burst at the start (the carrier coming up)
    const click = ctx.createBufferSource(); click.buffer = noise;
    const cg = ctx.createGain(); cg.gain.value = 0;
    cg.gain.setValueAtTime(0, t0); cg.gain.linearRampToValueAtTime(0.5, t0 + 0.002); cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.03);
    click.connect(cg).connect(ch.hissBp); click.start(t0, rng() * 0.5, 0.04); srcs.push(click);
    click.onended = () => { try { cg.disconnect(); } catch { /* */ } };
    let t = t0 + KEY_LEAD;
    const ts = t;
    const gain = kind === 'bg' ? 0.75 + 0.35 * rng() : 1;          // other stations come in at different strengths
    bufs.forEach((b, i) => {
      const s = ctx.createBufferSource(); s.buffer = b;
      const g = ctx.createGain(); g.gain.value = gain;
      if (i === 0) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * 0.15, t + SWALLOW * 0.6); g.gain.linearRampToValueAtTime(gain, t + SWALLOW); }
      s.connect(g).connect(ch.input); s.start(t);
      s.onended = () => { try { g.disconnect(); } catch { /* */ } };
      srcs.push(s);
      t += b.duration + PART_GAP;
    });
    t -= PART_GAP;
    // fading: a slow swing of the level over the transmission; far stations also drop out for a moment
    const F = ch.fade.gain;
    F.cancelScheduledValues(t0); F.setValueAtTime(1, t0);
    if (C.fade > 0) {
      const per = 1.2 + 1.5 * rng();
      for (let x = ts + per * rng(); x < t; x += per * (0.6 + 0.8 * rng())) F.setTargetAtTime(1 - C.fade * rng(), x, 0.25);
      if (C.drop > 0 && rng() < C.drop && t - ts > 1.2) {
        const x = ts + 0.4 + (t - ts - 0.8) * rng();
        F.setTargetAtTime(0.12, x, 0.012); F.setTargetAtTime(1 - C.fade * 0.5, x + 0.06 + 0.08 * rng(), 0.02);
      }
      F.setTargetAtTime(1, t, 0.05);
    }
    // carrier hiss under the speech, then the squelch tail (louder, falling) after the key is released
    const hs = ctx.createBufferSource(); hs.buffer = noise; hs.loop = true;
    hs.connect(ch.hissBp);
    const H = ch.hiss.gain;
    H.cancelScheduledValues(t0);
    H.setValueAtTime(0, t0); H.linearRampToValueAtTime(C.hiss, t0 + 0.01);
    H.setValueAtTime(C.hiss, t); H.linearRampToValueAtTime(Math.min(0.3, C.hiss * 7), t + 0.012); H.exponentialRampToValueAtTime(0.0005, t + TAIL);
    H.setValueAtTime(0, t + TAIL + 0.01);
    hs.start(t0, rng() * 0.9); hs.stop(t + TAIL + 0.03); srcs.push(hs);
    hs.onended = () => { try { hs.disconnect(); } catch { /* */ } };
    // static crackle over the whole transmission and its squelch tail
    const cs = ctx.createBufferSource(); cs.buffer = crackle; cs.loop = true;
    cs.connect(ch.crkHp);
    const K = ch.crk.gain;
    K.cancelScheduledValues(t0);
    K.setValueAtTime(0, t0); K.linearRampToValueAtTime(C.crk, t0 + 0.01);
    K.setValueAtTime(C.crk, t + TAIL * 0.6); K.linearRampToValueAtTime(0, t + TAIL);
    cs.start(t0, rng() * 1.9); cs.stop(t + TAIL + 0.03); srcs.push(cs);
    cs.onended = () => { try { cs.disconnect(); } catch { /* */ } };
    c.srcs = srcs;
    if (onCaption && tx.cap) { try { onCaption({ who: tx.who || (tx.role === 'pilot' ? 'you' : 'atc'), text: tx.cap, dur: t + TAIL - t0, kind: c.msg.kind }); } catch { /* */ } }
    return t + TAIL;
  }

  function startNext(now) {
    // the player's exchanges first, then age; stale ones dropped (a dropped clearance is given again by the logic)
    for (let i = queue.length - 1; i >= 0; i--) if (now - queue[i].at > (MAX_WAIT[queue[i].kind] ?? 10)) dropped(queue.splice(i, 1)[0], 'expired');
    if (!queue.length) return;
    queue.sort((a, b) => b.prio - a.prio || a.at - b.at);
    const msg = queue.shift();
    setup();
    cur = { msg, i: 0, endAt: Infinity, srcs: [], loading: true };
    nextTx(cur, now);
  }
  function nextTx(c, due) {
    const tx = c.msg.tx[c.i];
    c.loading = true; c.bufs = null; c.due = due; c.loadAt = ctx.currentTime;
    load(tx).then((bufs) => {
      if (cur !== c) return;
      c.loading = false;
      // a clip is missing: the whole message is skipped (after the controller spoke: as heard, not given again)
      if (!bufs) { cur = null; dropped(c.msg, c.i > 0 ? 'heard' : 'missing'); return; }
      c.bufs = bufs;                                        // played by update() when due and no alert sounds
    }, () => { if (cur === c) { cur = null; dropped(c.msg, c.i > 0 ? 'heard' : 'missing'); } });
  }

  function update({ cockpit = true } = {}) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const alert = !!alertActive();
    if (master) {
      const want = (alert ? 0.32 : 1) * (cockpit ? 1 : 0.7);
      if (want !== ducked) { master.gain.setTargetAtTime(want, now, alert ? 0.04 : 0.25); ducked = want; }
    }
    if (cur) {
      if (cur.loading) {
        // a stalled fetch does not hold the frequency: past the message's wait limit it is given up
        if (now - cur.loadAt > (MAX_WAIT[cur.msg.kind] ?? 10)) { const m = cur.msg; cur = null; dropped(m, 'expired'); }
        return;
      }
      if (cur.bufs) {                                       // decoded, waiting for its time (and for a quiet cockpit)
        const m = cur.msg;
        // no longer applies (lifted off before "vacate"), the mode went to 'low', or waited too long: dropped unsaid
        if ((m.valid && !m.valid()) || (lowMode && m.kind !== 'player')) { cur = null; return; }
        if (cur.i === 0 && now - m.at > (MAX_WAIT[m.kind] ?? 10)) { cur = null; dropped(m, 'expired'); return; }
        if (alert || now < cur.due) {
          if (now - cur.due > (MAX_WAIT[m.kind] ?? 10)) { cur = null; dropped(m, 'expired'); }
          return;
        }
        const b = cur.bufs; cur.bufs = null;
        cur.startAt = Math.max(now + 0.03, cur.due);
        cur.pend = b;
        cur.endAt = playTx(cur, m.tx[cur.i], b, cur.startAt);
        return;
      }
      if (alert && cur.pend && now < cur.startAt) {         // an alert in the last moment before key-up: wait again
        for (const s of cur.srcs) { try { s.stop(); } catch { /* */ } }
        for (const k in chains) for (const G of [chains[k].hiss.gain, chains[k].crk.gain]) { G.cancelScheduledValues(0); G.value = 0; }
        cur.bufs = cur.pend; cur.pend = null; cur.srcs = []; cur.endAt = Infinity;
        if (onCaption) { try { onCaption(null); } catch { /* */ } }   // (its caption comes again with the retry)
        return;
      }
      if (now < cur.endAt) return;
      cur.pend = null;
      cur.i++;
      if (cur.i < cur.msg.tx.length) { cur.endAt = Infinity; nextTx(cur, now + TX_GAP_MIN + (TX_GAP_MAX - TX_GAP_MIN) * rng()); return; }
      cur = null;
      nextFree = now + 1.5 + rng();
    }
    if (!alert && now >= nextFree && queue.length) startNext(now);
  }

  /** Stop at once (pause, mute, crash, respawn, mode off): the running transmission is cut, the queue emptied. */
  function stop() {
    const msgs = queue.splice(0);
    if (cur) { msgs.push(cur.msg); for (const s of cur.srcs) { try { s.stop(); } catch { /* */ } } cur = null; }
    for (const k in chains) { for (const G of [chains[k].hiss.gain, chains[k].crk.gain]) { G.cancelScheduledValues(0); G.value = 0; } const F = chains[k].fade.gain; F.cancelScheduledValues(0); F.value = 1; }
    for (const m of msgs) dropped(m, 'stopped');
    if (onCaption) { try { onCaption(null); } catch { /* */ } }   // the caption of a cut transmission goes too
  }
  /** 'low': the background and the traffic information leave the queue (a running transmission ends). */
  function setMode(m) {
    lowMode = m === 'low';
    if (lowMode) for (let i = queue.length - 1; i >= 0; i--) if (queue[i].kind !== 'player' || queue[i].prio < 2) queue.splice(i, 1);
  }

  return {
    say, update, stop, setMode,
    get busy() { return !!cur || queue.length > 0; },
    get debug() { return { playing: cur ? cur.msg.tx.map((t) => t.ids.join('+')) : null, queued: queue.length }; },
  };
}
