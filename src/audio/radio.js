// ATC radio player: the transmissions src/audio/radio-logic.js decides on, coloured like VHF AM voice radio, on the
// audio system's ATC bus (settings.volumes.atc). Created by src/audio/index.js once the context exists.
//
// One transmission: key click → clip parts back to back (≈ 0.1 s between them, as a controller pauses at the commas)
// with the carrier hiss under them → squelch tail. The colour is applied live (the clips are dry TTS):
//   input → high-pass 330 Hz → low-pass 2900 Hz (both 2nd order, ≈ 24 dB/oct together with the next pair)
//         → soft clip (WaveShaper, tanh) → presence peak 1.8 kHz → level → [duck] → ATC bus
// Per role: the controllers and the background pilots are 'far' (more drive and hiss), the player's own read-back is
// the cleaner sidetone. One frequency: one transmission at a time, the player's exchanges before the background, the
// background dropped when it waited too long. While an aural alert sounds (alertActive) no transmission starts and a
// running one is ducked by 10 dB: warnings are never covered by speech.
const COLOR = {
  ctl: { hp: 330, lp: 2900, drive: 2.4, peak: 4, level: 0.62, hiss: 0.016 },
  bg: { hp: 380, lp: 2600, drive: 3.0, peak: 5, level: 0.42, hiss: 0.022 },
  pilot: { hp: 280, lp: 3300, drive: 1.6, peak: 2, level: 0.55, hiss: 0.006 },
};
const colorOf = (role) => (role === 'ctl' ? COLOR.ctl : role === 'pilot' ? COLOR.pilot : COLOR.bg);
const PART_GAP = 0.09, KEY_LEAD = 0.07, TX_GAP_MIN = 0.7, TX_GAP_MAX = 1.3, TAIL = 0.17;
const MAX_WAIT = { player: 20, bg: 6 };

