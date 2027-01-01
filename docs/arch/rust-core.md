# Rust flight-dynamics core (step 4 of the infrastructure migration)

Status: the fixed-wing models (`src/flight/fixedwing*.js`, `failures.js`), the UH-60 helicopter
(`helicopter*.js`, AFCS included), the assist layer (`assist.js`) and route / LNAV (`src/nav`) are ported to Rust
and packaged as WASM. The game uses JS by default and loads the Rust core on demand with `?fdm=wasm`
(see "Game-side adapter" below).

Physics did not change. The port reproduces the JS models operation by operation, and a parity harness proves this
(below). Wind and span aerodynamics stay out until the user approves them.

## Layout

```
rust/
  rust-toolchain.toml       1.94.0 + wasm32-unknown-unknown (rustup; Homebrew cargo ignores it: native builds use either)
  gokyuzu-fdm/              the core: no_std + alloc (feature `std` only for the wasm32 sqrt instruction)
    jsmath.rs               V8's fdlibm, ported (sin…tanh, pow, exp, atan2…) + exact helpers (sqrt, hypot, floor, round…)
    js.rs, json.rs, three.rs, util.rs     JS semantics (truthiness, ??, ||), spec JSON, three.js r187 Vector3/Quaternion/Euler
    atmosphere.rs engine.rs aero.rs fcs.rs autopilot.rs fixedwing.rs fw_failures.rs failures.rs events.rs world.rs
    helicopter.rs heli_aero.rs heli_afcs.rs heli_failures.rs assist.rs
    nav/ route.rs lnav.rs speed.rs   src/nav: route model + approach procedures, LNAV guidance, route speeds
  gokyuzu-wasm/             raw extern "C" exports (no wasm-bindgen) + js/fdm-wasm.mjs (loader / adapter)
  gokyuzu-parity/           native parity runner + JS recorder, zero-allocation test, benchmarks
```

Port rules (they keep the port bit-exact):
- **One struct per model.** `FixedWing` carries the state of `fixedwing.js` together with its FCS, autopilot and
  failures modules (`impl FixedWing` blocks in fcs.rs, autopilot.rs, fw_failures.rs). JS strings become enums, object
  identity becomes indices, `undefined` first writes become `Option`.
- **JS operation order and JS Math everywhere.** Every transcendental goes through `jsmath`; `a * b + c` is never
  reordered. In the `v8-arm64-fma` build the FMA contractions that clang applied to V8's fdlibm on arm64 are reproduced.
  Without the feature the same code runs as plain fdlibm.
- **No allocation per step.** Events go into a fixed buffer (`events.rs`, 256 records `[type, code, a0..a5]`) that the
  host drains after every call. Scratch values live in the struct. The JS side's module-level scratch vectors become locals.
- **The world is a trait.** `World` with capability bits (`caps()`) replaces JS's `world && world.isWater && …`
  presence checks. Hit tests return a host handle (`u32`); the host maps it back to its object.
- **Failures** go through the generic `FailureManager` (failures.js) and a `FailModel` trait. The mulberry32 seed comes
  from the host (`FixedWing::with_seed`; JS: `(Date.now() ^ 0x9e3779b9) >>> 0`).
- **No Turkish text in Rust.** A crash is `(Reason, Cause, hit handle)`. The adapter builds the message (low-speed
  prefix, `turkishDative`) exactly as fixedwing.js does.

### Math: what "bit-exact" means here

Node 26.8.2 / V8 14.6 on arm64 builds fdlibm with `-ffp-contract=on`, so `Math.atan`, `Math.sin` and the rest use FMA.
`Math.pow` is the platform's `std::pow`. JS trajectories are therefore already engine- and platform-specific: arm64 and
x86-64 differ by 1 ulp in places. Three math backends:

| build | Math source | use |
|---|---|---|
| `--features v8-arm64-fma` (native) | fdlibm port with V8's arm64 FMA sites; host C `pow` through `black_box` | parity harness against Node on arm64 |
| default (native or wasm32) | plain fdlibm + V8's legacy pow | deterministic everywhere (server, replays); within 1 ulp of Node |
| `--features host-math` (wasm32) | imports the embedding engine's `Math.*` (`gokyuzu_math.gk_*`) | the shipped WASM: same numbers as the JS model in the same browser |

`jsmath` vs Node 26.8.2 (arm64), `mathcheck` bin: 0 differences in 13.2 M cases with `v8-arm64-fma`.

## Parity harness

`node rust/gokyuzu-parity/js/record.mjs <dir> [aircraft…] [--scenario …]` flies the JS models through scripted
scenarios. For every op (reset, frame step with dt + input, command, failure injection) it records ~80 state fields
(`-0` and non-finite values as strings, because JSON.stringify writes `-0` as `0`) and the emitted events.
`gokyuzu-parity <dir>` replays the same ops on the Rust core. It diffs every field after every op (heading / roll /
autopilot heading are compared mod 2π), reports the first divergence, max deviation per field, position drift (max and
final) and event-stream mismatches, and exits 1 on any difference.

