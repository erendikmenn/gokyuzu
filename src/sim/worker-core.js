// The simulation side of the worker host (docs/arch/sim-split.md "Worker host"): owns the flight model, the world
// mirror and the snapshot publisher, and answers the page's messages one at a time, in order. Transport-agnostic:
// src/sim/worker.js runs it in a Web Worker, tests/sim-worker-node.mjs in a Node worker_threads Worker.
//
// Page → worker (src/sim/worker-host.js posts them; each carries an id):
//   init { buffer? }           a SharedArrayBuffer to publish into (else a private buffer whose slot is posted back)
//   feed { msgs }              world feed (src/sim/world-query.js createWorldFeed), always before what depends on it
//   create { aircraft, contacts, failureSeed }   a new model (its spec module: src/aircraft/<id>/spec.js)
//   sub { type }               the view subscribed to a model event
//   cmd { name, args }         a command (src/sim/commands.js applyCommand); its own message, applied and published at
//                              once (also while the page does not step: crashed, paused)
//   step { dt, input }         model.step(dt, input, world) with the page's frame dt (lockstep: same dt sequence as the
//                              in-thread host), then getVisualState() once and a publish; skipped while crashed
//   vis                        a frame without a step (paused / crashed): getVisualState() + publish, as frame() does
//   ping                       nothing: answered after everything sent before it (tests, flush())
//   route { data }             the page's route structure (src/nav/route.js; the page owns user points, approach,
//                              defaults; the worker owns the sequencing and reports it back)
//   failHost { mode, hold }    settings / tutorial state for the random-failure scheduler (no window.__game here)
// Worker → page: one 'res' per message that changed state: { id, seq, slot (posted copy when not shared), header,
// interns, refs, events (each with the slot as of its emit), ack, throttle (the model moved the lever), route, report }.
import { layout, createBuffer, StringTable, RefTable, AIRCRAFT_IDS, H } from './schema.js';
import { createPublisher } from './publisher.js';
import { applyCommand } from './commands.js';
import { createWorldMirror } from './world-query.js';
import { createFixedWingModel } from '../flight/fixedwing.js';
import { createHelicopterModel } from '../flight/helicopter.js';
import { createRoute } from '../nav/route.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';

/** Plain copy of an event's info (numbers, strings, booleans, plain objects / arrays; vectors as { x, y, z }). */
export function plain(v, depth = 0) {
  if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
  if (depth > 4) return undefined;
  if (Array.isArray(v)) return v.map((x) => plain(x, depth + 1));
  const o = {};
  for (const k in v) { const x = v[k]; if (typeof x !== 'function') o[k] = plain(x, depth + 1); }
  return o;
}

/** The route's page-owned structure (+ its dynamic state, for a fresh worker route). */
export function routeData(r) {
  const A = r.approach;
  return {
    version: r.version, user: plain(r.user), category: r.category,
    approach: A ? { rwName: A.rw && A.rw.name, rw: plain(A.rw), category: A.category, name: A.name, points: plain(A.points), from: plain(A.from) } : null,
    defaultAlt: r.defaultAlt, defaultSpd: r.defaultSpd, defaultMach: r.defaultMach,
    active: r.active, finished: r.finished, seq: r.seq, origin: { x: r.origin.x, z: r.origin.z },
  };
}

