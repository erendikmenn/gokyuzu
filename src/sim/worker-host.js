// Worker SimHost (?sim=worker; docs/arch/sim-split.md "Worker host"): the flight model runs in a worker
// (src/sim/worker-core.js); the page keeps the FlightView, decoded from a private copy of the published slot.
//
//   const host = await startWorkerHost({ worker, world, fdm })   // null when the world cannot be mirrored; fdm: the
//                           WASM core (Module / bytes / absolute URL) or null; host.fdm: 'wasm' | 'js' (+ fdmError)
//   const view = await host.create(def, { contacts, failureSeed })   // resolves with the first snapshot
//   host.step(dt, input)    posts the step (lockstep: the frame's dt, as the in-thread host); at most 2 in flight,
//                           more dt is merged into the next step (clamped to 0.1 s like main.js)
//   host.frame()            the newest snapshot the worker published (normally the previous frame's step)
//   host.exec(name, …)      a command: its own message, applied and published at once in the worker; returns a
//                           provisional value (see PREDICT) — the snapshot shows the model's answer one frame later
//   host.commandResult(action, value)  resolves with this specific command’s acknowledgement (ground service)
//   host.afterSync(fn)      fn once every command sent so far is in the view (resetFlight: the lever follows the
//                           reset engine state); no step is posted between a reset and its snapshot
//
// Transport: postMessage always carries commands, steps, events, interned strings and references. The snapshot slot
// itself is posted back (≈ 5 KB) unless the page is cross-origin isolated: then the worker publishes into a
// SharedArrayBuffer and the page seqlock-copies the slot each result announces (the copy is never the persistent
// objects: the view decodes the private copy).
import { layout, createBuffer, StringTable, RefTable, H, SLOT, storeIndex } from './schema.js';
import { normalizeWeather } from '../flight/weather.js';
import { FlightView } from './view.js';
import { DETACHED, newSeed } from './host.js';
import { createWorldFeed } from './world-query.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { routeData } from './worker-core.js';

// provisional answers of commands whose caller reads the return value at once (the model's own answer is in the
// next snapshot); everything else answers undefined
const PREDICT = {
  failInject: (v, kind) => !!(v.failures.supports(kind) && !v.failures.has(kind)),
  engageNav: (v) => !!(v.nav && v.nav.valid) && !v.onGround,
  assistApproach: (v, on) => (on ? !!(v.assist && v.assist.on) && !v.crashed && !v.onGround : undefined),
  setWeather: (v, cfg) => normalizeWeather(cfg ?? null),   // (the model returns the normalized settings)
};

