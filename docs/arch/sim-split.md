# Simulation / rendering split (step 3 of the infrastructure migration)

Status: the in-thread host is the default. A worker host runs the model in a Web Worker behind `?sim=worker` (see
"Worker host" under "What remains"). Everything on the render side reads a FlightView mirrored from a flat snapshot;
every write goes through a command. The Rust/WASM core and the multiplayer server build on this layout and are not
implemented here.

Physics did not change. The game still steps the model on the main thread with the frame dt. All suites keep their
output, including the assist sha256 trajectory hashes and fixedwing 258 / helicopter 57 / assist 71 / physics 26.

## Pieces

| file | role |
|---|---|
| `src/sim/schema.js` | The one description of what the simulation publishes: groups, field types, generated offsets, header, rings, string / reference tables. |
| `src/sim/publisher.js` | Sim side: after a step, copies the model's readable state into the inactive slot and flips the active index. It only reads; it never calls `getVisualState()`. |
| `src/sim/view.js` | Render side: `FlightView`, with the model's property names (CONTRACTS-SF.md §6.3), mirrored from the active slot. Its methods are commands. |
| `src/sim/commands.js` | Stable command codes, a one-level value codec, the command / event rings, and `applyCommand` (the sim side of each command). |
| `src/sim/host.js` | `createInThreadHost()`: owns the model, the buffer, the publisher and the view. `step(dt, input, world)`, `frame()`, `publish(vis)`, `visual()`, `exec()`, `listen()`. |

```
main.js simulate():
  simHost.step(dt, input, world)    // = model.step(dt, input, world), with the frame dt, as before
  const vis = simHost.frame()       // getVisualState() once, publish, view.sync() → state.view / view.visual
  rig / camera / HUD / map / touch / audio / avionics / landing / tutorial … read state.view
```