export function createSimWorker(post, { loadSpec, loadWorld = null } = {}) {
  const L = layout();
  const strings = new StringTable(), refs = new RefTable();
  let interns = [];
  strings.onIntern = (i, s) => { interns.push([i, s]); };
  let f64 = null, shared = false, pub = null;
  const mirror = createWorldMirror();
  let testWorld = null;
  const ctx = { strings, refs, get world() { return testWorld || mirror.world; } };
  let model = null, aircraftId = -1, tick = 0, time = 0;
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };
  const subscribed = new Set();
  let events = [];
  const failHost = { mode: 'off', hold: false };
  // the route mirror: structure from the page, sequencing reported back with the structure version it ran on
  const route = createRoute();
  let routeOn = false, routeBase = -1, routeLocalVersion = -1, sent = null;
  let refsSent = 0;
  // the helicopter's collective hold writes the lever; the page learns it one result later, so a step posted before
  // that carries the old lever: it stands for the written one (the model would read it as the pilot moving it)
  // known: the lever values the page may still be showing (the one it sent before the write, the writes since); a step
  // carrying one of them carries the model's lever; any other value is the pilot's
  const leverKnown = [];
  let leverOut = NaN;
  let active32 = null;

  function publish(vis) { pub.publish(model, vis, tick, time); }
  function slotCopy() {
    const a = Atomics.load(active32, 0);
    const b = L.slotBase[a];
    return f64.slice(b, b + L.slotSize);
  }
  function subscribe(type) {
    if (!model) return;
    const m = model;
    m.on(type, (info) => {
      if (m !== model) return;
      publish(null);   // the handler on the page reads the model as of this moment (in-thread: a publish + sync)
      events.push({ type, info: plain(info), slot: slotCopy() });
    });
  }
  /** References in the snapshot: the page resolves them to its own objects (the route, a runway end by name). */
  function newRefs() {
    const out = [];
    const ends = ctx.world ? runwayEnds(ctx.world.runways) : [];
    for (; refsSent < refs.list.length; refsSent++) {
      const o = refs.list[refsSent];
      if (o === route) out.push([refsSent, { kind: 'route' }]);
      else if (o && ends.includes(o)) out.push([refsSent, { kind: 'rw', name: o.name }]);
      else out.push([refsSent, { kind: 'value', value: plain(o) }]);
    }
    return out;
  }
  function routeState() {
    if (!routeOn) return null;
    const restarted = route.version !== routeLocalVersion;
    const st = { base: routeBase, active: route.active, finished: route.finished, seq: route.seq, ox: route.origin.x, oz: route.origin.z, restarted };
    if (!restarted && sent && sent.active === st.active && sent.finished === st.finished && sent.seq === st.seq && sent.ox === st.ox && sent.oz === st.oz) return null;
    routeLocalVersion = route.version;
    sent = st;
    return st;
  }
  function applyRoute(d) {
    const ends = ctx.world ? runwayEnds(ctx.world.runways) : [];
    route.user = d.user;
    route.approach = d.approach ? { rw: ends.find((e) => e.name === d.approach.rwName) || d.approach.rw, category: d.approach.category, name: d.approach.name, points: d.approach.points, from: d.approach.from } : null;
    route.waypoints = route.approach ? route.user.concat(route.approach.points) : route.user.slice();
    Object.assign(route, { category: d.category, defaultAlt: d.defaultAlt, defaultSpd: d.defaultSpd, defaultMach: d.defaultMach });
    // the dynamic state only when the page changed it (clear, direct-to, approach …): else the worker's sequencing,
    // possibly ahead of what the page has seen, stands, and is reported against the new structure version
    if (d.dyn || !routeOn) {
      const y = d.dyn || d;
      Object.assign(route, { active: y.active, finished: y.finished, seq: y.seq });
      route.origin.x = y.origin.x; route.origin.z = y.origin.z;
    }
    route.version = d.version;
    routeBase = d.version; routeLocalVersion = d.version;
    sent = null;   // (report against the new base)
    routeOn = true;
  }

  function reply(id, extra = {}) {
    const res = { t: 'res', id, seq: pub.seq, header: [f64[H.aircraftId], f64[H.supports], f64[H.ackSeq], f64[H.ackValue]], ...extra };
    const transfer = [];
    if (!shared) { res.slot = slotCopy(); transfer.push(res.slot.buffer); }
    if (interns.length) { res.interns = interns; interns = []; }
    const r = newRefs();
    if (r.length) res.refs = r;
    if (events.length) { res.events = events; for (const e of events) transfer.push(e.slot.buffer); events = []; }
    const rs = routeState();
    if (rs) res.route = rs;
    const rep = mirror.report();
    if (rep) res.report = rep;
    post(res, transfer);
  }

  async function handle(msg) {
    switch (msg.t) {
      case 'init': {
        shared = !!msg.buffer;
        f64 = shared ? new Float64Array(msg.buffer) : createBuffer(L);
        pub = createPublisher(L, f64, { strings, refs });
        active32 = new Int32Array(f64.buffer, f64.byteOffset + H.activeI32 * 8, 2);
        if (msg.world && loadWorld) testWorld = await loadWorld(msg.world);
        post({ t: 'ready', id: msg.id, shared });
        return;
      }
      case 'feed': mirror.apply(msg.msgs); return;
      case 'failHost': failHost.mode = msg.mode; failHost.hold = !!msg.hold; return;
      case 'route': applyRoute(msg.data); return;
      case 'sub': if (!subscribed.has(msg.type)) { subscribed.add(msg.type); subscribe(msg.type); } return;
      case 'create': {
        const spec = await loadSpec(msg.aircraft);
        const make = spec.category === 'helicopter' ? createHelicopterModel : createFixedWingModel;
        model = make(spec, { contacts: msg.contacts, failureSeed: msg.failureSeed });
        model.failures.random.setHost(failHost);
        aircraftId = AIRCRAFT_IDS.indexOf(spec.id);
        refs.clear(); refsSent = 0;
        pub.attach(model, aircraftId);
        for (const type of subscribed) subscribe(type);
        tick = 0; time = 0; leverKnown.length = 0;
        publish(null);   // (no VisualState yet: the first frame takes it)
        reply(msg.id);
        return;
      }
      case 'cmd': {
        if (!model) return;
        let result;
        if (msg.name === 'reset') leverKnown.length = 0;
        if (msg.name === 'setRoute') result = model.setRoute ? model.setRoute(msg.args[0] ? route : null) : undefined;
        else result = applyCommand(model, msg.name, msg.args, ctx);
        f64[H.ackSeq] = msg.id;
        f64[H.ackValue] = typeof result === 'number' ? result : result === true ? 1 : 0;
        publish(null);
        reply(msg.id, { ack: typeof result === 'object' ? undefined : result });
        return;
      }
      case 'step': {
        if (!model) return;
        Object.assign(input, msg.input);
        const sentThr = input.throttle;
        if (leverKnown.includes(sentThr)) input.throttle = leverOut;
        else leverKnown.length = 0;   // (the pilot's lever: earlier writes are moot)
        const thr = input.throttle;
        if (!model.crashed) { model.step(msg.dt, input, ctx.world); tick++; time += msg.dt; }
        if (input.throttle !== thr) {
          if (!leverKnown.length) leverKnown.push(sentThr);
          leverKnown.push(input.throttle);
          if (leverKnown.length > 6) leverKnown.splice(1, 1);   // (keep the pilot's value, drop the oldest write)
          leverOut = input.throttle;
        }
        publish(model.getVisualState());
        reply(msg.id, input.throttle !== thr ? { step: 1, inThrottle: sentThr, throttle: input.throttle } : { step: 1 });
        return;
      }
      case 'ping': if (pub) reply(msg.id); return;   // (flush(): the answer after everything before it)
      case 'vis': {
        if (!model) return;
        publish(model.getVisualState());
        reply(msg.id);
        return;
      }
      default: throw new Error(`sim worker: unknown message ${msg.t}`);
    }
  }

  // one at a time, in arrival order (create / init await a module; nothing overtakes them)
  let chain = Promise.resolve();
  return {
    onMessage(msg) {
      chain = chain.then(() => handle(msg)).catch((e) => { post({ t: 'error', id: msg && msg.id, step: msg && msg.t === 'step' ? 1 : 0, message: String(e && e.stack || e) }); });
      return chain;
    },
    get model() { return model; },
  };
}
