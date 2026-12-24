// The test pilot in the page (fly.mjs puts this after pilot.js, hands.js, look.js and systems.js into one script, before the game's code):
//   __fly.start({ skill, hands, seed, ends })   from now on it flies while the mission runs (skill 'idle': it only looks on and touches nothing)
//   __fly.now()                                 what is going on: phase, objective, place, the card on the screen
//   __fly.cost(n)                               what the mission's own things cost to draw here: frames with and without them, alternating
//   __fly.report()                              the run: samples, events, frame times, what the mission took per frame
// With dt the game's clock advances by that much per drawn frame from the first start() on (fly.mjs --rate): a flight then does not depend on how busy the
// computer is. While the game loads the clock is the real one: it waits so and so many seconds for the ground there, and must not be hurried.
(() => {
  const cfg = window.__FLY_CFG || {}, real = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window);
  let clock = 0, last = -1, fast = false;
  if (cfg.dt) {
    performance.now = () => (fast ? clock : real());
    window.requestAnimationFrame = (cb) => raf((ts) => { if (!fast) return cb(ts); if (ts !== last) { last = ts; clock += cfg.dt * 1000; } cb(clock); });
  }
  const F = window.__fly = { samples: [], events: [], frames: [], says: [], made: [], strip: {}, over: {}, cpu: { mission: 0, n: 0, max: 0 }, tagged: new Set() };
  const G = () => window.__game;

  // what the mission puts into the scene, told from the caller's file
  const watch = setInterval(() => {
    const s = G()?.scene; if (!s || s.__fly) return; s.__fly = true; clearInterval(watch);
    const add = s.add; s.add = function (...o) { if (/\/missions\//.test(new Error().stack)) for (const x of o) F.tagged.add(x); return add.apply(this, o); };
  }, 5);

  F.start = ({ skill = 'good', hands = 'pad', seed = 1, ends = [] } = {}) => {
    const P = window.__pilot, g = G(), spec = g.def.spec; if (cfg.dt && !fast) { clock = real(); fast = true; }
    F.stop?.(); F.samples.length = F.events.length = F.frames.length = 0; F.cpu = { mission: 0, n: 0, max: 0 }; let on = true, t0 = null, at = null, prev = '', hadHands = true;
    const head = F.head = P.createPilot({ skill: skill === 'idle' ? 'good' : skill, seed, spec, category: spec.category }); P.addSystems(head);
    const hand = F.hand = skill === 'idle' ? { kind: 'none', move() {}, letGo() {} } : P.createHands(hands, { target: window, doc: document, state: () => G().input.state, detent: () => spec.abDetent ?? null, category: spec.category });
    let look = null, w = null, tick = 0, looks = 0;
    F.stop = () => { on = false; hand.letGo(); };
    const step = () => {
      if (!on) return; requestAnimationFrame(step);
      const g = G(), rt = g?.mission, f = g?.view || g?.flight; if (!rt || !f) return;
      if (rt.__fly !== F) { rt.__fly = F; const u = rt.update; rt.update = function (...a) { const t = real(); try { return u.apply(this, a); } finally { const ms = real() - t; if (rt.phase === 'run') { F.cpu.mission += ms; F.cpu.n++; F.cpu.max = Math.max(F.cpu.max, ms); } } };
        const fl = rt.ui?.flash; if (fl) rt.ui.flash = (text, kind) => { if (text) F.says.push([rt.debug().t, text]); return fl.call(rt.ui, text, kind); }; }
      look ||= P.createLook({ world: g.world, ends, spec, lever: () => g.input.state.throttle });
      const now = performance.now(), dt = at == null ? 1 / 60 : Math.min(0.1, (now - at) / 1000); at = now;
      const key = `${rt.phase}|${rt.objective ? rt.objectives.indexOf(rt.objective) : -1}|${rt.objective?.index ?? ''}`;
      const d = rt.debug();
      if (key !== prev) { prev = key; F.events.push({ t: d.t, phase: rt.phase, obj: rt.objective?.def.type, i: rt.objective ? rt.objectives.indexOf(rt.objective) : null, k: rt.objective?.index }); }
      if (rt.phase === 'run' && !g.paused && !document.querySelector('.gkq-back.on')) {
        if (t0 == null) { t0 = now; F.t0real = real(); }
        w = look(f, rt, dt); const want = head.step(w, dt); hand.move(want); hadHands = true;
        const pf = window.__perf?.frames; if (pf) { const q = pf[pf.length - 1]; if (q && q.i !== tick) { tick = q.i; F.frames.push([d.t, +q.cpu.toFixed(1), +q.dt.toFixed(1), q.linkCount || 0, Math.round((q.upBytes || 0) / 1024), q.draws || 0]); if (q.linkCount && F.made.length < 40) F.made.push([d.t, ...whose(g, q.linkCount)]); } }
        const s = F.samples, l = s[s.length - 1];
        if (d.t - (F.stripAt ?? -9) >= 1) { F.stripAt = d.t; strip(); if (++looks % 3 === 1) over(d.t); }
        if (!l || d.t - l[0] >= 0.5) s.push([d.t, w.x, w.y, w.z, w.hdg, w.pitch, w.roll, w.kt, w.agl, w.vy, want.pitch, want.roll, want.lever ?? -1, rt.objectives.indexOf(rt.objective)].map((v) => +(+v).toFixed(2)));
      } else if (hadHands) { hand.letGo(); hadHands = false; }
    };
    requestAnimationFrame(step);
  };

  const text = (e) => (e ? e.innerText.replace(/\s*\n\s*/g, ' · ').trim() : null);
  F.now = () => {
    const g = G(), rt = g?.mission, f = g?.view, c = document.querySelector('.gkq-back.on .gkq-card'), d = rt?.debug();
    return { ready: !!g?.readyAt, ...d, paused: !!g?.paused, n: rt?.objectives.length, limit: rt?.mission?.limit ?? null, toField: f && rt?.objective?.def.type === 'land' && rt.objective.target ? Math.round(Math.hypot(rt.objective.target.x - f.position.x, rt.objective.target.z - f.position.z)) : null, result: rt?.result && { ok: rt.result.ok, reason: rt.result.reason, score: rt.result.score, stars: rt.result.stars, time: rt.result.time, rows: rt.result.rows }, card: text(c), tribute: !!rt?.mission.tribute,
      at: f && [Math.round(f.position.x), Math.round(f.position.y), Math.round(f.position.z)], kt: f && Math.round(f.ias / 0.514444), crashed: !!f?.crashed, reason: f?.crashReason || '', notes: [...(F.head?.notes || [])], missing: [...(F.hand?.missing || [])], q: g?.quality?.name || g?.quality?.id };
  };

  /** The mission's strip: a line of it that takes more than two lines, or runs over its neighbour or out of the strip. */
  const strip = () => {
    const o = document.querySelector('.gkq-obj'), p = document.querySelector('.gkq-prog'); if (!o || !o.clientWidth) return;
    const lines = Math.round(o.clientHeight / (parseFloat(getComputedStyle(o).lineHeight) || 18)), over = o.scrollWidth > o.clientWidth + 1, a = o.textContent, box = o.closest('.gkq-strip')?.getBoundingClientRect(), r = p?.getBoundingClientRect(), out = r && r.width && box && (r.right > box.right + 1 || r.left < box.left - 1);
    if ((lines > 2 || over || out) && !(F.strip[a]?.lines >= lines)) F.strip[a] = { lines, over, out: !!out, with: p?.textContent || '' };
  };
  /** Layers over more than 80 % of the screen while flying that blur it or tint it: a loading screen left standing, a card nobody closed, a class name used twice.
   *  A frame around the edges (the aircraft's own warning light) has a clear middle and does not count: a gradient is not a tint. */
  const over = (t) => {
    const W = innerWidth, H = innerHeight;
    const go = (e) => {
      const c = getComputedStyle(e); if (c.display === 'none' || +c.opacity < 0.03) return;
      const r = e.getBoundingClientRect(), w = Math.min(r.right, W) - Math.max(r.left, 0), h = Math.min(r.bottom, H) - Math.max(r.top, 0);
      if (w > 0 && h > 0 && w * h > 0.8 * W * H && c.visibility !== 'hidden' && e.tagName !== 'CANVAS' && e !== document.body) {
        const blur = (c.backdropFilter || c.webkitBackdropFilter || 'none') !== 'none', a = c.backgroundColor.match(/rgba?\([^)]*?(?:[,/]\s*([\d.]+)\s*)?\)$/), k = a ? (/^rgb\(/.test(c.backgroundColor) && !c.backgroundColor.includes('/') ? 1 : +(c.backgroundColor.match(/[\d.]+(?=\)$)/) || [0])[0]) : 0;
        if (blur || k > 0.03) { const n = `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().replace(/\s+/g, '.')}` : ''}`, o = F.over[n] ||= { from: t, blur, tint: +(k * c.opacity).toFixed(2), n: 0 }; o.to = t; o.n++; }
      }
      for (const x of e.children) go(x);
    };
    for (const e of document.body.children) if (!e.contains(G()?.renderer?.domElement) || e.tagName !== 'CANVAS') go(e);
  };
  /** The programs linked last and what is drawn with them: 'MeshStandardMaterial apron (airport/LTAC)'. */
  const whose = (g, n) => g.renderer.info.programs.slice(-n).map((p) => {
    const at = []; g.scene.traverse((o) => { for (const m of [].concat(o.material || [])) if (at.length < 3 && g.renderer.properties?.get(m).currentProgram === p) { const up = []; for (let q = o; q && up.length < 4; q = q.parent) if (q.name) up.push(q.name); at.push(`${m.name || m.type} on ${up.join(' < ') || o.type}`); } });
    return `${p.name || p.type}: ${at.join(' | ') || 'nothing in the scene'}`;
  });

  F.cost = (n = 20) => {
    const g = G(), r = g.renderer, gl = r.getContext?.(), px = new Uint8Array(4); if (!gl) return null;
    const own = []; for (const o of F.tagged) if (o.parent) o.traverseVisible((m) => { if (m.isMesh || m.isPoints || m.isLine || m.isSprite) own.push(m); });
    const draw = () => { const t = real(); r.render(g.scene, g.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return real() - t; };
    const A = [], B = [], info = r.info, auto = info.autoReset; info.autoReset = true; let da = 0, db = 0;
    draw();
    for (let i = 0; i < n; i++) for (const off of i % 2 ? [1, 0] : [0, 1]) { for (const m of own) m.visible = !off; const ms = draw(); (off ? B : A).push(ms); if (off) db = info.render.calls; else da = info.render.calls; }
    for (const m of own) m.visible = true; info.autoReset = auto;
    const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    return { t: g.mission?.debug().t, with: +med(A).toFixed(2), without: +med(B).toFixed(2), own: own.length, draws: [da, db] };
  };

  F.report = () => {
    const q = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : null, c = F.frames.map((f) => f[1]).sort((a, b) => a - b), d = F.frames.map((f) => f[2]).sort((a, b) => a - b);
    const g = G(), mem = performance.memory;
    return { events: F.events, says: F.says, strip: F.strip, over: F.over, samples: F.samples, frames: { n: c.length, cpu: { med: q(c, 0.5), p95: q(c, 0.95), p99: q(c, 0.99), max: q(c, 1) }, wall: { med: q(d, 0.5), p95: q(d, 0.95), p99: q(d, 0.99), max: q(d, 1) }, over50: c.filter((v) => v > 50).length, over100: c.filter((v) => v > 100).length,
      worst: F.frames.slice().sort((a, b) => b[1] - a[1]).slice(0, 8), links: F.frames.reduce((s, f) => s + f[3], 0), linkAt: F.frames.filter((f) => f[3]).slice(0, 12).map((f) => [f[0], f[3]]), made: F.made },
    mission: { cpu: F.cpu.n ? +(F.cpu.mission / F.cpu.n).toFixed(3) : 0, max: +F.cpu.max.toFixed(1) }, programs: g.renderer?.info?.programs?.length, geometries: g.renderer?.info?.memory?.geometries, textures: g.renderer?.info?.memory?.textures, heap: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null, realSec: F.t0real ? +((real() - F.t0real) / 1000).toFixed(1) : null };
  };
})();