`window.__game.flight` stays the model (the tests, the failure manager's host check); `window.__game.view` is the view;
`window.__game.simHost` is the host.

## Buffer layout (`layout()`, schema version 1)

All values are Float64: 13,544 values (106 KB), in a SharedArrayBuffer when one is available.

```
[ header 16 | slot 0 (617) | slot 1 (617) | input block | command ring 64 × 64 | event ring 128 × 64 ]
```

- **Header**: schema version, aircraft id, write count, layout size, string-table count, failure-support bits, command
  and event ring heads / tails, the last ack (seq, value, kind), and at `activeI32` an Int32 pair for `Atomics`.
- **Slot**: `seq`, `simTick`, `simTime`, `shapeSeq`, then per group `present` (1 / 0 = null / −1 = undefined),
  `count`, `shapeLen`, the shape (field indices in the model's key order), the flag words and the values.
- **Groups (20)**:
  - root: 68 fields, including position / quaternion / velocity / angularVelocity and the derived reverserCmd /
    hasReverser / failSupport;
  - warnings (20 flags), autopilot, vSpeeds, tvc, hydraulics, failInfo, lights;
  - engines (array of 4 × 13);
  - nav (29, LNAV guidance; `rw` and `route` are references);
  - assist / assist.app (15, with `water` / `blocked`) / assist.at;
  - failures.active (a map keyed by failure kind, with a field mask per record) and failures.random;
  - the VisualState: visual (20, `gearCompression` a16), visual.engines, .tvc, .rotor, .lights.
- **Field types**:
  - `f`: number;
  - `n`: number | null | undefined, with 2 flag bits that never straddle a word;
  - `b`: flag bit;
  - `s`: string id; 69 seeds have fixed ids, the rest are interned and announced;
  - `r`: reference id, in-thread object identity;
  - `v3`, `q4`, `aN`: arrays up to N.
- **Shapes**: per group, the model's key order is written to the slot. Consumers iterate `warnings`, `vSpeeds` and
  others, and the view rebuilds an object only when the key list changes. The view's objects keep their identity:
  THREE `position` / `quaternion` / `velocity` / `angularVelocity`, `warnings`, `autopilot`, `engines` and
  `failures.active`.
- **Slot protocol (seqlock)**: the writer sets the slot's `seq` to −1, fills it, writes the new `seq`, then
  `Atomics.store`s the active index. The reader checks `seq` before and after its copy and retries at most 4 times.
  The worker host decodes from a private copy of the slot, so a torn read can never reach the
  persistent objects (Fable, 3/9).

## Commands and events

- **Commands** (codes are stable; append only): command, reset, setAssist, engageNav, setRoute, failEngine,
  failInject, failClear, failRandom, apTargets, clearPendingThrottle, assistApproach, setWeather, setMass, restoreNavTargets.
  - A record is 64 Float64. The codec carries number / bool / string id / reference / Vector3 and one object level
    (reset options: about 14 keys at most; missions use ≤ 3, gpu-resume 5).
  - A full ring throws instead of overwriting.
  - In-thread, `exec` pushes, drains at once, writes the ack (`ackSeq` stays monotonic) and republishes, so the
    caller gets the model's own return value and reads fresh state right after. `engageNav`, `failures.inject`,
    `assist.requestApproach` and the `suspended` getter rely on this.
- **Moved to the sim side**: gpu-resume's autopilot targets (`apTargets`: altitude / speed, heading only outside LNAV,
  only when engaged).
- The in-thread long-haul recorder reads `model.navTargets()` on save. After reattaching the route and engaging
  NAV, `restoreNavTargets(altitude, speed, request, lever)` binds the targets to the rebuilt leg before the first
  tick. A null request follows the plan. The command returns false if the model cannot restore the targets.
- **Events**: in-thread, every `view.on` handler is its own model subscription (`host.listen`) at its own place in the
  model's listener list.
  - The handler runs after a publish + sync, so it sees the model's state as of its turn.
  - Exceptions behave as on the model: the fixed-wing logs and continues, the helicopter propagates.
  - `off()` makes the wrapper inert.
  - A host without `listen()` (the worker) dispatches from the event ring in the view's subscription order.
- **A detached view** (its aircraft was replaced) ignores commands, with one warning.
- **`getVisualState()` has a side effect**: the fixed-wing wheel-speed decays per call. So the publisher never calls
  it, `frame()` calls it once, and `view.getVisualState()` (audio, every 30 ms) calls the model through
  `host.visual()`. The call count is today's.

## Consumer map (traced at run time)

The paths were traced with an accessor proxy in the browser: 5 aircraft × SF / Istanbul + missions. The 179 read
paths are listed in `tests/sim-view.test.mjs` (`READ_PATHS`), and each resolves to the model's value on the view.

| consumer | reads | writes / calls (now commands) | moved in |
|---|---|---|---|
| rig, camera, frame pacing, far shadow cascade | pose, velocity, agl, gForce, onGround, crashed, stalled, warnings, rotorRPM, VisualState | — | 5/9 camera + rig |
| HUD, minimap, nav map, touch | ~all root fields, engines, autopilot, nav, failures.active, warnings | map: `engageNav()`; keys / touch: `command(a)` | 5/9 HUD … |
| audio | airspeed, aoa, engines, autopilot, athrMode, nav, VisualState (`getVisualState` every 30 ms) | `on('autopilot')` | 5/9 audio |
| avionics (readFlight) | ~120 fields, nav.route (reference; nav.js `_ndId` on its waypoints) | — | 5/9 avionics |
| landing card, tutorial, hints, assist HUD | assist.*, assist.app.* (rw by reference), failInfo, apu, ditched | `setAssist`, `assist.requestApproach / cancelApproach`, events | 5/9 landing … |
| missions runtime, free-flight challenges, retention hooks | objectives' fields | `reset`, `failures.inject / clear`, `random.suspended =`, `command`, events, `claimCrash(view)` | 6/9 |
| gpu-resume | snapshot fields | `reset`, `engageNav` / `command`, `setAutopilotTargets` | 6/9 |
| input.js | `pendingThrottle` | `clearPendingThrottle()`, `command('emergency')` | 6/9 |
| main.js | — | `bindFlightEvents(view)`, `setRoute`, `reset`, `step` / `frame` | 6/9, 7/9 |

Left on the model on purpose: `failures.js`'s host check (`__game.flight !== mgr.m`), the existence checks
(`if (state.flight)`), and the plain-model fallbacks used by the Node tests (input.js, gpu-resume, the mission
failure stand-in).

Known differences, none read by a consumer:
- the view's `visual` has its child groups last;
- the helicopter's `vis.lights === flight.lights` identity is two mirrors on the view;
- `failures.active` iterates in kind order, not injection order (two failures injected between two publishes);
- the root keeps keys the model drops.

## Cost

| measurement | publish + sync per frame |
|---|---|
| Node, a320neo / uh60 (`frame()`) | 8–12 µs |
| Node, publish alone | ~8 µs |
| Chromium headless, 2000 publishes in a row, on a loaded shared machine | 20–23 µs |

- **CPU per frame** (`tools/perf/ab.mjs`, now `ab-parked.mjs`, `nosimpub` patch, 7 interleaved rounds, 1280×800 high): the difference is
  below the noise.
  - downtown-300 f16: 0.37 vs 0.38 ms;
  - ist-peninsula a320neo: 0.37 vs 0.40 ms.
- **Allocations**: not zero. A Node heap delta over 1e5 calls (`--expose-gc`) gives:
  - publisher: about 17 B per publish, roughly 1 KB/s at 60 fps, all reclaimed by a minor GC;
  - view.sync of an unchanged slot: 0.1 B;
  - for-in over the model objects: 0.
  The source is not isolated yet. Indexed loops in place of `for…of` made no difference. Beyond that, allocations
  happen on a shape change, a new failure record or a command.
- A type-coded switch in the publisher was tried and gave no gain.
- The ab.mjs CPU column cannot resolve a 10–20 µs change (3–5 % of 0.37 ms, inside its scatter). It is a
  gross-regression guard only. The deciding metric is in-page batched timing in a quiet slot, with an A/A spread next
  to every A/B difference.
- Later optimizations, in order (Fable):
  1. write static fields once per aircraft / map;
  2. a per-group writer generated at build time (not `new Function`: CSP has no `unsafe-eval`);
  3. version counters on discrete groups.
  None of these is needed unless the quiet-slot browser figure is over the 20 µs target.

## What remains

### Worker host (`?sim=worker`)

The flight model runs in a Web Worker behind the flag; the in-thread host stays the default and the fallback.
- **Pieces**:
  - `src/sim/worker-core.js`: the simulation side (model, world mirror, publisher). It is transport-agnostic.
  - `src/sim/worker.js`: the browser entry. The dev server bundles it on request as `/src/sim/worker.bundle.js`,
    because module workers have no import map for `three`.
  - `tests/sim-worker-node.mjs`: the Node `worker_threads` entry used by the tests.
  - `src/sim/worker-host.js`: the page side, with the in-thread host's interface (`create`, `step`, `frame`, `exec`,
    `afterSync`, `flush`).
