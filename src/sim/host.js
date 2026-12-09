// SimHost (docs/arch/sim-split.md): owns the flight model and its snapshot buffer; the render side sees only the
// FlightView it returns. This is the in-thread host, the default: the model is stepped on the main thread with the frame
// dt exactly as before the split (main.js calls host.step(dt, input) where it called flight.step), then the frame's
// VisualState is taken and published (host.frame()), and the view synced. Commands run at once (their return values
// are the model's own), events reach the view's handlers synchronously, after a publish, so a handler reads the same
// values the model holds at that moment.
//
//   const host = createInThreadHost({ world })
//   const view = host.attach(model)            // a FlightView for this model (one view per model, like the model)
//   host.step(dt, input)                        // model.step(dt, input, world)
//   const vis = host.frame()                    // getVisualState() once, publish, sync → the view's VisualState
//   host.view, host.model, host.f64, host.layout
//
// The worker host (?sim=worker: src/sim/worker-host.js, docs/arch/sim-split.md "Worker host") implements the same
// interface over postMessage / a SharedArrayBuffer.
import { layout, createBuffer, StringTable, RefTable, AIRCRAFT_IDS, H } from './schema.js';
import { createPublisher } from './publisher.js';
import { FlightView } from './view.js';
import { pushCommand, shiftCommand, applyCommand } from './commands.js';

// A view whose model was replaced (re-attach) no longer commands anything: like calling a dropped model, harmless.
let warnedDetached = false;
export const DETACHED = {
  visual: null,
  subscribe() {},
  listen() { return null; },
  exec(name) {
    if (!warnedDetached) { warnedDetached = true; console.warn(`[sim] '${name}' on a detached FlightView (its aircraft was replaced): ignored`); }
    return undefined;
  },
};

/** A 32-bit seed from the platform's CSPRNG (Date.now() where there is none). */
export function newSeed() {
  const c = globalThis.crypto;
  if (c && c.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0];
  return (Date.now() ^ 0x9e3779b9) >>> 0;
}

export function createInThreadHost({ world = null } = {}) {
  const L = layout();
  const f64 = createBuffer(L);
  const strings = new StringTable(), refs = new RefTable();
  const pub = createPublisher(L, f64, { strings, refs });
  const ctx = { strings, refs, world };
  let model = null, view = null, tick = 0, time = 0;

  function publish(vis) { pub.publish(model, vis, tick, time); view.sync(); }

  const host = {
    resetting: false,   // (in-thread: a reset is applied and published at once; worker-host.js: until its answer)
    kind: 'thread',
    layout: L, f64, strings, refs,
    get model() { return model; },
    get view() { return view; },
    get tick() { return tick; },
    setWorld(w) { ctx.world = w; },
    /** Seed for a new model's random-failure scheduler (factory opts.failureSeed): the host owns it, so a worker or a
     *  replay given the same seed draws the same failures. */
    newSeed,
    /** A new flight model; returns its FlightView. */
    attach(m) {
      if (view) view._host = DETACHED;
      model = m;
      refs.clear();
      pub.attach(m, AIRCRAFT_IDS.indexOf(m.spec && m.spec.id));
      view = new FlightView({ layout: L, f64, strings, refs, host });
      view.spec = m.spec;
      publish(null);   // (no VisualState yet: getVisualState() has a side effect, the first frame() takes it)
      return view;
    },
    /** One simulation step with the frame's dt (the model's own fixed sub-steps inside); world: the host's by default. */
    step(dt, input, world = ctx.world) { model.step(dt, input, world); tick++; time += dt; },
    /** The frame's VisualState (the model's getVisualState(), called once as main.js did), published + synced. */
    frame() { publish(model.getVisualState()); return view.visual; },
    /** Publish the model with a VisualState the caller took (main.js before the loop moved to step / frame). */
    publish(vis) { publish(vis || null); return view; },
    /** A view asked for the VisualState outside the frame (audio, every 30 ms): the model's call, as before. */
    visual() { publish(model.getVisualState()); return view.visual; },
    /** Command from the view: through the ring (the worker's path), applied now; the model's answer is returned. */
    exec(name, ...args) {
      pushCommand(L, f64, name, args, ctx);
      let result;
      for (let r = shiftCommand(L, f64, ctx); r; r = shiftCommand(L, f64, ctx)) {
        result = applyCommand(model, r.name, r.args, ctx);
        f64[H.ackSeq] = Math.max(f64[H.ackSeq], r.seq);   // (a command issued inside an event handler acks first: keep it monotonic)
        f64[H.ackValue] = typeof result === 'number' ? result : result === true ? 1 : 0;
      }
      publish(null);
      return result;
    },
    /** Run fn once the view shows the effect of every command sent so far (in-thread: at once). */
    afterSync(fn) { fn(); },
    /** One view handler = one model subscription, delivered after a publish + sync (see FlightView.on). */
    listen(type, cb) {
      if (!model) return null;
      const m = model, v = view;
      const sub = (info) => {
        if (sub.dead || model !== m) return;
        pub.publish(m, null, tick, time);
        v.sync();
        cb(info);
      };
      sub.dead = false;
      m.on(type, sub);
      return sub;
    },
  };
  return host;
}