export async function startWorkerHost({ worker, world, shared = typeof SharedArrayBuffer === 'function' && !!globalThis.crossOriginIsolated, testWorld = null, fdm = null, timeoutMs = 15000 }) {
  const feed = testWorld ? null : createWorldFeed(world);
  if (!feed && !testWorld) return null;
  const L = layout();
  const f64 = createBuffer(L);   // private: the view decodes this
  const i32 = new Int32Array(f64.buffer, f64.byteOffset + H.activeI32 * 8, 2);
  const sab = shared ? createBuffer(L, { shared: true }) : null;
  const sabI32 = sab ? new Int32Array(sab.buffer, sab.byteOffset + H.activeI32 * 8, 2) : null;
  const strings = new StringTable(), refs = new RefTable();
  let view = null, def = null, nextId = 1, inFlight = 0, pendingDt = 0, barrier = 0, stepped = false;
  let lever = null, written = NaN, tick = 0, failed = null, maskPending = 0;
  let creating = null;          // { id, view }: the view goes live with its create's result
  const scratch = new Float64Array(L.slotSize);
  const waiters = new Map();   // id → resolve (create, init)
  let afterQueue = [];          // [id, fn]
  let route = null, routeOff = null;
  let lastAsked = 0, lastResId = 0;   // the last message that gets a result / the last result seen
  let routeDyn = '';                   // the route's dynamic state as the worker last knew it (see routePost)

  const send = (msg, transfer) => {
    if (failed) return 0;
    if (feed && feed.pending) { const f = feed.flush(); worker.postMessage({ t: 'feed', msgs: f.msgs }, f.transfer); }
    msg.id = nextId++;
    if (msg.t === 'cmd' || msg.t === 'step' || msg.t === 'vis' || msg.t === 'create') lastAsked = msg.id;
    worker.postMessage(msg, transfer || []);
    return msg.id;
  };

  function adopt(slot, seqWanted) {
    // the private buffer: slot 0 only (the view syncs when its seq changes)
    const b = L.slotBase[0];
    if (slot) { f64.set(slot, b); }
    else {
      // shared: the newest slot holding the announced seq or a later one (the worker may have published again: newer
      // includes what this result announces), copied stably (seqlock: same seq before and after the copy, into a
      // scratch first so a torn copy never reaches the view); never older than what the view shows
      let best = -1;
      for (let k = 0; k < 2; k++) { const q = sab[L.slotBase[k] + SLOT.seq]; if (q >= seqWanted && (best < 0 || q > sab[L.slotBase[best] + SLOT.seq])) best = k; }
      if (best < 0) return false;
      const sb = L.slotBase[best], q = sab[sb + SLOT.seq];
      if (q <= f64[b + SLOT.seq] && f64[b + SLOT.seq] >= seqWanted) return true;   // (already shown)
      scratch.set(sab.subarray(sb, sb + L.slotSize));
      if (sab[sb + SLOT.seq] !== q || scratch[SLOT.seq] !== q) return false;
      f64.set(scratch, b);
    }
    storeIndex(i32, 0, 0);
    tick = f64[b + SLOT.simTick];
    return true;
  }
  function header(h) { f64[H.aircraftId] = h[0]; f64[H.supports] = h[1]; f64[H.ackSeq] = h[2]; f64[H.ackValue] = h[3]; }
  function syncView() {
    if (!view) return;
    view.sync();
    if (maskPending && f64[H.ackSeq] < maskPending) view.pendingThrottle = null;   // (cleared: the snapshot is older)
  }
  function resolveRef(d) {
    if (d.kind === 'route') return route;
    if (d.kind === 'rw') { const e = world ? runwayEnds(world.runways).find((x) => x.name === d.name) : null; if (e) return e; }
    return d.value === undefined ? null : d.value;
  }

  function onResult(r) {
    lastResId = Math.max(lastResId, r.id);
    inFlight = Math.max(0, inFlight - (r.step ? 1 : 0));
    if (creating && r.id === creating.id) {   // (results before it belong to the old aircraft and its references)
      if (view) view._host = DETACHED;
      view = creating.view;
      refs.clear();
      creating = null;
    }
    if (r.interns) for (const [i, s] of r.interns) strings.set(i, s);
    if (r.refs) for (const [i, d] of r.refs) refs.set(i, resolveRef(d));
    if (r.report && feed) feed.onReport(r.report);
    header(r.header);
    // events: each handler sees the model as of its emit (its own slot copy), as in-thread
    // (events of steps posted before a reset / create are the old flight's: a late crash would reset the new one again)
    if (r.events && view && !(barrier && r.id < barrier)) for (const e of r.events) { adopt(e.slot); syncView(); view._dispatch(e.type, e.info); }
    if (adopt(r.slot, r.seq)) syncView();
    // helicopter hold: the model moved the lever; unless the pilot moved it since (it shows the value sent with that
    // step or the last write), the page's lever follows (src/sim/worker-core.js substitutes the same way)
    if (r.throttle !== undefined && lever && (lever.throttle === r.inThrottle || lever.throttle === written)) { lever.throttle = r.throttle; written = r.throttle; }
    if (r.route && route && r.route.base === route.version) {
      const s = r.route;
      route.active = s.active; route.finished = s.finished; route.seq = s.seq; route.origin.x = s.ox; route.origin.z = s.oz;
      routeDyn = dynKey(route);
      if (s.restarted) route._changed('restart');   // (listeners redraw; the version bump re-posts the structure)
    }
    if (barrier && r.id >= barrier) barrier = 0;
    if (afterQueue.length) {
      const due = afterQueue.filter(([id]) => r.id >= id);
      afterQueue = afterQueue.filter(([id]) => r.id < id);
      for (const [, fn] of due) { try { fn(); } catch (e) { console.error(e); } }
    }
    const w = waiters.get(r.id);
    if (w) { waiters.delete(r.id); w(r); }
  }
  function onError(r) {
    // the message failed in the worker: the same bookkeeping as a result (no state), so nothing waits on it forever
    console.error('[sim worker]', r.message);
    lastResId = Math.max(lastResId, r.id || 0);
    if (r.step) inFlight = Math.max(0, inFlight - 1);
    if (creating && r.id === creating.id) creating = null;
    if (barrier && r.id >= barrier) barrier = 0;
    if (afterQueue.length) {
      const due = afterQueue.filter(([id]) => r.id >= id);
      afterQueue = afterQueue.filter(([id]) => r.id < id);
      for (const [, fn] of due) { try { fn(); } catch (e) { console.error(e); } }
    }
    host.errors++;
    const w = waiters.get(r.id);
    if (w) { waiters.delete(r.id); w(r); }
    // a trap in the WASM core: the worker dropped the model (its state is undefined), so this host is done
    if (r.fatal && !failed) { fail(new Error(`flight model core failed: ${String(r.message).split('\n')[0]}`)); worker.terminate(); }
  }
  worker.onmessage = (ev) => {
    if (failed) return;   // (a failed / stopped host takes nothing more: no late slot or events after onFail)
    const r = ev.data || ev;
    if (r.t === 'res') onResult(r);
    else if (r.t === 'ready') { const w = waiters.get(r.id); if (w) { waiters.delete(r.id); w(r); } }
    else if (r.t === 'error') onError(r);
  };
  function fail(e) {
    if (failed) return;   // (once: a fatal error and the worker's 'error' event may both come; not after stop())
    failed = e;
    console.error('[sim worker] failed', e && e.message);
    for (const w of [...waiters.values()]) w({ t: 'error', message: `sim worker failed: ${e && e.message || 'load error'}` });   // (no waiting out the timeout)
    waiters.clear();
    if (host.onFail) host.onFail(e);   // (main.js: off the worker)
  }
  if (worker.addEventListener) worker.addEventListener('error', fail);
  const wait = (id) => new Promise((resolve, reject) => {
    if (failed) { resolve({ t: 'error', message: 'sim worker failed' }); return; }
    const t = setTimeout(() => { if (waiters.has(id)) { waiters.delete(id); reject(new Error('sim worker: no answer')); } }, timeoutMs);
    waiters.set(id, (r) => { clearTimeout(t); resolve(r); });
  });
  const dynKey = (r) => `${r.active},${r.finished},${r.seq},${r.origin.x},${r.origin.z}`;
  /** The route structure; its dynamic state only when the page changed it (else the worker's sequencing stands). */
  function routePost() {
    const d = routeData(route), k = dynKey(route);
    if (k !== routeDyn) { d.dyn = { active: d.active, finished: d.finished, seq: d.seq, origin: d.origin }; routeDyn = k; }
    send({ t: 'route', data: d });
  }

  const host = {
    kind: 'worker', transport: sab ? 'sab' : 'postMessage', layout: L, f64, strings, refs, model: null,
    errors: 0, onFail: null, fdm: 'js', fdmError: undefined,
    /** Frame dt the 0.1 s step clamp dropped while the worker lagged (seconds, cumulative per host; a hitch, as the in-thread dt clamp). */
    droppedDt: 0,
    /** A reset / create on its way to the worker: the view still shows the state before it. */
    get resetting() { return barrier > 0; },
    get view() { return view; },
    get tick() { return tick; },
    get inFlight() { return inFlight; },
    newSeed,
    setWorld() {},   // (the feed follows the world given at start)
    /** The page's lever (main.js input.state): the helicopter's collective hold moves it, as in-thread. */
    setLever(o) { lever = o; },
    /** Settings / tutorial state for the random-failure scheduler (the worker has no window.__game). */
    setFailureHost(mode, hold) { send({ t: 'failHost', mode, hold: !!hold }); },
    async create(d, { contacts, failureSeed } = {}) {
      if (creating) creating.view._host = DETACHED;   // (an earlier create never went live)
      def = d;
      pendingDt = 0;
      const c = (contacts || []).map((k) => ({ name: k.name, kind: k.kind, position: { x: k.position.x, y: k.position.y, z: k.position.z } }));
      const id = send({ t: 'create', aircraft: d.spec.id, load: d.spec.load || null, contacts: c, failureSeed });
      barrier = id;
      const v = new FlightView({ layout: L, f64, strings, refs, host });
      v.spec = d.spec;
      creating = { id, view: v };
      const r = await wait(id);
      if (r.t === 'error') throw new Error(r.message);
      if (view !== v) return v;   // (a later create overtook it)
      for (const type of Object.keys(v._handlers)) send({ t: 'sub', type });
      return view;
    },
    subscribe(type) { send({ t: 'sub', type }); },
    step(dt, input) {
      if (!view || barrier) return;   // (a reset / create on its way: its snapshot first)
      if (inFlight >= 2) { const m = pendingDt + dt; pendingDt = Math.min(0.1, m); host.droppedDt += m - pendingDt; return; }
      const d = Math.min(0.1, dt + pendingDt);
      host.droppedDt += dt + pendingDt - d;
      pendingDt = 0;
      send({ t: 'step', step: 1, dt: d, input: { pitch: input.pitch, roll: input.roll, yaw: input.yaw, throttle: input.throttle, brake: input.brake } });
      inFlight++;
      stepped = true;
    },
    /** The view as of the newest result; a frame without a step asks for the frame's VisualState (paused, crashed). */
    frame() {
      if (view && !stepped && !barrier && inFlight === 0) send({ t: 'vis' });
      stepped = false;
      if (route && view) route.setPosition(view.position.x, view.position.z, Math.hypot(view.velocity.x, view.velocity.z) > 3 ? Math.atan2(view.velocity.x, -view.velocity.z) : view.heading);
      return view ? view.visual : null;
    },
    publish() { return view; },
    visual() { return view ? view.visual : null; },   // (no model call: the published VisualState; wheel-speed decay follows the sim clock)
    async commandResult(action, value) {
      if (!view || failed || barrier) return false;
      const current = view;
      const result = await wait(send({ t: 'cmd', name: 'command', args: [action, value] }));
      return current === view && result.t === 'res' && result.ack === true;
    },
    exec(name, ...args) {
      if (!view) return undefined;
      const predict = PREDICT[name];
      const answer = predict ? predict(view, ...args) : undefined;
      const id = send({ t: 'cmd', name, args });
      if (name === 'reset') { barrier = id; pendingDt = 0; }
      if (name === 'clearPendingThrottle') { maskPending = id; view.pendingThrottle = null; }
      return answer;
    },
    setRoute(r) {
      if (routeOff) { routeOff(); routeOff = null; }
      route = r || null;
      if (route) {
        routeDyn = '';
        routePost();
        routeOff = route.on(routePost);
      }
      host.exec('setRoute', !!route);
    },
    afterSync(fn) { if (!view || lastResId >= lastAsked) fn(); else afterQueue.push([lastAsked, fn]); },
    /** A promise for the result of everything posted so far (tests: step, then await flush(), then read the view). */
    flush() { return wait(send({ t: 'ping' })); },
    stop() { if (feed) feed.stop(); if (routeOff) routeOff(); worker.terminate(); failed = failed || 'stopped'; },
  };
  // fdm: the WASM core for the worker's models (a WebAssembly.Module, its bytes, or an absolute URL), null = JS
  // (a Module is the cheap form: it clones without a recompile; bytes are copied, the page may keep them)
  const initId = send({ t: 'init', buffer: sab ? sab.buffer : null, world: testWorld, fdm: fdm instanceof URL ? fdm.href : fdm });
  const ready = await wait(initId);
  if (ready.t === 'error') throw new Error(ready.message);
  host.fdm = ready.fdm || 'js';                 // what the worker runs ('wasm' only when the core loaded)
  if (ready.fdmError) host.fdmError = ready.fdmError;
  return host;
}