- **Startup (`main.js`)**: the worker host starts when the world is known, and the aircraft is created in the worker.
  `__game.flight` is then the FlightView. It falls back to in-thread when:
  - the world cannot be mirrored (the sea placeholder);
  - the worker fails to load;
  - `create` fails.

  A worker that dies mid-flight reloads the page in-thread.
- **Clock**: lockstep with the frame dt, the same dt sequence as in-thread, so the trajectories are identical (the
  test hashes below).
  - At most 2 steps are in flight. Frames beyond that merge their dt into the next step, clamped to 0.1 s like
    main.js.
  - The view shows the newest result, normally the previous frame's step: one frame of latency, with no
    interpolation yet.
  - A free-running fixed-step clock with interpolation is future work.
- **Transport**: the view always decodes a private copy of the slot.
  - SAB when `crossOriginIsolated`: the page copies the announced slot (or a newer one) under the seqlock, into a
    scratch buffer first.
  - postMessage otherwise: the slot (≈ 5 KB) is posted with each result.
  - Commands, steps, events, interned strings and references always go by message.
- **Blockers above, how they were resolved**:
  1. **Input back-drive**: the result carries the model's lever write. The worker treats a step that carries a lever
     value the page may still show as the written lever, so the AFCS does not see phantom pilot input.
  2. **pendingThrottle**: the clear is a command, and the page masks the field until the clear's ack has passed.
  3. **Synchronous return values**: `exec` returns a provisional answer for `failInject`, `engageNav` and
     `assistApproach` (PREDICT), and the model's own answer is in the next snapshot. `resetFlight` waits for the reset
     with `afterSync`, and the start awaits `flush()` before the pre-warm frames.
  4. **Route**: the page owns the structure (user points, approach, defaults) and the worker owns the sequencing.
     - Each structural edit re-posts the structure, plus its dynamic state only when the page changed it.
     - The worker reports `active` / `seq` / `origin` against the structure version it ran on.
  5. **World queries**: `src/sim/world-query.js` holds a feed of the terrain quadtree, the city obstacle raster, the
     airport colliders and the landmark prims, and a mirror in the worker with synchronous queries.
  6. **Command arguments**: posted as plain data (structured clone).
  7. **Events**: each event carries the slot as of its emit, so a handler reads the model as of that moment. Commands
     sent from a handler apply before the next step the page posts. Up to 2 steps may already be posted, so this can
     be up to 2 steps later than in-thread. Events from steps posted before a reset are dropped.
  8. **Failures RNG**: seeded by the host (`failureSeed`). The settings and tutorial state are sent as `failHost`.
  9. **Audio `getVisualState()`**: reads the published VisualState; the wheel-speed decay follows the sim clock.