Scenarios: `takeoff`, `climb` (+ autopilot ALT/HDG/SPD), `turn`, `stall`, `landing` (ILS approach + autoland and
roll-out on a test runway), `failures` (engine, fire + fire handle + extinguisher, hydraulics, gear, engine-all,
relight / restart). Aircraft: f16, f22, a320neo, b737. That makes 24 recordings and ≈ 130 k frames (60 Hz frames;
the model sub-steps at 240 Hz inside).

Helicopter (`js/record-heli.mjs`, replayed by `src/heli.rs`): uh60 in 9 scenarios.
- takeoff; climb (AFCS cruise hold, beeper, lever override); turn (SAS / stabilator toggles, lights, canopy)
- retreating-blade stall; VRS; AFCS coupled hover landing
- failures (engine, fire + handle, tail rotor fixed, `noEmergency`); autorotation ending in a hard-landing crash; tail-rotor drive loss

Assist (`--assist`, scenarios in `js/assist-scenarios.mjs`, replayed by `src/assist_snap.rs`): a320neo, b737 and f16
in 7 scenarios each (takeoff, rotate, protections, approach, go-around, awkward inputs, the SF runways), uh60 in 4
(lift, hover landing, city obstacles, water). Ops add `setAssist`, `requestApproach` (return value compared in
WASM), `cancelApproach` and the lever `sync`; the layer's readout (phase, cue, protection, approach stage /
geometry, autothrottle) is recorded as fields, and `assist` events with their payload.

Route (`--route`, scenarios in `js/route-scenarios.mjs`, replayed by `src/route_snap.rs`): a320neo enroute with
in-flight edits (add / move / remove / altitude / speed, fly-by turns, route end), b737 direct-to + reset + detach /
re-attach, a320neo and b737 "Bu piste yaklaş" approach with ILS handover and autoland, roll back to HDG + routeApp
cancel, f16 Mach legs and A/THR off by the lever, uh60 enroute → hover approach → hover hold, reset and NAV again,
assist `requestApproach` in nav mode, a320neo and f16 `route-rearm` (an armed route approach restarted at BASE: the
arm dropped, NAV, the new runway armed again by the route or the gear search; a point appended in front of the FAF;
the approach taken away while armed: clearApproach, clear, detached, detached and re-attached), a320neo and f16
`route-midleg` (legs that start at the aircraft's own place in mid-route, passed and TO points deleted, two points on the
same spot). Ops: `routeNew` (with route.js's next id), `route` (a Route method + its return
value), `setRoute`; recorded fields: the route (version, seq, active, waypoint ids / kinds / positions / altitudes /
speeds, defaults) and every LNAV output.

The input is recorded before each step. The lever the model writes back into it (`inp.throttle`, collective hold) is
recorded after the step and compared too, as is the crash text.

### Results

| build | result |
|---|---|
| native, `v8-arm64-fma`, vs Node 26.8.2 arm64 | fixed wing **24/24**, uh60 **9/9**, assist **25/25**, route **9/9 bit-exact**: every field after every op, identical event stream, route call return values |
| native, portable fdlibm | events identical; max position drift 2.1e-9 m (fixed wing), 3.1e-12 m (uh60) |
| WASM (`host-math`) in Node 26.8.2 | **24/24 + 9/9 + 25/25 + 9/9 bit-exact** (`gokyuzu-parity/js/wasm-replay.mjs`: published state block, event types, helicopter lever write-back) |

`tests/zero_alloc.rs`, `tests/zero_alloc_heli.rs`, `tests/zero_alloc_assist.rs` and `tests/zero_alloc_route.rs` use a counting global allocator: **0 heap allocations per step**.
They cover every fixed-wing scenario, and for the helicopter: lift-off, AFCS hover landing, fire, tail rotor, emergency
and an autorotation crash; for assist: assisted takeoff, approach and go-around, helicopter lift / hover landing.
For route: an a320neo route with an in-flight edit, approach and autoland, a uh60 route to the hover point (route
edits are host calls between steps and may allocate; the step does not). `tests/assist_runways.rs` checks the
backup-runway selection; gokyuzu-fdm `tests/nav.rs` checks approach geometry and a route + LNAV sequence against the
JS model's bit patterns.

Not covered by the recordings (flat world without water / obstacles), compared line by line in review instead:
ditching and float, obstacle hits and the look-ahead span, skids and structure checks, canopy, speedbrake / RTO
autobrake, alpha floor / TOGA LK, random failures (mulberry32 draws), APU / RAT / EPU, ISA above 11 km; assist's
no-runway paths and `setAssist(false)` in flight; route approaches over terrain / obstacles (IF distance shortened,
raised base altitude) and outside the map bounds.

## WASM package

Build (rustup toolchain from its keg path, nothing on PATH changed):

```
cd rust && PATH=$(brew --prefix rustup)/bin:$PATH \
  cargo build --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math
# → rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm
```

