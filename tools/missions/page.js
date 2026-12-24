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
  const F = window.__fly = { samples: [], events: [], frames: [], says: [], made: [], words: [], landings: [], apps: [], strip: {}, over: {}, clash: {}, cpu: { mission: 0, n: 0, max: 0 }, tagged: new Set() };
  const G = () => window.__game;

  // what the mission puts into the scene, told from the caller's file
  const watch = setInterval(() => {
    const s = G()?.scene; if (!s || s.__fly) return; s.__fly = true; clearInterval(watch);
    const add = s.add; s.add = function (...o) { if (/\/missions\//.test(new Error().stack)) for (const x of o) F.tagged.add(x); return add.apply(this, o); };
  }, 5);

  F.start = ({ skill = 'good', hands = 'pad', seed = 1, ends = [], beside = false, approach = null } = {}) => {
    const P = window.__pilot, g = G(), spec = g.def.spec; if (cfg.dt && !fast) { clock = real(); fast = true; }
    F.ends = ends; F.stop?.(); F.samples.length = F.events.length = F.frames.length = F.words.length = F.landings.length = F.apps.length = 0; F.cpu = { mission: 0, n: 0, max: 0 }; let on = true, t0 = null, at = null, prev = '', hadHands = true;
    const head = F.head = P.createPilot({ skill: skill === 'idle' ? 'good' : skill, seed, spec, category: spec.category }); P.addSystems(head); head.st.beside = beside;
    const hand = F.hand = skill === 'idle' ? { kind: 'none', move() {}, letGo() {} } : P.createHands(hands, { target: window, doc: document, state: () => G().input.state, detent: () => spec.abDetent ?? null, category: spec.category });
    let look = null, w = null, tick = 0, looks = 0, word = null;
    // every message on the screen, whoever writes it (the mission, the radio, the aircraft); with it what the strip says, without its numbers
    const tell = (text) => { const rt = G()?.mission; if (text && rt?.phase === 'run') F.words.push([rt.debug().t, text]); }, toast = document.querySelector('.gkh-toast');
    if (toast) { F.toast?.disconnect(); F.toast = new MutationObserver(() => tell(toast.textContent)); F.toast.observe(toast, { childList: true, characterData: true, subtree: true }); }
    F.stop = () => { on = false; hand.letGo(); };
    const step = () => {
      if (!on) return; requestAnimationFrame(step);
      const g = G(), rt = g?.mission, f = g?.view || g?.flight; if (!rt || !f) return;
      if (rt.__fly !== F) { rt.__fly = F; const u = rt.update; rt.update = function (...a) { const t = real(); try { return u.apply(this, a); } finally { const ms = real() - t; if (rt.phase === 'run') { F.cpu.mission += ms; F.cpu.n++; F.cpu.max = Math.max(F.cpu.max, ms); } } };
        // each landing as the game's own card tells it, with the runway, and what the mission's step asked for
        for (const o of rt.objectives) { const l = o.onLanding, d = o.def; o.onLanding = function (card, td) { F.landings.push({ t: rt.debug().t, step: rt.objectives.indexOf(o), runway: card?.runway || null, on: !!card?.onRunway, points: card?.points, stars: card?.stars, label: card?.label, asked: d.type === 'land' ? d.runways || d.airports || 'any' : d.type, apt: card?.runway?.split(' ')[0], x: td && Math.round(td.x), z: td && Math.round(td.z) }); return l.call(this, card, td); }; }
        const fl = rt.ui?.flash; if (fl) rt.ui.flash = (text, kind) => { if (text) F.says.push([rt.debug().t, text]); return fl.call(rt.ui, text, kind); }; }
      look ||= P.createLook({ world: g.world, ends, spec, lever: () => g.input.state.throttle });
      const now = performance.now(), dt = at == null ? 1 / 60 : Math.min(0.1, (now - at) / 1000); at = now;
      const key = `${rt.phase}|${rt.objective ? rt.objectives.indexOf(rt.objective) : -1}|${rt.objective?.index ?? ''}`;
      const d = rt.debug();
      if (key !== prev) { prev = key; F.events.push({ t: d.t, phase: rt.phase, obj: rt.objective?.def.type, i: rt.objective ? rt.objectives.indexOf(rt.objective) : null, k: rt.objective?.index }); }
      const said = rt.objective ? `${rt.objective.label ?? ''} · ${rt.objective.progress ?? ''}`.replace(/[\d.,:]+/g, '0') : null; if (said !== word) { if (word != null) tell(said); word = said; }
      if (rt.phase === 'run' && !g.paused && !document.querySelector('.gkq-back.on')) {
        if (t0 == null) { t0 = now; F.t0real = real(); }
        w = look(f, rt, dt); const want = head.step(w, dt), app = (g.flight?.assist || f.assist)?.app;
        const to = app ? `${app.rw?.name || app.name || '?'} ${app.stage}` : ''; if (to !== F.app) { F.app = to; if (F.apps.length < 60) F.apps.push([d.t, to, app && Math.round(app.dist || 0)]); }
        // "İnişe geç" was pressed: the sticks are let go, as the game says one may, down to the end of the landing roll
        const flown = F.apps.some((a) => a[1]), near = approach != null && !flown && !(now - F.nearAt > 25000) && !w.onGround && rt.objective?.lands && (!approach || toAsked(rt.objective, f) < approach * 1000);
        if (approach != null && (app || w.onGround && flown)) { if (hadHands) hand.letGo(); hadHands = false; }
        else if (near) { F.nearAt ??= now; hand.move({ ...want, pitch: 0, roll: 0, yaw: 0, brake: 0, press: w.ap && now - (F.apOff ?? -9e9) > 3000 ? (F.apOff = now, ['autopilot']) : [] }); hadHands = true; }      // (the button stays away while the autopilot is on: off with it, and nothing else till it is clicked; no button for 25 s: there is none here, he lands by himself)
        else { hand.move(want); hadHands = true; }
        const pf = window.__perf?.frames; if (pf) { const q = pf[pf.length - 1]; if (q && q.i !== tick) { tick = q.i; F.frames.push([d.t, +q.cpu.toFixed(1), +q.dt.toFixed(1), q.linkCount || 0, Math.round((q.upBytes || 0) / 1024), q.draws || 0]); if (q.linkCount && F.made.length < 40) F.made.push([d.t, ...whose(g, q.linkCount)]); } }
        const s = F.samples, l = s[s.length - 1];
        if (d.t - (F.stripAt ?? -9) >= 1) { F.stripAt = d.t; strip(); if (++looks % 3 === 1) { over(d.t); clash(d.t); } }
        if (!l || d.t - l[0] >= 0.5) s.push([d.t, w.x, w.y, w.z, w.hdg, w.pitch, w.roll, w.kt, w.agl, w.vy, want.pitch, want.roll, want.lever ?? -1, rt.objectives.indexOf(rt.objective)].map((v) => +(+v).toFixed(2)));
      } else if (hadHands) { hand.letGo(); hadHands = false; }
    };
    requestAnimationFrame(step);
  };

  const text = (e) => (e ? e.innerText.replace(/\s*\n\s*/g, ' · ').trim() : null);
  /** How far to the nearest end of the runways the landing step asks for. */
  const toAsked = (o, f) => {
    const d = o?.def; if (!f || d?.type !== 'land') return null;
    const e = (F.ends || []).filter((e) => (d.runways ? d.runways.includes(e.name) : d.airports ? d.airports.includes(e.airport || e.name.split(' ')[0]) : true)).map((e) => Math.hypot((e.aimX ?? e.x) - f.position.x, (e.aimZ ?? e.z) - f.position.z));
    return e.length ? Math.round(Math.min(...e)) : null;
  };
  F.now = () => {
    const g = G(), rt = g?.mission, f = g?.view, c = document.querySelector('.gkq-back.on .gkq-card'), d = rt?.debug();
    return { ready: !!g?.readyAt, ...d, paused: !!g?.paused, n: rt?.objectives.length, limit: rt?.mission?.limit ?? null, toField: f && rt?.objective?.def.type === 'land' && rt.objective.target ? Math.round(Math.hypot(rt.objective.target.x - f.position.x, rt.objective.target.z - f.position.z)) : null, result: rt?.result && { ok: rt.result.ok, reason: rt.result.reason, score: rt.result.score, stars: rt.result.stars, time: rt.result.time, rows: rt.result.rows }, card: text(c), tribute: !!rt?.mission.tribute, said: `${rt?.objective?.label ?? ''} · ${rt?.objective?.progress ?? ''} | ${document.querySelector('.gkh-toast.show')?.textContent || ''}`, lands: !!rt?.objective?.lands, app: (g?.flight?.assist || f?.assist)?.app ? 1 : 0, toAsked: toAsked(rt?.objective, f), to: (() => { const o = rt?.objective, p = o && (o.target || (o.def.x != null ? o.def : null)); return p && f ? Math.round(Math.hypot(p.x - f.position.x, p.z - f.position.z)) : toAsked(o, f); })(),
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
  /** Written over each other: two pieces of text of different elements whose lines share more than 3 × 3 px of the screen while flying (the page's own text; what is
   *  drawn into a canvas is not known here). Named once with the first and the last time and how often it was seen: a line sliding past another counts 1. `real`: the same in s of the real
   *  clock. A message goes away by the real one: with --rate it outlives what comes after it, and lies on things a player never sees it on. */
  const clash = (t) => {
    const all = [], it = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n; (n = it.nextNode()) && all.length < 400;) {
      const e = n.parentElement; if (!n.data.trim() || !e || /^(SCRIPT|STYLE|OPTION)$/.test(e.tagName) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      let o = 1; for (let q = e; q; q = q.parentElement) o *= +getComputedStyle(q).opacity; if (o < 0.15) continue;
      r.selectNodeContents(n); for (const b of r.getClientRects()) if (b.width > 3 && b.height > 3 && b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight) all.push({ e, b, text: n.data.trim() });
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const A = all[i], B = all[j]; if (A.e === B.e || A.e.contains(B.e) || B.e.contains(A.e)) continue;
      const w = Math.min(A.b.right, B.b.right) - Math.max(A.b.left, B.b.left), h = Math.min(A.b.bottom, B.b.bottom) - Math.max(A.b.top, B.b.top); if (w <= 3 || h <= 3) continue;
      const name = (x) => `${x.e.closest('[class]')?.className || x.e.tagName} "${x.text.replace(/[\d.,]+/g, '0').slice(0, 40)}"`, k = `${name(A)} × ${name(B)}`; if (!F.clash[k] && Object.keys(F.clash).length >= 40) continue;
      const c = F.clash[k] ||= { from: t, n: 0, px: 0, at: null, since: real() }; c.to = t; c.n++; c.real = +((real() - c.since) / 1000).toFixed(1); if (w * h > c.px) { c.px = Math.round(w * h); c.at = [Math.round(Math.max(A.b.left, B.b.left)), Math.round(Math.max(A.b.top, B.b.top))]; }
    }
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
    return { livery: g.liveryName ?? null, events: F.events, says: F.says, words: F.words, landings: F.landings, apps: F.apps, strip: F.strip, over: F.over, clash: F.clash, samples: F.samples, frames: { n: c.length, cpu: { med: q(c, 0.5), p95: q(c, 0.95), p99: q(c, 0.99), max: q(c, 1) }, wall: { med: q(d, 0.5), p95: q(d, 0.95), p99: q(d, 0.99), max: q(d, 1) }, over50: c.filter((v) => v > 50).length, over100: c.filter((v) => v > 100).length,
      worst: F.frames.slice().sort((a, b) => b[1] - a[1]).slice(0, 8), links: F.frames.reduce((s, f) => s + f[3], 0), linkAt: F.frames.filter((f) => f[3]).slice(0, 12).map((f) => [f[0], f[3]]), made: F.made },
    mission: { cpu: F.cpu.n ? +(F.cpu.mission / F.cpu.n).toFixed(3) : 0, max: +F.cpu.max.toFixed(1) }, programs: g.renderer?.info?.programs?.length, geometries: g.renderer?.info?.memory?.geometries, textures: g.renderer?.info?.memory?.textures, heap: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null, realSec: F.t0real ? +((real() - F.t0real) / 1000).toFixed(1) : null };
  };
})();