- **Open issues**:
  - Provisional return values (`failures.inject` in missions and challenges, `engageNav` toast / telemetry,
    `requestApproach` telemetry, the `setAssist` return) can be wrong for one frame.
  - A route edit made in the same frame as a sequencing happens one frame later on the worker. Its report is
    discarded by version, and the next report corrects it.
  - The pendingThrottle mask can drop a second value that a step already in flight set.
  - The worker's ground memo stores Float32: on the first query of a node the mirror can differ in the last bits
    (known divergence; the hashes use a static world).
  - The sea placeholder world has no feed, so it stays in-thread.
  - SAB: an `adopt` that loses the seqlock race skips that sync, with no retry; `afterSync` callbacks still fire, and
    the next result syncs.
  - Frames during a reset / create barrier drop their dt, as a paused frame does.
  - `setAssist` has no PREDICT entry: it returns the view's `assist` as of the last snapshot.
  - A worker that fails to load is logged as "cannot be mirrored", and every `loadAircraft` tries a new Worker.
- **Required production changes** (1 applied, see there):
  1. **Build** (done on claude/fdm-wasm-adapter, with the WASM flight core; docs/arch/rust-core.md "The publish
     build"): `bundleWorker` in tools/build/bundle.mjs bundles `src/sim/worker.js` as one file (import-map plugin for
     `three`, no splitting) into `dist/js/worker-<content hash>.js`. The page bundle gets the name through esbuild
     `define` (`globalThis.__GK_WORKER__`), and main.js loads `../../js/<name>`.
     - The hashed name is the versioning. A `?v=` on a fixed key would not pin a file to a page: S3 overwrites the key,
       so a page opened before a deploy could still start the new worker with another schema layout. `js/` is
       immutable, never deleted by the sync, and pruned by deploy generation (prune_js.mjs), so a page always gets
       the worker of its own build.
     - So no exceptions are needed for `src/**/*.js` (build_dist, prune_js, deploy.sh).
  2. **CSP**: `worker-src 'self' blob:` already allows the worker. No change.
  3. **Headers for SAB** (optional: postMessage works without them): see the plan below. Add
     `Cross-Origin-Embedder-Policy` (Report-Only first) and `Cross-Origin-Resource-Policy: same-origin` to
     `infra/security/headers_policy.py` as a disabled option, plus a Cloudflare transform rule on staging only.
     Production already sends COOP `same-origin`.
     - COEP must be on every response, the worker script's included, not only on HTML: the Cloudflare rule covers
       all paths (`tools/serve.mjs --isolate` already does this).
     - Report-Only COEP never sets `crossOriginIsolated`, so the SAB path stays untested on staging until COEP is
       enforced there.