ABI (rust/gokyuzu-wasm/src/lib.rs). One handle per model. Inputs are call arguments (NaN = absent). State and events
are preallocated `f64` blocks inside the handle.
- `gk_fw_new(specPtr, specLen, contactsPtr, contactsLen, seed) → handle` (rig contacts JSON, null/0 = spec.contacts; `gk_he_new` the same), `gk_fw_free`, `gk_alloc` / `gk_free` (spec / contacts / runway JSON / strings, not per step)
- `gk_fw_visual(h) → ptr`: getVisualState() into the visual block (`fw_vis`, 58 f64), once per frame; the state block (`fw_slot`, 259 f64) carries the v2 readouts (failure readouts, vSpeeds, hydraulics, failInfo, per-engine values), then `failures.random`, `failures.active` per kind and the rest of the assist readouts (`ASSIST2`), after the route slots; `TD_SNAP` (13) / `CRASH_WARN` hold the readouts at the last touchdown emit and the warnings at the crash emit (the core's `EmitSnap`), so the adapter shows the touchdown / crash handlers the model as the JS ones see it mid-step; `ROUTE_DYN` (11) the attached route's sequencing state (version, seq, active, finished, origin, px / pz / ptrack / pValid)
- `gk_fw_stores(h, delta, p, n, tanks) → 0/1` changes the empty mass by `delta` kg, replaces the drag curve
  with `n` aligned doubles at `p`, adjusts fuel capacity by `tanks` kg and publishes the resulting state.
  The JS adapter checks the ground-service condition before a tank swap.
- `gk_fw_ap_set(h, altitude, heading, speed)` (NaN = unchanged): autopilot target writes (src/sim/commands.js apTargets)
- `gk_fw_nav_target_state(h, out8)` reads the last applied waypoint id (−1 if absent), sequence, route version,
  altitude, IAS, Mach, automatic flag and pilot's IAS request into eight f64 on save. Only the targets go to disk.
- `gk_fw_restore_nav_targets(h, altitude, speed, request, lever) → 0/1` restores the current leg after NAV engagement.
  In both calls a NaN request means route speed. The fixed-size per-frame state block stays unchanged.
- `gk_fw_set_world_ends(h, present, capBits, ptr, n)` takes `n` f64 values in rows of 18, one per live runway end.
  The first value is a stable object key. The core uses it to remap active selections when slots change.
- `gk_fw_route_search(h, key, slot)` sets the live slot for a selected runway name (−1 when absent).
  NAV keeps the plan's own end even if a different object of the same name appears.
- `gk_fw_reset(h, x, z, heading, altitude, speed, mass, fuel, flapIndex, gearDown, throttle, vs, approach, bank, parkingBrake)`
- `gk_fw_step(h, dt, pitch, roll, yaw, throttle, brake)`
- `gk_fw_command(h, actionCode) → i32`, `gk_fw_inject(h, kind, index, restartable, cause, delay, alternate, random, systems*, which*, mode*) → 0/1`, `gk_fw_clear(h, kind)`
- `gk_fw_state_ptr(h)` (the state block, `FW_STATE` slots; the first version had 79: 63..77 assist readout, 78 `pendingThrottle`, NaN = null), `gk_fw_events_ptr(h)` / `gk_fw_events_len(h)` /
  `gk_fw_events_dropped(h)` (8 f64 per event; the buffer is cleared at the start of every call)
- failures surface: `gk_fw_failures_active(h)` (bit mask), `gk_fw_random_get(h, out5)`, `gk_fw_random_set(h, mode,
  suspended, source)`, `gk_fw_random_seed(h, n)`, `gk_fw_random_host(h, present, mode, hold)` (failures.js `_readHost`)
- imports: `gokyuzu_world.{gk_ground, gk_water, gk_on_runway, gk_hit, gk_span(x, z, outPtr), gk_obstacle_height}`,
  `gokyuzu_math.gk_*` (host-math).
- assist: `gk_fw_set_assist(h, on) → 1` once the layer exists, `gk_fw_assist_request_approach(h) → 0/1` (uses the
  bound world), `gk_fw_assist_cancel_approach(h, silent)`, `gk_fw_clear_pending_throttle(h)`; the same with `gk_he_`.
- helicopter: `gk_he_visual(h) → ptr` (`he_vis`, 44 f64: readouts, lights, gear compression, engine n1 / throttle,
  rotor), `gk_he_fail_engine(h, index, failed)` (index NaN = 'both'); the state block (`he_slot`, 201 f64) carries
  lights, engine causes, failInfo, `failures.random`, `failures.active` per kind, `ASSIST2` (app t / blocked), `TD_SNAP`
  (12) / `CRASH_WARN` (the core's `HEmitSnap`) and `ROUTE_DYN` (11): the fixed wing's scheme, its own sizes.
- route (rust/gokyuzu-wasm/src/route.rs; the same with `gk_he_`): `gk_fw_route_new(h, firstId, hasBounds, minX, maxX,
  minZ, maxZ)` (createRoute + env; replaces the detached route), `gk_fw_set_route(h, on)` (`setRoute(route | null)`:
  the route lives in the model while attached, in the handle while detached), `gk_fw_route_call(h, code, a0..a3) → f64`
  (add / move / remove / setAlt / setDefaultAlt / setSpeed / setDefaultSpeed / directTo / directToPoint / setApproach /
  clearApproach / clear / setPosition / restart; NaN = null), `gk_fw_route_runways(h, json)` (the runway ends
  setApproach indexes: the map's, which a helicopter's world lacks), `gk_fw_route_mirror(h)` / `_mirror_ptr` (the
  waypoint list, on demand when the NAV block's version / seq changed), `gk_fw_engage_nav(h)`, `gk_fw_route_load(h, ptr, n)`
  (the page's Route as it stands, `route::load_slot` buffer: header, then the user and approach waypoints; into the
  attached route, else the held one; the LNAV state stays, it sees the edit through `version` as in JS; the approach
  end's id is the host's: wasm-model.js gives the bound world's index, or for an end the world lacks a per-object id
  from 2^31 up. Fixed-wing routeLoad resolves independent high IDs with the same offWorldId(rw)
  allocator as the streamed survey, so the autopilot's re-arm test `ap.app != rw.id` matches JS's object test; the end itself travels
  whole, 18 values including the id and ending with `gsTan` and `slope`, so an off-world end keeps its own glide path).
  The NAV block in the state (FW 79..111, HE 71..103) carries lnav.js `out` and the route header every call.

The span is written through the pointer passed with `gk_span`, never behind a live `&mut`.

`js/fdm-wasm.mjs`: `loadFdmWasm(bytes)` → `createFixedWing(spec, { seed })` with `setWorld / reset / step / command /
inject / clear / has / activeMask / random / setRandom / seedRandom / setRandomHost / state / eventCount / eventAt /
crashHit / dispose`, plus `setAssist / requestApproach / cancelApproach / clearPendingThrottle` and the
`ASSIST_*` name tables (events, phases, cues, protections, stages), and `newRoute / setRoute / setRouteRunways /
routeCall(name, …) / routeMirror / engageNav` with `NAV_SLOT`, `WP_KINDS`, `NAV_PHASES`, `ROUTE_CALLS`. The adapter follows the JS model's API semantics:
- `command` → true / false / undefined;
- `clear(unknown)` is a no-op;
- `inject(kind, null)` and `step(dt, null)` are accepted;
- boolean options use JS truthiness;
- `step(dt, input, world)` rebinds a different world object;
- the object `hitTest` returned for the crash is kept in `crashHit` until reset.

Guard rails: one call at a time (a world callback that calls a model again throws), and calls after `dispose()` throw.
The state view is cached and re-created only after a memory grow, so a step allocates nothing on the JS side either.

`gokyuzu-parity/js/wasm-live.mjs` covers what the recordings cannot, because their world is flat and dry. It runs the
JS model and the WASM in lockstep against worlds with an obstacle (`getObstacleSpan` look-ahead + PULL UP, `hitTest`
crash and the hit object) and with water (water crash, ditching + float step), for f16 / a320neo / b737. It also
covers the UH-60: a main-rotor strike on an obstacle and a water crash. All six cases are bit-exact.

Given a generated `assets/ist` folder (second argument or `GOKYUZU_IST_ASSETS`; not in git), it also flies route
approaches over the real Istanbul terrain and city buildings (`ist-world.mjs` builds the world queries,
`wasm-live-ist.mjs` the cases). These are 13 approaches (airliners, F-16 and UH-60, to real and synthetic runway ends,
one final with synthetic towers, three on the AIP glide slopes injected into the map's ends: A320 straight in to LTFJ 24L
at 3.5°, A320 started on the LTFJ 06L 3.5° path (setFlight's on-final descent), B737 via a base point to LTBA 23 at
3.2°, each checked on its own path 4 km out), flown to the stop or the
hover. Three hand-flown F-16 passes cover the building
raster. Each approach first compares the `setApproach` result and the whole route against the WASM route mirror. It
then re-runs `buildApproach` in JS with reference envs and asserts that the terrain / bounds / obstacle branches fire:
IF distance cut, raised IF and base altitudes, mirrored and shrunk base leg, hover height over the ground. The flight
then compares state, every NAV slot, the route header and events per frame. The expected values depend on which tiles
the folder holds (taken from a partial cache: 569 terrain / 10 obstacle tiles). All 22 cases are bit-exact.

Helicopter: `createHelicopter(spec, { seed })` has the same surface plus `setMass`, `clearPendingThrottle` and
`reset(start, world)`. It exports `gk_he_*` and publishes the `HE_STATE` block (201 slots since state v2; the first 105) including rotor RPM, torque,
power, stabilator, `pendingThrottle`, the lever written back, the assist readout (61..70) and the NAV block + `navHover`. `HE_STATE.WARNINGS`
bit i is `HWARN[i]` (`HE_WARN_NAMES`), so it stays within JS's 32-bit bit operations. `step(dt, input)` writes the lever into
`input.throttle` exactly like helicopter.js.

### Measurements (Apple arm64, Node 26.8.2)

Size of `gokyuzu_wasm.wasm`:

| build | raw | gzip -9 | brotli |
|---|---|---|---|
| fixed wing + helicopter + assist + route, `wasm` profile (opt-level s, strip): shipped | 356 KB | 147 KB | 123 KB |
| fixed wing + helicopter + assist, `wasm` profile | 320 KB | 133 KB | 112 KB |
| fixed wing + helicopter, `wasm` profile | 278 KB | 118 KB | 99 KB |
| fixed wing only, `wasm` profile | 190 KB | 84 KB | 73 KB |
| fixed wing only, `release` (opt-level 3) | 273 KB | 101 KB | 85 KB |

Per 60 Hz frame (`step()` only, best of 5, all 24 recordings, same process, JS world callbacks included):

| | per frame |
|---|---|
| JS model | 6.3–9.6 µs |
| WASM, opt-level 3 | 2.5–4.1 µs (1.6–3.4× faster) |
| WASM, opt-level s | ≈ 10 % slower than O3 (2.9–4.6 µs) |
| native Rust (`bench`) | 3.0–4.2 µs (portable math; the native harness adds JSON-driven replay overhead) |
| UH-60 JS / WASM (opt-level s) | 1.9–2.8 µs / 1.4–2.6 µs (1.1–1.5×) |
| assisted, fixed wing JS / WASM (opt-level s) | 6.8–10.2 µs / 3.4–5.3 µs (1.6–2.8×) |
| assisted, UH-60 JS / WASM | 1.8–2.4 µs / 1.6–2.5 µs (1.0–1.2×) |
| on a route, airliners JS / WASM | 6.6–7.1 µs / 5.0–5.2 µs (1.3–1.4×) |
| on a route, f16 / uh60 JS / WASM | 9.5 / 2.2 µs → 3.5 / 1.9 µs (2.7× / 1.1×) |

The fighters gain the most (≈ 3.2×), the airliners less (1.4–2.4×). This was not profiled further. The JS timings
vary by ±20 % between runs (JIT warm-up), the WASM ones by a few per cent.

## Game-side adapter (`?fdm=wasm`): design note

The adapter is `src/flight/wasm-model.js` (fixed wing: adapter steps 1–5, helicopter: step 6a); the worker takes it in
step 8, and main.js got the `?fdm=wasm` flag in step 9. This section fixed the shape before the pieces were written; item 1
and "Using `?fdm=wasm`" below describe what main.js does now.

### Where it plugs in

`SimHost` (src/sim/host.js) owns a model object: `attach(model)`, `step(dt, input, world)`, `frame()` →
`model.getVisualState()`, `exec(name, …args)` → `applyCommand(model, …)`, `listen(type, cb)` → `model.on`. The
publisher reads the model's properties in schema key order. The adapter is therefore a **model object**, not a new
host: `src/flight/wasm-model.js` wraps `fdm-wasm.mjs` in the FixedWingModel / HelicopterModel interface. Both hosts
(in-thread and worker) take it unchanged.

1. **Factory and flag.** main.js picks the factory in one place (`loadAircraft`, by `def.spec.category`). With
   `?fdm=wasm` it compiles the .wasm once at boot (`fetch` + `WebAssembly.compile`, never rejecting: `{ module }` or
   `{ error }`), because `attach` is synchronous. The in-thread host builds `createWasmFixedWing / createWasmHelicopter`
   from that module (same `(spec, { contacts, failureSeed })` signature); the worker gets the module in
   `init { fdm }`. If the fetch or compile fails, the JS factories are used (see "Using `?fdm=wasm`"). The failure
   seed comes from `host.newSeed()` as for the JS model (`opts.failureSeed` → `gk_*_new(…, seed)`).
2. **World.** The WASM imports `gokyuzu_world.{gk_ground, gk_water, gk_on_runway, gk_hit, gk_span, gk_obstacle_height}`.
   These map one to one onto `composeQueries` (src/sim/world-query.js): `getGroundHeight`, `isWater`, `isOnRunway`,
   `hitTest`, `getObstacleSpan`, `getObstacleHeight`. The page world and the worker's world mirror both provide
   them. `hitTest` objects go through a handle table (the host's `RefTable` fits) and come back as `crashHit`.
   Fixed wing sends the numeric `runwayEnds` table on binding and on survey changes, including in-place edits
   and non-enumerable `nearby` arrivals. A refresh preserves route sequencing without reloading the waypoints.
   If the selected runway leaves the list, assist uses its object key to report the same name on `landed`.
   Helicopters still use `gk_he_set_world` with JSON.
3. **Reads.** Getters over the state block, cached per step: scalars direct; `position` / `quaternion` / `velocity`
   as THREE objects updated in place after each `step`; enum codes → strings through the adapter's tables
   (`ASSIST_*`, `WARN_NAMES` / `HE_WARN_NAMES`, autopilot modes, autobrake 1000 / 1001); `warnings` as an object
   rebuilt from the bit mask (keys in the JS model's order: the schema's shapes depend on it). The publisher's slot
   must equal the JS model's. The acceptance test is `tests/sim-wasm.test.mjs`: the JS model and the WASM adapter side
   by side through the publisher, bit-exact over every schema field (sim-parity over the WASM model checks the
   publisher against the adapter's own properties, not against JS).
4. **Commands.** `applyCommand` calls model methods by name. The shim provides the same names (`command`,
   `failures.inject / clear / random`, `setAssist`, `assist.requestApproach / cancelApproach`, `engageNav`,
   `setRoute`, `setMass`, `reset`). It also provides the setters commands.js writes (`pendingThrottle = null` →
   `clearPendingThrottle()`, autopilot targets, `random.suspended`, seed) as small `gk_*_set_*` exports; the Rust
   fields are already `pub`. Return values are synchronous WASM calls in both hosts.
5. **Events.** `on(type, cb)` keeps the JS listener list; after each call the shim drains the event records and
   builds the JS info objects (events are rare, so this allocation is outside the per-step path). The crash text is
   built from `(reason, cause, hit)` with fixedwing.js / helicopter.js wording. Timing differs from JS: the WASM
   reports events after the call, against end-of-call state, while JS emits mid-substep. The in-thread host already
   publishes before handlers run, and the worker delivers events with the next snapshot, so view handlers see the
   same thing either way. Only code that reads `__game.flight` inside a handler would see end-of-frame values.
6. **Visual state.** `getVisualState()` needs a visual export (`get_visual_state` exists in Rust). It is published into
   a second preallocated block, and the shim returns one reused object, as the JS model does.

### The worker blockers (sim-split.md "What remains"), as seen from the WASM core

| blocker | WASM core today |
|---|---|
| 1. helicopter input back-drive | `gk_he_step` returns the lever; the adapter writes `input.throttle`. The snapshot's lever-out field reads it. |
| 2. `pendingThrottle` read-and-clear | `PENDING_THROTTLE` slot (NaN = null) + `clearPendingThrottle()`. An edge / sequence counter for the worker is a one-slot addition. |
| 3. synchronous return values | Every export returns synchronously inside the worker. Only the render side needs the ack path, which is the same as for the JS model. |
| 4. route by reference | The page's Route stays the JS object (route.js edits, buildApproach, names, listeners). The adapter loads it into the core with `gk_*_route_load` before a call when its version / waypoints changed, and writes the core's sequencing state (`ROUTE_DYN`) back after every call; the restart on reset becomes `route._changed('restart')`. `nav.name` / `nav.rw` / `nav.route` come from the JS Route. (`route_call` / the mirror remain for the parity replay.) |
| 5. world queries | The world imports above, served by `composeQueries` in the worker. |
| 6. flat command arguments | The ABI is already flat (numbers + JSON strings for spec / runways). |
| 7. events from inside the step | The WASM already delivers events after the call. A command from a handler applies on the next call. |
| 8. failures RNG seed | `gk_*_new(…, seed)`, `random_seed`, `random_host`. |
| 9. audio's 30 ms `getVisualState()` | The visual block, read without stepping. |

### Order of work (after `feature/sim-worker` merges)

1. `wasm-model.js` fixed wing: reads + commands + events, with `sim-parity.test.mjs` / `sim-view.test.mjs` run over it
   (bit-exact schema, identical command returns and event streams).
2. Helicopter shim on the same base (adapter step 6a: `WasmHelicopter` / `WasmHeliAssist` on `WasmBase`; uh60
   scenarios in `tests/sim-wasm.test.mjs`: lift-off, commands, engine failures, touchdown / crash snapshots, assist
   lift / landing / blocked / water, route LNAV to the hover point, random failures).
3. Route: `route_load` + write-back (see blocker 4; adapter step 5, the helicopter through the same base in step 6a), then `?fdm=wasm` in both
   hosts (adapter steps 8–9), with a game-level smoke test (`tools/qa/fdm-wasm.mjs`).
4. CI: `wasm-replay.mjs` over the recordings, plus the sim suites with the WASM model (local only for now: CI runs
   the JS mode). The sim suites (sim-parity, sim-view, sim-worker) build their models through `tests/fdm.mjs`:
   `GK_FDM=wasm` (`npm run test:wasm`, with sim-wasm; the build at `GK_FDM_WASM` or the `wasm` profile output, its
   date logged) runs them over the WASM adapter unchanged. What that shows: sim-parity / sim-view, that the
   publisher, host and view are neutral over the adapter (WASM against itself: the JS reference is sim-wasm);
   sim-worker, the in-thread WASM model against the worker's (`init { fdm }` with the .wasm path; a worker or an
   in-process worker core that does not run the suite's models fails the run) and the JS-recorded hashes
   (`BASE_HASHES`, `ASSIST_ON_HASHES`, `ROUTE_HASH`) that anchor both to JS. Its scheduler unit tests (failures.js
   fire / tick) stay on the JS model. A throwing
   listener: the WASM fixed wing logs it, the WASM helicopter rethrows it after the call (as the JS models).

The assist layer's readout is already in the state block; the shim maps it back to `assist.phase / cue / prot / app / at`
objects, and the NAV block to the `nav` object (`kind` / `phase` strings, `rw` → the runway end).

### Using `?fdm=wasm`

Build the core once (`cd rust && cargo build --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features
host-math`), start the dev server (`npm run dev`), and add `?fdm=wasm` to the game URL; with `&sim=worker` the worker
host runs it. main.js fetches `rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm` relative to itself (the dev
server serves the repository), compiles it once at boot, and hands the same `WebAssembly.Module` to the in-thread
factories (`src/flight/wasm-load.js`, imported only with the flag) or to the worker's `init { fdm }`.
`window.__game.fdm` (main.js's `state`) says which model runs (`'wasm'` / `'js'`, also `'js'` without the flag; unset
until the first aircraft is built), and `__game.fdmReason` (a string) why it is not the one asked for.

- **Compatibility.** Before instantiation, `loadFdmWasm` requires both `gk_fw_set_world_ends` and
  `gk_fw_route_search` as functions. If either is missing, both hosts fall back to JS and report the missing
  export. This also covers the dev server and the hashed core in the private staging build.
  `GK_FDM=wasm node tests/wasm-runway-refresh.test.mjs` checks the current core and masks exports in memory
  to test rejection and the worker's JS fallback.
- **Fallback.** A missing or broken .wasm (a network or HTTP error: the HTTP message names the build command; a 10 s
  timeout where `AbortSignal.timeout` exists; a compile error), an in-thread instantiate or adapter import that
  failed, a model the core will not build (a refused spec, or a trap in its constructor), a worker that cannot use the
  module, or a worker create that failed while the worker ran the core (the in-thread fallback then does not retry the
  same module) leaves the JS models: one `[fdm]` console warning, and a HUD line after the loading screen. Without the
  flag nothing changes: no fetch, no import, no listener.
- **In-thread failure.** A core that fails mid-flight (a trap or Rust panic, stack exhaustion, or a world callback
  that threw through it: `model.poisoned`) halts the frame loop, pauses audio and reloads the page without `fdm`
  (HUD message first; the flight restarts, it is not resumed). The step is caught in `simulate` (no `frame()` on the
  dead core; there a `RangeError` / `InternalError` counts too, as stack exhaustion). A synchronous call from the frame
  loop or an input handler (`frame()`, a command, a reset) reaches the same path through a window `error` listener,
  which takes only a `WebAssembly.RuntimeError` or a poisoned model. A failure inside an async boot step (the first
  reset, a resume) is an unhandled rejection and does not reload. Other exceptions propagate as before.
- **Worker failure.** The worker reports a failed core as fatal (adapter step 8). The host fails once, and main.js's
  `onFail` (only while the worker host is the active one; a failed create takes the fallback above) reloads without
  `sim` and, when the worker ran the WASM core, without `fdm`. That holds for any worker death, not only a core
  failure: the same core would otherwise be tried again in-thread.
- **The publish build.** `tools/deploy/build_dist.mjs` copies the core to `dist/js/gokyuzu_wasm-<content hash>.wasm`
  and bundles the worker entry as `dist/js/worker-<content hash>.js` (`bundleWorker`, tools/build/bundle.mjs).
  - The page bundle gets both names through esbuild `define` (`globalThis.__GK_FDM_WASM__` / `__GK_WORKER__`;
    without them, as in development, main.js uses the source paths). The page's own hash therefore pins one core and
    one worker.
  - The core has no version handshake with the adapter, so the hashed name is the versioning. A `?v=` on a fixed key
    would not protect a page opened before a deploy: S3 overwrites the key.
  - `deploy.sh` runs cargo first (it rebuilds only when the Rust sources changed) and uploads the `.wasm` with
    `application/wasm`, immutable like the chunks. `prune_js.mjs` counts `.wasm` among a deploy's chunks.
  - `build_dist` refuses a missing core, or one older than the Rust sources, for a deploy (`DEPLOY_TARGET`). For a
    local build it warns and ships none (`__GK_FDM_WASM__ = ''`: `?fdm=wasm` falls back without a fetch).
    `--no-wasm` ships none on purpose.
  - `tools/deploy/check_dist.mjs` asserts `__game.fdm === 'wasm'` with `&fdm=wasm` and with `&sim=worker&fdm=wasm`
    (`--no-fdm` for a build without the core), and fails on any request into `/rust/` or `/src/**/*.js`.
- **Smoke test.** `tools/qa/fdm-wasm.mjs [--base <url>]` runs against the dev server or a served `dist/`. It checks
  the a320neo in-thread take-off, the uh60 worker hover, the 404 fallback, an unrelated `RangeError` (no reload) and
  a core trap (reload on JS).

## Status

- [x] jsmath (V8 fdlibm), bit-exact with Node on arm64: 1f241c2
- [x] fixed wing (atmosphere, engines, aero, FCS, autopilot / ILS / autoland, failures): c574aed; parity harness 264b279
- [x] WASM package + JS loader, Node parity + timing: d9ffeeb
- [x] WASM review fixes + live FFI test: 9cecb51
- [x] helicopter + AFCS + failures: fba29b3; uh60 parity b028d3f; helicopter in the WASM: 9d9a7a7
- [x] assist.js: 8d726ab; assist parity e0e1b55; assist in the WASM + heli WARNINGS fix: 063505e
- [x] route / LNAV (src/nav): 952bc18; fixed-wing hooks 3089365; helicopter hooks 052afbd; route parity 2b69a7f;
      route in the WASM 8895b9d
- [x] the host shim (`src/flight/wasm-model.js`): fixed wing (adapter steps 1–5), helicopter (step 6a)
- [x] the sim suites with `GK_FDM=wasm` (`tests/fdm.mjs`, `npm run test:wasm`; adapter step 7)
- [x] the worker SimHost on the WASM core: `startWorkerHost({ fdm })` → `init { fdm }` (a Module, bytes or an
      absolute URL; the entries load it through `src/flight/wasm-load.js`, so the page graph does not carry the
      adapter); `ready { fdm: 'wasm' | 'js', fdmError? }` → `host.fdm` (a core that does not load leaves JS models);
      re-create disposes the previous WASM model. A failing core (a trap / Rust panic, stack exhaustion, or a world
      callback that threw through it: `model.poisoned`) is fatal: the worker drops model and core and refuses later
      messages, the host fails once (`onFail`), terminates the worker and takes no late result (adapter step 8)
- [x] the `?fdm=wasm` flag in main.js (both hosts), the fallback, the in-thread failure path (adapter step 9; see
      "Using `?fdm=wasm`")
- [x] the .wasm and the worker entry in the publish build (content-hashed in `dist/js/`; checked with a local
      build, never deployed)
- [x] a game-level smoke test with `?fdm=wasm` (`tools/qa/fdm-wasm.mjs`)
- [x] route edge cases: base leg that does not fit at 0.5 stays outside (comment + tests 48df6ab, 5206816); NaN
      altitude / speed = none (033719e, 299ba55); off-world approach end ids + approachRunway on the first call
      (4c3eb46, 57975e6); setApproach while the old approach is flown, or on an idle route, restarts the new one from
      its first point, built from the present position (map.js approach(rw), setFlight on a category change; a
      route-approach parity step). An approach already captured (LOC / G/S) keeps flying its ILS; an armed one (LOC
      armed, no G/S) is dropped when LNAV leaves the final legs (NAV flies them; with the gear down / approach flaps
      the search may re-arm at once, restricted to the route's runway), and when the approach is taken away
      (clearApproach / clear / the route detached, LNAV off: HDG hold. With the gear down, also when the assist lowered
      it, the unrestricted search arms the ILS ahead again, the deselected runway included): fixedwing-autopilot.js +
      autopilot.rs, `route-rearm`
- [x] per-end glide slope: runways.json `glideslope` (deg, 2.5..4.5, else 3°; AIP AD 2.19: LTFJ 06L / 24R / 24L 3.5°,
      LTBA 23 3.2°) → runwayEnds `gs` / `gsTan`, `RunwayEnd.gs_tan`; the autopilot G/S, route IF level / FAF, assist
      gate / glide path, setFlight on final, route_load (17-value end) follow it; JS-only: the ILS needle
      (avionics/nav.js), GPWS glide slope, assist HUD gates, mission final starts. Without the field: the same doubles
      (the 67 recordings re-recorded identical; the assist HUD gates and ff-runtime finalDist now use gsTan, 1 ulp from
      their old tan(3 * π / 180)); `wasm-live-ist.mjs` flies 3.5° and 3.2°
- [x] glide-slope dot scale 1 dot = 0.35° × gp / 3 (the GP sector grows with its angle; 3.5°: 0.408°): the ILS needle
      and GPWS Mode 5 (`glideslopeDots`, same body as feature/apt-denetim 0dba13e / d0f410a), runwayEnds `gsDeg`; 3° ends
      bit-identical. Rust: `autopilot::glideslope_dots(gs_deg, h, along)` (no consumer yet; `RunwayEnd` gets `gs_deg` and
      route_load an 18th value when one needs it)
- [x] GPWS Mode 5 keeps its runway through the short final (`keepApproach`: findApproach skips an end within 1500 m of
      its aim point, so the per-second re-pick lost it below ~260 ft); JS only, no Rust twin (its one reader is the audio)
- [x] helicopter guided hover (navHover) and the route edited meanwhile: the last point moved / its altitude changed is
      flown to (heading, integrators kept), a point added beyond flies the route again (below 11 m/s), cleared /
      detached / the point removed leaves a plain hover hold where the aircraft is; the route completes only on the
      point the AFCS flies to (helicopter-afcs.js + heli_afcs.rs, `afcs.navAlt`; `route-heli-edit`, sim-wasm
      'route navHover edit')
- [x] autoland flare: never steeper than the glide path's descent; airliners feed the command's rate (−vs / τ) into
      the load factor (touchdown ≈ −140 fpm, was ≈ −290; fighters unchanged): fixedwing-autopilot.js + autopilot.rs
- [x] autopilot energy management: automatic speedbrake on every fixed-wing type, descents that keep going when too
      fast, G/S from above, an unstabilised approach broken off (nav event `unstable`), light autobrake after a fighter's
      autopilot landing: fixedwing-autopilot.js + autopilot.rs, fixedwing.js + fixedwing.rs
      (`tests/autopilot-energy-*.test.mjs` run on both)
- [x] the autopilot and the hills: a look at the ground ahead once a second on the legs, on a climb too (as steep as it has been, `watchClimb`), the turn to the final and the final (`hillAhead`), a
      go-around that climbs in a circle beside them where straight ahead is not clear (`goRound`, `holdAbove`; also on a
      route without a runway for the aircraft and after its end), a circle
      down onto a final entered too high (`circleDown`); nav events `hold` (`on`: a hill in the way, else a go-around or the route's end among hills) and `down`:
      fixedwing-autopilot.js + autopilot.rs (`tests/autopilot-hills.test.mjs` runs on both)
- [ ] the paired browser A/B JS ↔ WASM (plan: docs/perf/fdm-wasm-ab.md)
- [ ] a live JS / WASM compare of route approaches over terrain and obstacles (the recordings' world is flat)