export function createRadioPlayer({ ctx, out, getBuffer, dir, alertActive = () => false, rng = Math.random }) {
  const chains = {};
  let master = null, noise = null;
  const queue = [];
  let cur = null;            // { msg, i (tx index), endAt, srcs[] }
  let nextFree = 0;          // earliest start of the next transmission
  let ducked = false;

  function setup() {
    if (master) return;
    master = ctx.createGain(); master.gain.value = 1; master.connect(out);
    const n = Math.round(ctx.sampleRate * 1.0);
    noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let s = 0x2545f491;
    for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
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
    const hp1 = bq('highpass', C.hp, 0.7), hp2 = bq('highpass', C.hp, 0.7);
    const lp1 = bq('lowpass', C.lp, 0.7), lp2 = bq('lowpass', C.lp, 0.7);
    const sh = ctx.createWaveShaper(); sh.curve = curve(C.drive); sh.oversample = 'none';
    const pk = bq('peaking', 1800, 1.1, C.peak);
    const lvl = ctx.createGain(); lvl.gain.value = C.level;
    input.connect(hp1).connect(hp2).connect(lp1).connect(sh).connect(lp2).connect(pk).connect(lvl).connect(master);
    // carrier hiss / squelch: band-passed noise into the same colour stage
    const hissBp = bq('bandpass', 1500, 0.6);
    const hiss = ctx.createGain(); hiss.gain.value = 0;
    hissBp.connect(hiss).connect(lp1);
    return (chains[kind] = { input, hissBp, hiss, C });
  }

  function say(msg) {
    if (!msg || !msg.tx || !msg.tx.length) return;
    queue.push({ ...msg, at: ctx.currentTime });
  }

  /** Load every part of a transmission; resolves to the buffers or null when any is missing. */
  const load = (tx) => Promise.all(tx.ids.map((id) => getBuffer(`${dir}/${id}`))).then((b) => (b.every(Boolean) ? b : null));

  function playTx(c, tx, bufs, t0) {
    const kind = tx.role === 'ctl' ? 'ctl' : tx.role === 'pilot' ? 'pilot' : 'bg';
    const ch = chain(kind);
    const srcs = [];
    // key click: a 3 ms burst at the start (the carrier coming up)
    const click = ctx.createBufferSource(); click.buffer = noise;
    const cg = ctx.createGain(); cg.gain.value = 0;
    cg.gain.setValueAtTime(0, t0); cg.gain.linearRampToValueAtTime(0.5, t0 + 0.002); cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.03);
    click.connect(cg).connect(ch.hissBp); click.start(t0, rng() * 0.5, 0.04); srcs.push(click);
    let t = t0 + KEY_LEAD;
    const gain = kind === 'bg' ? 0.75 + 0.35 * rng() : 1;          // other stations come in at different strengths
    for (const b of bufs) {
      const s = ctx.createBufferSource(); s.buffer = b;
      const g = ctx.createGain(); g.gain.value = gain;
      s.connect(g).connect(ch.input); s.start(t);
      s.onended = () => { try { g.disconnect(); } catch { /* */ } };
      srcs.push(s);
      t += b.duration + PART_GAP;
    }
    t -= PART_GAP;
    // carrier hiss under the speech, then the squelch tail (louder, falling) after the key is released
    const hs = ctx.createBufferSource(); hs.buffer = noise; hs.loop = true;
    hs.connect(ch.hissBp);
    const H = ch.hiss.gain;
    H.cancelScheduledValues(t0);
    H.setValueAtTime(0, t0); H.linearRampToValueAtTime(ch.C.hiss, t0 + 0.01);
    H.setValueAtTime(ch.C.hiss, t); H.linearRampToValueAtTime(ch.C.hiss * 9, t + 0.012); H.exponentialRampToValueAtTime(0.0005, t + TAIL);
    H.setValueAtTime(0, t + TAIL + 0.01);
    hs.start(t0, rng() * 0.9); hs.stop(t + TAIL + 0.03); srcs.push(hs);
    hs.onended = () => { try { hs.disconnect(); } catch { /* */ } };
    c.srcs = srcs;
    return t + TAIL;
  }

  function startNext(now) {
    // the player's exchanges first, then age; stale background dropped
    for (let i = queue.length - 1; i >= 0; i--) if (now - queue[i].at > (MAX_WAIT[queue[i].kind] ?? 10)) queue.splice(i, 1);
    if (!queue.length) return;
    queue.sort((a, b) => b.prio - a.prio || a.at - b.at);
    const msg = queue.shift();
    setup();
    cur = { msg, i: 0, endAt: Infinity, srcs: [], loading: true };
    nextTx(cur, now);
  }
  function nextTx(c, now) {
    const tx = c.msg.tx[c.i];
    c.loading = true;
    load(tx).then((bufs) => {
      if (cur !== c) return;
      c.loading = false;
      if (!bufs) { cur = null; return; }                  // a clip is missing: the whole message is skipped
      const t0 = Math.max(ctx.currentTime + 0.03, now);
      c.endAt = playTx(c, tx, bufs, t0);
    }, () => { if (cur === c) cur = null; });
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
      if (cur.loading || now < cur.endAt) return;
      cur.i++;
      if (cur.i < cur.msg.tx.length) { cur.endAt = Infinity; const gap = TX_GAP_MIN + (TX_GAP_MAX - TX_GAP_MIN) * rng(); nextTx(cur, now + gap); return; }
      cur = null;
      nextFree = now + 1.5 + rng();
    }
    if (!alert && now >= nextFree && queue.length) startNext(now);
  }

  /** Stop at once (pause, crash, respawn, mode off): the running transmission is cut, the queue emptied. */
  function stop() {
    queue.length = 0;
    if (cur) { for (const s of cur.srcs) { try { s.stop(); } catch { /* */ } } cur = null; }
    for (const k in chains) { const H = chains[k].hiss.gain; H.cancelScheduledValues(0); H.value = 0; }
  }

  return {
    say, update, stop,
    get busy() { return !!cur || queue.length > 0; },
    get debug() { return { playing: cur ? cur.msg.tx.map((t) => t.ids.join('+')) : null, queued: queue.length }; },
  };
}