#### Measurement (2026-12-08): main-thread CPU, in-thread vs worker

**Setup**
- Playwright Chromium (ANGLE / Metal) on the M-series dev Mac, dev server with `--isolate`, so the worker used the
  SAB transport.
- Flight: a320neo airborne over SFO on autopilot, chase view. 10 s warm-up, then a 30 s window.
- Main-thread time: CDP `Performance.getMetrics` TaskDuration delta per rAF frame. The display runs at 60 Hz; the
  phone class steps and draws at 30 Hz.
- Two rounds, with the order reversed in round 2. GPU busy (ioreg) was sampled before each run.
- CPU throttle: a fixed JS loop timed against an unthrottled calibration, on the page at start, after load and at
  the end, and once in a dedicated worker. A phone-cpu4 run fails if the page reads below 60 % of 4×.

| profile | mode | r1 ms / frame | r2 ms / frame | A/A spread | GPU busy before (r1 / r2) | page throttle | worker throttle |
|---|---|---|---|---|---|---|---|
| desktop-high | in-thread | 3.872 | 3.741 | 0.13 (3.4 %) | 0 / 43 % | 1.0× | 1.0× |
| desktop-high | worker | 3.857 | 3.485 | 0.37 (10 %) | 45 / 12 % | 1.0× | 1.0× |
| phone-cpu4 | in-thread | 2.514 | 3.472 | 0.96 (32 %)¹ | 46 / 10 % | 3.9–4.2× | 1.0–1.1× |
| phone-cpu4 | worker | 2.438 | 2.647 | 0.21 (8 %) | 7 / 4 % | 4.2–4.6× | 1.1× |

¹ That run's unthrottled calibration was about 11 % slower than the others' (machine drift).

All runs held 60 fps (rAF) with p95 16.7 ms, no long frames, the autopilot on, no crash and no worker errors.

**Verdict** (Fable's reading):
- Worker minus in-thread was −0.4 % and −6.8 % on desktop, and −3 % and −24 % on phone-cpu4.
- The sign is negative in all four pairs, but every difference is within the same-mode A/A spread. The phone −24 %
  comes from the drifted run.
- So: no regression, and the saving is not resolvable at n = 2. No magnitude is claimed. The expected saving, the
  model step of about 0.1–0.3 ms per frame, is inside the noise.
- GPU busy before a run did not track the results. It is a single system-wide sample, and main-thread task time is
  mostly insensitive to it.

**Caveat**: CDP CPU throttling does not reach dedicated workers (measured 1.0–1.1× while the page ran at 4×).
- phone-cpu4 therefore shows the main-thread relief under a slow main thread. It says nothing about the worker's own
  latency, its back-pressure or the device's total CPU.
- Next time:
  - instrument the step, publish, decode and message handling per tick, in both modes;
  - run 8–10 randomised rounds, and drop runs whose calibration drifts;
  - use a heavier sim (helicopter, assist);
  - measure on a real mid-range phone.

#### Paired A/B under the harness: not yet measured

The paired, pre-registered A/B harness (`tools/perf/ab.mjs`, docs/perf/webgpu-port.md "Paired A/B measurements")
has comparison (d), `?sim=worker` vs in-thread, planned:
- desktop-high and phone-cpu4, `--isolate` on both sides, the `fly-sfo` pose, 20 s windows;
- main-thread task ms/s as the primary metric, no A/A floor.

Its sessions (`w5-sw-desk`, `w5-sw-phone`) did not run on 2026-12-08: the measurement window closed after the
desktop session. So the n = 2 reading above (no regression, saving not resolvable) is still the only measurement.

### Rust/WASM core and multiplayer

The schema is the contract.
- A WASM core writes the same slot layout from linear memory; the JS publisher's field order and types are the
  reference, with `tests/sim-parity.test.mjs` as the bit-exact oracle.
- The multiplayer server shares the schema and the command codes. Other aircraft need only the root pose / velocity
  plus the visual block, about 60 values per aircraft.

## COEP / cross-origin isolation plan (SharedArrayBuffer)

A SAB needs `crossOriginIsolated`, which takes COOP `same-origin` (production already sends it) plus COEP. Nothing in
production changes with this commit.

1. **Header**: `Cross-Origin-Embedder-Policy: require-corp` with `Cross-Origin-Resource-Policy: same-origin` on our
   own responses. Our own assets need nothing more.
   - Every cross-origin subresource must send CORP / CORS or it is blocked. Today these are map tiles and fonts
     fetched by the dev server's `--assets-from`; production serves everything same-origin, so check that list first.
   - `credentialless` is the softer alternative where Safari support allows it.
2. **Report-Only on staging first**: `Cross-Origin-Embedder-Policy-Report-Only: require-corp` (plus a `report-to`
   endpoint, or the browser console). Run the QA tours, collect what would break, fix it, then enforce on staging,
   then on production.
3. **Dev server** (done): `node tools/serve.mjs 5182 --isolate` sends COOP + COEP + CORP, so `?sim=worker` runs
   with a SAB locally. Without the flag, postMessage is used.
4. **CloudFront / Cloudflare**: `infra/security/headers_policy.py` gains the header as a clearly disabled option
   (report-only first), the same way CSP went report-only → enforce. On Cloudflare (staging), a transform rule adds
   the Report-Only header on the staging hostname only. Neither is deployed here, and production behaviour is
   unchanged.
5. **Fallback stays**: postMessage keeps working without isolation (embeds, old Safari), so the worker mode never
   depends on the header.

## Tests

- `tests/sim-worker.test.mjs`:
  - the host-seeded failure RNG;
  - the pure moves and the world feed / mirror parity;
  - the worker host in a Node worker: the 10 "Assist off" hashes through the worker (postMessage and SAB) equal
    the in-thread run and the base commit's;
  - Assist on (events in order);
  - an event's slot, the reset barrier and `afterSync`, a command without a step;
  - a failed create, pipelined steps (dt adds up, the coupled AFCS stays on);
  - the stale lever at the core, a route flown by nav with a mid-flight edit.

- `tests/sim-schema.test.mjs`: layout determinism, regions, unique value slots / flag bits, tables.
- `tests/sim-parity.test.mjs`:
  - 21 runs (5 aircraft × ground / airborne / assist + route + failures / tower strike, plus the UH-60 «İnişe geç»
    over buildings and water);
  - every schema field equals the model after every step, about 8 million values;
  - identical trajectory hashes with and without publishing;
  - re-attach, SAB, a synthetic layout, cost.
- `tests/sim-view.test.mjs` (58):
  - the view equals the model after every frame;
  - host-vs-direct trajectory hashes;
  - 254 command return values and 267 events;
  - mixed model / view handler order, throwing handlers, a command inside a handler;
  - the main.js pattern, a detached view;
  - the 179 traced reach-in paths, including a crash and a water end per aircraft;
  - the VisualState clone, ring codec, cost.

Every commit from 2/9 on was reviewed by a read-only Fable advisor. The opinions, and what was done with each, are in
the commit messages.
