# Gökyüzü SF: contracts for the San Francisco Bay flight simulator

This is the **source of truth** for every agent. Read it fully before writing code. The old island game lives in
`src/ada/` + `ada.html` (read-only reference; do not edit it). The new game is `index.html` → `src/app/start.js` (the visitor's language) → `src/app/main.js`.

Stack: browser, Three.js r186 (`import * as THREE from 'three'`, addons via `three/addons/...`), plain ES modules, no build
step, import map in the HTML. Assets are produced offline by **Blender 5.2** scripts (headless) and Python pipelines and
loaded as glTF (GLB), images and binary tiles. Target: 60 fps in Safari on an Apple M4 Max at 1440p–5K.
Player-facing text is **Turkish in the source, inside `$t()`**, with its English in `src/i18n/en.js` (rules: the head of `src/i18n/index.js`); code, identifiers and comments are English.

## 1. Coordinates and units (everyone)

- Meters, seconds, radians (unless a name ends in `Deg`). World axes: **+X east, -Z north, +Y up**, y = meters above MSL.
- Local frame = UTM zone 10N (EPSG:32610) minus the origin (SFO airport reference point). Constants in `data/sf/region.json`;
  Python: `tools/geo/geo.py` (`lonlat_to_local`, `local_to_lonlat`); JS: `src/geo.js`. Never invent another projection.
- Map extent (local): x ∈ [-16467, 20799], z ∈ [-28016, 7745] (≈37 × 36 km). Downtown SF ≈ (-2500, -19500), Golden Gate
  Bridge ≈ (-9250, -22240), SFO at the origin, Oakland airport ≈ (13600, -11860), Alameda air base ≈ (5070, -18610).
- Heading: radians, 0 = north (-Z), clockwise positive (90° = east = +X). Rotating an object to heading h: `rotation.y = -h`.
- Aircraft local axes in Three.js: **nose → -Z, up → +Y, right wing → +X**, origin at the center of gravity.
  In **Blender** this means: nose → **+Y**, up → +Z, right wing → +X (the glTF exporter's +Y-up conversion maps Blender +Y to Three -Z).
- Shared data (lead-owned, read-only for agents): `data/sf/region.json`, `data/sf/runways.json` (all runways with threshold
  ends, headings, widths, elevations — KSFO, KOAK and the fictional military **KNGZ "Alameda Hava Üssü"** runway 06/24),
  `data/sf/landmarks.json` (landmark reference points + `excludeRadius` for generic buildings), `data/sf/alameda_land_local.json`.

## 2. Rendering rules (everyone who renders)

- The renderer is created by the lead with `logarithmicDepthBuffer: true` (near 0.05 m to far 80 km). Built-in materials
  handle it automatically; **custom `ShaderMaterial`s must include the logdepthbuf chunks** (or use `onBeforeCompile` on a
  built-in material). Tone mapping ACES, sRGB output, shadows enabled (the environment agent configures the sun shadow).
- Prefer `MeshStandardMaterial`/`MeshPhysicalMaterial`. Use `InstancedMesh`, merged geometry, texture atlases, LOD and
  frustum-aware streaming. No per-frame allocations in hot paths.
- Budgets (whole game at downtown SF, 1440p): ≤ 1000 draw calls, ≤ 8 M triangles on screen, ≤ 2.5 GB GPU+JS memory,
  first playable frame ≤ 25 s from a local server (stream the rest progressively).
- No external network at runtime: everything is served from this repo. Downloading **public data** in offline pipelines is
  fine (USGS 3DEP elevation, USGS NAIP imagery, DataSF, OpenStreetMap via Overpass/Geofabrik, NOAA). Be polite: one Overpass
  query at a time, retries with backoff, cache raw downloads under `data/sf/raw/<source>/` (gitignored).

## 3. Ownership (only edit your own files; everything else is read-only for you)

| Owner | Files |
|---|---|
| Lead | `index.html`, `src/app/**`, `src/core/**`, `src/geo.js`, `src/world-sf/index.js`, `src/aircraft/registry.js`, `data/sf/*.json`, `tools/shot.mjs`, `tools/serve.mjs`, `tools/geo/geo.py`, `blender/common/**`, `dev/aircraft.html`, this file |
| W1 Terrain & environment | `src/world-sf/terrain*.js`, `src/world-sf/environment*.js`, `tools/geo/terrain_*.py`, `tools/geo/imagery_*.py`, `assets/sf/terrain/**`, `dev/terrain.html` |
| W2 City (buildings, vegetation) | `src/world-sf/city*.js`, `tools/geo/city_*.py`, `blender/city/**`, `assets/sf/city/**`, `renders/city/**`, `dev/city.html` |
| W3 Landmarks | `src/world-sf/landmarks*.js`, `blender/landmarks/**`, `tools/geo/landmarks_*.py`, `assets/sf/landmarks/**`, `renders/landmarks/**`, `dev/landmarks.html` |
| W4 Airports | `src/world-sf/airports*.js`, `blender/airports/**`, `tools/geo/airports_*.py`, `assets/sf/airports/**`, `renders/airports/**`, `dev/airports.html` |
| Aircraft agent `<id>` (f16, f22, a320neo, b737, uh60) | `blender/aircraft/<id>/**`, `src/aircraft/<id>/**` **except** `spec.js`, `assets/aircraft/<id>/**`, `renders/aircraft/<id>/**` |
| P1 Fixed-wing physics + input | `src/flight/fixedwing*.js`, `src/flight/input.js`, `src/aircraft/{f16,f22,a320neo,b737}/spec.js`, `tests/fixedwing.test.mjs` |
| P2 Helicopter physics | `src/flight/helicopter*.js`, `src/aircraft/uh60/spec.js`, `tests/helicopter.test.mjs` |
| AV Avionics | `src/avionics/**`, `dev/avionics.html` |
| AU Audio | `src/audio/**`, `tools/audio/**`, `assets/audio/**`, `dev/audio.html` |
| UI Game shell | `src/ui/**`, `dev/ui.html` |

If the contract is insufficient, do the best thing inside your files and **describe the gap in your final report**; the lead
integrates. Do not `git commit` (the lead commits). Do not start servers (one runs at http://localhost:5173/ serving the repo
root). Do not `brew install`. `.venv/bin/pip install <pkg>` into the shared venv is allowed (mention it in your report).

## 4. Tools

- Python: `.venv/bin/python` in the repo (`requirements.txt`: numpy, pillow, requests, pyproj, shapely, rasterio, scipy, mapbox_earcut, …).
- Blender: `"${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}" -b -P <script.py> -- <args>` (headless). Helpers in
  `blender/common/util.py` (`reset_scene`, `setup_cycles`, `export_glb`, `studio_lighting`, `render_still`). Cycles on the
  Metal GPU is fast (first render compiles kernels, ~1 min, then seconds).
- Screenshots: `node tools/shot.mjs <page> <out.png> [--click] [--wait ms] [--hold Code:ms,...] [--eval "expr"] [--size WxH]`
  renders in headless Chromium **on the real GPU** (ANGLE/Metal), prints console errors and `window.__fps`. Always look at
  your screenshots (image reading) and iterate on what you see. Put screenshots in your scratchpad directory
  (`<scratchpad>/<your-agent-name>/`), never in the repo.
- Preview pages live in `dev/`. `dev/aircraft.html?id=<id>` (lead) shows any registered aircraft with its rig animating.

## 5. Blender asset conventions (all Blender users)

- Scripts are deterministic and re-runnable: `reset_scene()` first, build everything from code, export, exit. Keep the
  `.blend` next to the output only if useful (`assets/.../*.blend`, gitignored).
- glTF-compatible materials only: Principled BSDF with constant values and/or **image textures** (bake procedural node
  setups to images before export). Alpha: use `alpha_blend`/`alpha_clip` sparingly. Emissive surfaces for lights/screens.
- Object names become glTF node names and are looked up by code: use exactly the names below, no `.001` suffixes.
- Apply transforms before export except for pivoting parts (their object origin must sit on the hinge/pivot with the local
  axis aligned to the rotation axis, rotation = 0 at the neutral pose).
- Export with `blender/common/util.py:export_glb()` (GLB, +Y up, Draco mesh compression on, JPEG/PNG textures ≤ 4096²).
- Renders ("gerçek renderlar"): Cycles, 1920×1080 (hero 2560×1440), ≥ 128 samples + denoise, filmic/AgX view transform,
  realistic lighting (HDRI-like sky via Nishita sky texture, sun), ground plane or scene context. Save PNGs to your
  `renders/...` folder.

### 5.1 Aircraft GLB node names (aircraft agents; physics, rig, avionics and audio rely on them)

| Node | Meaning |
|---|---|
| `eye_pilot`, `eye_copilot` (empties) | cockpit camera eye points (copilot optional) |
| `contact_nose`, `contact_main_L`, `contact_main_R` (empties) | bottom of each tire at static load, gear down (`contact_tail` for tail-wheel types) |
| `ctl_aileron_L/R`, `ctl_flaperon_L/R`, `ctl_elevator_L/R`, `ctl_stabilator_L/R`, `ctl_rudder` or `ctl_rudder_L/R`, `ctl_flap_L/R` (+ `_1`, `_2` for multiple panels), `ctl_slat_L/R_*`, `ctl_lef_L/R` (leading-edge flaps), `ctl_spoiler_L/R_<n>`, `ctl_speedbrake` or `ctl_speedbrake_L/R` | control surfaces, pivot on the hinge |
| `gear_nose`, `gear_main_L/R` | retracting gear legs (pivot at the trunnion); `gear_door_*` doors; `wheel_*` wheels (spin about local X) |
| `engine_1`, `engine_2` (empties) | engine positions (sound, heat) ; `nozzle_1`, `nozzle_2` (empties at the exhaust exit, aft = +Z in Three) |
| `canopy` | fighter canopy (pivot at hinge) ; `door_*` for doors |
| `rotor_main` (spins about local +Y), `rotor_tail` (spins about its local X), `rotor_main_blur`, `rotor_tail_blur` | helicopter rotors |
| `screen_<name>` (meshes) | display surfaces with UVs 0..1 covering the visible face; the avionics textures are mapped on them |
| `light_nav_L` (red), `light_nav_R` (green), `light_tail`, `light_strobe_*`, `light_beacon_*`, `light_landing_*`, `light_taxi` | light positions (empties; landing/taxi point along local -Z) |
| `interior` (parent of all cockpit/cabin interior meshes) | shown in cockpit view; may be hidden or LOD-reduced outside |

## 6. Runtime interfaces

### 6.1 World (lead composes `src/world-sf/index.js` from W1–W4)

```js
// src/world-sf/environment.js (W1)
export async function createEnvironment(ctx): Environment   // sky, sun + shadows, fog/haze, env map, water, exposure
interface Environment { sunDirection: THREE.Vector3; update(dt, camera): void; }
// src/world-sf/terrain.js (W1)
export async function createTerrain(ctx): Terrain
interface Terrain {
  object: THREE.Object3D;
  getHeight(x, z): number;      // ground height incl. flattened runways/aprons; over water returns 0 (sea level)
  isWater(x, z): boolean;
  update(dt, camera): void;     // streaming / LOD
  ready: Promise<void>;         // resolves when tiles around ctx.focus (spawn point) are loaded at full detail
}
// src/world-sf/city.js (W2), src/world-sf/landmarks.js (W3), src/world-sf/airports.js (W4)
export async function createCity(ctx): Layer        // likewise createLandmarks(ctx), createAirports(ctx)
interface Layer {
  object: THREE.Object3D;
  update(dt, camera): void;
  heightAt(x, z): number;       // top of the tallest obstacle covering (x,z) (roof, tower, bridge deck), or -Infinity
  hitTest(x, y, z, r): string | null;   // collision of a sphere with the layer's solids → Turkish name ("bina", "Golden Gate Köprüsü") or null
  ready: Promise<void>;
}
// ctx passed to every factory:
// { scene, renderer, camera, loader /* src/core/assets.js */, terrain /* after W1 is created */, runways, landmarks, region, focus: {x,z} }
// Optional in World mode only, supplied by src/maps/world/region-stream.js:
// regionView?: { value: THREE.Matrix4 }  // camera-to-region transform for the current frame
// regionBlend?: { value: number }       // shared uSurfaceFade, 0 = globe, 1 = local survey
```
When `regionView` is present, `createTerrain` shares the globe's `regionBlend` uniform by reference for
depth alignment. The globe updates its value on each frame. If the uniform is absent, the local weight
defaults to 1. Standalone maps omit both fields and keep the original projection and depth.

The lead's World exposes: `getGroundHeight(x,z)`, `isWater`, `isOnRunway(x,z)`, `runways`, `getObstacleHeight(x,z)`,
`hitTest(x,y,z,r)`, `sunDirection`, `update(dt,camera)`, `ready`.
Runways: terrain flattens each runway rectangle (+ 60 m shoulders, smooth blend) to the runway's `elevation`; W4 draws the
runway/taxiway surfaces, markings and lights on top (0.05 m above terrain + polygonOffset) and all airport buildings.

### 6.2 Aircraft (aircraft agents: `src/aircraft/<id>/model.js`; physics agents: `src/aircraft/<id>/spec.js`)

```js
// model.js
export const model = {
  url: 'assets/aircraft/<id>/<id>.glb',
  lodUrl: 'assets/aircraft/<id>/<id>_lod.glb',     // optional, ≤ 40k triangles, used for parked/static copies
  displays: { screen_pfd_capt: 'a320.pfd', ... },   // screen mesh name → avionics display type (section 6.4)
  thumbnail: 'renders/aircraft/<id>/thumb.jpg',     // 800×450 menu card image
};
export function createRig(gltfScene): Rig;
interface Rig {
  object: THREE.Object3D;                 // root (origin = CG, nose -Z). The lead sets position/quaternion every frame.
  eye: { pilot: THREE.Vector3, copilot?: THREE.Vector3 };
  contacts: { name: string, position: THREE.Vector3, kind: 'nose'|'main'|'tail' }[];   // local, gear down
  screens: Record<string, THREE.Mesh>;
  bounds: { length, span, height, radius };
  update(dt: number, v: VisualState): void;   // animate surfaces, gear sequence + doors, wheels, prop/rotor, lights, afterburner
  setView(view: 'exterior' | 'cockpit'): void;
}
interface VisualState {           // produced by FlightModel.getVisualState()
  time; airspeed; mach; onGround; aoa;
  aileron; elevator; rudder;      // -1..1 (+ = roll right / nose up / yaw right)
  flaps; slats; spoilers; speedbrake;   // 0..1
  gear;                           // 0 = up & locked … 1 = down & locked (rig plays a door/leg sequence along it)
  gearCompression: number[];      // per contact, 0..1
  wheelSpeed;                     // m/s ground speed for wheel spin
  engines: { n1, throttle, afterburner, nozzle, reverser }[];   // 0..1 each
  tvc: { pitch, yaw };            // thrust-vector nozzle deflection -1..1 (F-22)
  rotor: { rpm, collective, cyclicX, cyclicY, pedal } | null;   // helicopter
  canopy;                         // 0 closed … 1 open
  lights: { nav, strobe, beacon, landing, taxi };                // booleans
}
```
The rig creates runtime effects in code: afterburner flame (layered additive cones/shock diamonds, length from
`afterburner`), heat shimmer optional, rotor/prop blur discs, strobe/beacon flashes, landing light spot (one `SpotLight`
max), wingtip vortex/condensation optional.

#### 6.2.1 Detailed cockpit as a second GLB (wave 6)

Chase view can start while the detailed interior streams. The host may overlap the two downloads on the desktop paths below.

```js
// model.js (additions; both optional; without cockpitUrl everything behaves as before)
export const model = { ..., cockpitUrl: 'assets/aircraft/<id>/<id>_cockpit.glb' };
interface Rig {
  ...
  attachCockpit(gltfScene): void;   // add the detailed interior under rig.object, then fill rig.screens from its screen_* meshes
  cockpitReady: boolean;            // false until attachCockpit ran
}
```
- `<id>.glb` (exterior): full exterior, all §5.1 nodes (eye_*, contacts, controls, gear, lights), plus a light stand-in
  `interior_lite` (≤ 15k triangles: seats, glareshield, panel shapes, pilot) so canopies and windows are not empty from outside.
  No `screen_*` meshes in the exterior GLB when a cockpit GLB exists (the HUD combiner glass of fighters may stay; its `screen_hud`
  goes into the cockpit GLB).
- `<id>_cockpit.glb`: root node `interior` holding the whole detailed cockpit (and cabin), exported from the **same Blender
  scene frame** as the exterior (origin = CG, nose −Z in Three), so it lines up with no runtime offset. Contains all `screen_*`
  meshes listed in `model.displays`.
- The rig: `setView('cockpit')` shows `interior` (when attached) and hides `interior_lite`; `setView('exterior')` does the
  reverse. Before attach, the cockpit view shows `interior_lite`.
- The host normally requests the cockpit after the exterior. In main.js, full airliners on hardware D3D11 Chromium and
  the A350 on Apple Silicon desktop Chromium can start both requests together. This applies only to eager desktop
  loads with Data Saver off. Mobile, stand-in starts and lazy cockpit loads keep their existing policy.
- The rig receives the detailed cockpit through `rig.attachCockpit(scene)` after the body is ready. The host configures
  shadows and binds the displays. Only an initial cockpit view may wait for the detailed deck before its first frame.
- Budgets: exterior GLB ≤ 10 MB, cockpit GLB ≤ 12 MB (Draco on; textures JPEG where no alpha, ≤ 4096², prefer 2048 atlases),
  cockpit ≤ 400k triangles. Bake ambient occlusion / soft interior lighting into the cockpit's color textures (cheap realism).

### 6.3 Flight models (P1: `src/flight/fixedwing.js`, P2: `src/flight/helicopter.js`) and input (P1: `src/flight/input.js`)

```js
export function createFixedWingModel(spec, { contacts }): FlightModel
export function createHelicopterModel(spec, { contacts }): FlightModel
interface FlightModel {
  spec;
  reset(start: { x, z, heading, altitude?, speed? }, world): void;   // altitude given → airborne trimmed at speed, gear up
  step(dt, input: InputState, world): void;     // fixed sub-steps, robust to dt ≤ 0.1; uses world.getGroundHeight,
                                                // world.getObstacleHeight / hitTest (buildings, bridges → crash), world.isWater
  getVisualState(): VisualState;
  on(event, cb): void;   // 'touchdown' {verticalSpeed, onRunway, pitch, roll}, 'takeoff', 'crash' {reason},
                         // 'gear' {down}, 'flaps' {index, label}, 'stall' {on}, 'afterburner' {on}, 'reverser' {on}, 'warning' {type, on}
  // readable state, updated every step:
  position; quaternion; velocity; angularVelocity;
  airspeed /* TAS m/s */; ias; mach; altitude; agl; heading /* deg */; pitch; roll; verticalSpeed; gForce; aoa; sideslip;
  throttle; onGround; stalled; crashed; crashReason /* Turkish */;
  aileron; elevator; rudder;
  engines: { n1, thrust, afterburner, fuelFlow }[];
  gear; gearHandleDown; flaps; flapsIndex; flapsLabel; slats; spoilers; speedbrake; reverser; brakes; fuel;
  warnings: { stall, overspeed, gear, bank, sinkRate, pullUp };   // booleans (pullUp uses terrain+obstacle look-ahead)
  autopilot: { on, altitude, heading, speed } ;                    // simple AP (airliners at least)
  rotorRPM; collective; torque;                                     // helicopter (0..1), null/0 otherwise
}
// input.js
export function createInput(target = window): Input
interface Input { state: InputState; update(dt): void; on(action, cb): void; bindings: { keys, label }[]; setAircraft(spec): void; }
interface InputState { pitch; roll; yaw; throttle /* 0..1 lever; helicopter: collective */; brake /* 0..1 */; }
type Action = 'gear' | 'flapsDown' | 'flapsUp' | 'speedbrake' | 'reverser' | 'canopy' | 'lights' | 'autopilot'
  | 'camera' | 'cameraPrev' | 'view' | 'lookBack' | 'reset' | 'pause' | 'hud' | 'mute' | 'help' | 'menu';
```
The lead routes actions: aircraft-system actions (`gear` … `autopilot`) go to `flight.command(action)` (implement this
method too), UI actions go to the UI. Fighters: afterburner = throttle above `spec.abDetent` (e.g. 0.9).
Model-only action `unlimitedFuel` (JS and the Rust core: `Action::UnlimitedFuel` / `HAction::UnlimitedFuel`, appended):
no fuel burn until the next `reset` (fuel and mass stay; fuel flow is still reported); returns `true`. main.js sends it
through `FlightView.setUnlimitedFuel(on)` (src/sim/view.js), which sends it again after every reset.

In armed solo flight, `flight.command('stores', load)` applies a release or reset to the current fixed-wing model.
The load from `src/weapons/inventory.js` contains `mass` in kg, `drag` in square metres, `fuel` in kg of added capacity
and a station `list`. Only `flight.command('rearm', load)` can replace tanks. It requires a stopped, intact aircraft on
the ground. Both return a boolean in-thread. When the model runs in a worker, ground service uses
`await host.commandResult('rearm', load)` to receive that command's boolean before updating the cockpit and radio.
A release keeps current fuel. Changing tanks caps it at the new capacity.

Armed solo free flight can opt into unlimited ammunition. With `load.unlimited === true` the pilot
can repeat the fitted stores in station order and fire the gun without depleting it. Releases leave
the mounted list, store mass and drag unchanged and send no `stores` command. The cockpit shows ∞.
Graphics recovery snapshots and v1 long-haul checkpoints keep `ammo: 'unlimited'` alongside `stores`.
The absence of `ammo` means limited ammunition, including in older saves.

Fixed-wing long-haul saves (v1) keep `ap.speed` as the effective IAS in m/s. In NAV, `ap.selected` is a boolean.
Only a true value carries `ap.speedRequest`, the pilot's IAS before temporary limits. Older records omit both
fields and follow the route speed, including Mach conversion. The saved altitude and any selected IAS apply
to the current leg. Sequencing and edits to the active targets retain their normal priority in JS and WASM.

An airliner can also retain `ap.holdSpeed` in m/s when a temporary limit hides the IAS that HDG should hold.
It is mutually exclusive with `ap.speedRequest`. It is valid in HDG, or on the last managed NAV leg without
an approach in case the first sample after restore sequences to HDG. Only HDG applies it. The request must
be finite, at least 20 m/s and below VMO. Records without this optional value remain valid.

World airport lookups try the saved pair and then the previous record of the same flight when available.
The first lookup has six seconds of the shared eight-second window when there is a backup. A late result
cannot replace the accepted grid. The subsequent terrain warm-up has its own shared window. During cruise
a transient coverage gap pauses acceleration for up to eight seconds. The safety check requires a further
1.5 seconds of uninterrupted clearance before the first step, then 0.5 seconds per step. A manual input,
a physical warning, an edit to the route or a further coverage gap during acceleration cancels recovery.

Specs (`spec.js`, default export) carry everything the physics needs — real published data where available (masses,
wing area, span, thrust incl. AB, max speeds, stall speeds per flap setting, gear geometry defaults used when the rig
provides no contacts) plus `id`, `category: 'fighter'|'airliner'|'helicopter'`, `name`, `engines` count, `abDetent`,
`flapDetents: [{ label, value }]`, `vRotate`, `vRef`, `cruiseSpeed`, `serviceCeiling`, `spawnSpeed` (airborne spawns).

### 6.4 Avionics (AV: `src/avionics/index.js`)
```js
export function createDisplay(type: string, opts?: { size?: number, maxSize?: number }): Display
interface Display { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; update(dt, flight, world, urgent?): void; }
// types: 'a320.pfd','a320.nd','a320.ewd','a320.sd','a320.isis', 'b737.pfd','b737.nd','b737.eicas','b737.cdu',
//        'f16.hud','f16.mfd.left','f16.mfd.right','f16.ded','f16.rwr', 'f22.hud','f22.ufd','f22.pmfd','f22.smfd',
//        'uh60.mfd.pfd','uh60.mfd.nd','uh60.mfd.eng'
```
Displays redraw at ~30 Hz (phones 15, WebKit 20), only when visible; `urgent` (a warning came or went) skips the rate limit. HUD types draw green/amber symbology on a transparent canvas (the rig uses
additive blending on the combiner glass). Unknown types draw a neutral "NO DATA" page (never throw).

### 6.5 Audio (AU: `src/audio/index.js`)
```js
export function createAudioSystem({ camera }): AudioSystem
interface AudioSystem {
  start(): void;                       // on the first user click
  muted: boolean; setMuted(m): void;
  readonly radioVoiceGain: number;       // (master * voice)^2 for full voice, zero for restricted callouts
  setPaused(p, source = 'user'): void;  // silent while any source holds ('user' = the pause screen, 'mission' = a mission card)
  loadAircraft(id: string): Promise<void>;   // assets/audio/<id>/*.wav + profile src/audio/profiles/<id>.js
  update(dt, flight, { view: 'cockpit'|'exterior', aircraftObject, camera }): void;  // detects gear/flap/canopy/AB transitions itself
  play(name): void;                     // one-shots: 'touchdown','crash','click','chime', GPWS callouts
}
```
All sounds are generated offline by scripts in `tools/audio/` (numpy synthesis → WAV; voice callouts with macOS `say` →
`afconvert` to WAV). Interior vs exterior mixes, distance attenuation and doppler for exterior views.

### 6.6 UI (UI: `src/ui/*`; `src/ui/index.js` must export all four factories — split into more files as you like)
```js
export function createMenu(container, { aircraft /* registry entries */, spawns /* src/app/spawns.js list */ }): Promise<{ aircraftId, spawnId }>
// (free flight also returns map, livery, night and fuel: 'real' | 'unlimited' — the "Yakıt" setting, gokyuzu-sf.menu.fuel;
//  a mission result carries mission instead and always flies with real fuel, so does a challenge start from the menu
//  (Günün inişi, Haftanın görevi); with unlimited fuel src/missions/ff-runtime.js runs no challenge: no personal best,
//  nothing submitted, its panel says "Sınırsız yakıt: skor kaydedilmez")
// A solo loadout can include stores and ammo: 'unlimited'. The loadout dialog remembers the
// choice per aircraft in gokyuzu-sf.menu.ammo.<id>. A direct link may set ?ammo=unlimited.
// Missions and online rooms ignore this option. Dogfight reads ?ammo=unlimited into choice.duelAmmo
// for both pilots (gun, missiles and flares), independent of free-flight stores. Default: limited.
export function createLoadingScreen(container): { setProgress(p /*0..1*/, text), hide() }
export function createHUD(container): { setAircraft(def), update(flight, info /* { world, spawn, view, taxiReturn? } */), showMessage(text, ms), setVisible(v), showHelp(bindings, v), setPaused(p) }
// taxiReturn is true while ground ops holds a suspended trip after manual takeover.
// Keep the ground controls visible during the handover. Only ground ops can grant clearance.
// (the HUD is created before the world exists: take the world from info.world on update; build the minimap lazily)
export function createCameraRig(camera, dom, world /* proxy with getGroundHeight until the world is loaded */): {
  setAircraft(rig, def): void; mode; view /* 'cockpit'|'exterior' */; next(): string; prev(): string; toggleView(): string;
  lookBack(on): void; update(dt, flight): void;
}   // modes: 'cockpit' (mouse look), 'chase', 'orbit', 'flyby', 'tower' (nearest airport tower), 'wing'
```

## 7. Main loop (lead, `src/app/main.js`)
menu → loading screen → `createSFWorld` (once) → load aircraft GLB → `createRig` → flight model from spec (+ rig
contacts) → bind displays to `rig.screens` → `audio.loadAircraft` → loop: `input.update → flight.step → rig transform ←
flight → rig.update(flight.getVisualState()) → world.update → cameraRig.update → rig.setView(cameraRig.view) → displays
(30 Hz) → hud.update → audio.update → render`. `window.__game` exposes `{ flight, world, rig, camera, cameraRig, input }`
for tests; `window.__fps` is updated every second.

## 8. Graphics quality (wave 5)

Presets live in `src/core/quality.js` (`QUALITY.low|medium|high|ultra`, lead-owned). Settings are persisted by
`src/core/settings.js` (`loadSettings()`, `saveSettings(s)` → broadcasts the `gokyuzu:settings` window event; main.js
applies it live; a quality the player picks comes on its own event, `gokyuzu:quality`, and only that one moves the running quality). The initial preset is auto-detected from the GPU (`src/core/gpu-device.js` tiers, `TIER_QUALITY`:
Apple M Pro/Max → ultra; Apple / discrete → high; midrange dedicated (GTX 1050 Ti, MX 4xx, R9) and fast iGPUs (Radeon
780M, Intel Arc iGPU) → medium; Intel / AMD APU, entry-level dedicated (GT 730, Quadro K, GTX 4xx–7xx, RX 550) and
software renderers → low). `DEVICE_CAPS` then caps any preset per class; the software class (Microsoft Basic Render
Driver / SwiftShader / llvmpipe) forces no MSAA, no shadows, pixel ratio 0.6 and `pixelRatioMin` 0.5 (the dynamic
resolution floor main.js should use instead of 0.6), and shows a notice with the steps to turn the GPU on.

- main.js applies the renderer-level fields (`pixelRatioMax`, `shadows`, `antialias` at startup) and calls
  `world.setQuality(q)`, which forwards to `environment.setQuality(q)`, `terrain.setQuality(q)` and every layer's
  `setQuality(q)` **if present**. The same preset is also in `ctx.quality` when the factories run.
- Each world owner implements `setQuality(q)` for its part, live (no reload), reading only the fields it needs:
  - W1 environment/terrain: `shadowMapSize`, `shadowCascades`, `shadows` (skip the shadow update when false),
    `terrainError` (multiplier on the screen-space error), `imageryMaxLevel` (0 = all levels, −1/−2 = drop the finest
    levels → also lower GPU memory), `water` ('simple'|'medium'|'high'), `clouds` ('low'|'medium'|'high'), `anisotropy`.
  - W2 city: `cityLodScale` (→ `setLodScale`), `cityShadows`, `treeDensity` (0..1 fraction of instances drawn),
    `treeDistance` (multiplier), `anisotropy`.
  - W3 landmarks: `landmarkLodScale`, `shadows` (only the near LOD casts).  W4 airports: `airportLodScale`, `shadows`.
- Target on **low**: a typical Intel Iris Xe / AMD integrated laptop at 1080p holds ≥ 40 fps and stays under
  ~1 GB of GPU+JS memory at SFO and downtown. Measure your part's cost with each preset on this Mac and report.

## 9. Asset URLs and cache busting (wave 6)

Players keep files in their browser cache, so every asset URL carries a content version once published.
- `tools/deploy/build_dist.mjs` writes `dist/assets/versions.json`: `{ "<directory>": "<short hash>" }` for every directory
  under `assets/` and `renders/` that holds files (hash over the names + contents of the files directly in it).
- `src/core/assets.js` exports `assetUrl(path)`: appends `?v=<hash>` of the file's directory (unchanged when the file is not
  listed, e.g. in local development where versions.json does not exist). The map is loaded once at startup
  (`loadAssetVersions()`), before any asset request: from the page itself when the publish build wrote it there
  (`<script type="application/json" id="gk-build">` = build.json + `versionMap`, no request), else build.json and
  versions.json (`cache: 'no-cache'`).
- Cache headers (tools/deploy/deploy.sh): versioned files 1 day (JSON 5 min) plus `stale-while-revalidate` 30 days (a
  returning player starts from the cache while the browser revalidates in the background), JS chunks a year + immutable,
  pages `no-cache`, versions.json 5 min.
- Every request for something under `assets/` or `renders/` goes through `assetUrl` (Three.js loaders via the loading
  manager's URL modifier; `fetch` via `assetFetch(path, init)` from `src/core/assets.js`, which also retries transient network
  errors). Audio keeps its per-file hashes (§6.5).

## 10. Wave 6 working rules (visual fidelity)

- Match the real aircraft: gather references first (public-domain US government photos from Wikimedia Commons / DVIDS,
  manufacturer drawings, cockpit photos), save them under `blender/aircraft/<id>/ref/` (never shipped), and compare your render
  with a reference photo **from the same camera angle** before calling a part done.
- Save the current look before changing it: `renders/aircraft/<id>/before/` (same cameras as the new renders) for the
  before/after comparison.
- Every Blender run is wrapped in a hard time limit, e.g. `perl -e 'alarm 1800; exec @ARGV' "${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}" -b ...`.
  Several agents share one GPU: iterate with small renders (≤ 1280×720, ≤ 64 samples + denoise), keep the final 1920×1080 /
  2560×1440 renders for the end, and never leave Blender processes running.
- Keep §5.1 node names, pivots and contact points; keep real dimensions. The game must still load with 0 console errors
  (`node tools/shot.mjs "index.html?aircraft=<id>&spawn=<spawn>" ...`, the dev server runs at http://localhost:5173/).

## 11. Anonymous usage statistics (lead)

- `src/core/telemetry.js` sends GET beacons to `_e?t=<type>&s=<random page session id>&…` on the game's own origin: `open`
  (page opened: screen, quality, GPU name, language), `fly` (aircraft, spawn, load seconds `lt`, pre-warm seconds `pw` = the shader links / first uploads behind the loading screen), `hb` (one per active flight
  minute: fps, pixel ratio, view; `lp` = 1 while the browser runs requestAnimationFrame at ~30 Hz: Low Power Mode / thermal; `zm` = 1 when the page is zoomed in), `err` (≤ 5 per page; `e` text, `f` file:line, `x=foreign` for code that is not the game's: another origin, an extension, or an in-app browser's code inside the page, which has no inline code of its own; `k=rej` for an unhandled rejection), `end`. No cookies, no stored id, nothing personal. Off on localhost
  (unless `?telemetry=1`), with `?telemetry=0` and under Do Not Track / Global Privacy Control.
  - Every beacon carries the build version `v`. Events raised before `startTelemetry()` knows it (the dead-page report at
    module load, the start gate `gate`, the software-renderer notice) are queued and sent with it (after 15 s or at
    `pagehide` without it).
  - `open` also carries `gpu` (readable model from `gpuLabel()`, src/core/gpu-device.js: "Intel UHD Graphics 620"; builds
    before 27 Sep 2026 cut it to "Intel" / "AMD Radeon"), `dc` (device class `kind/os/tier`, e.g. `desktop/windows/entry`),
    `mq` (why the start preset: `auto` | `user` | `url` | `reload` (after a context loss) | `cap` (failure ceiling) |
    `resume` (lowered after a tab crash)), `qc` (the stored failure ceiling, if any) and the retention fields below.
  - Mobile fields on `open` (src/ui/touch-env.js, src/ui/touch-gate.js): `in` (touch | kb | pad: the input the page
    started with), `touch` = 1 with the on-screen controls, `iab` (the social-app webview: x, instagram, facebook, tiktok,
    line, snapchat, linkedin, webview), `hf` (the page was handed over from that webview to a real browser: inside a
    webview the address carries `?from=<app>` via history.replaceState, the browser page reads it, sends `hf` and removes
    it), `ptr` on touch screens (pointer media queries: `c` / `f` / `n` = primary coarse / fine / none, `F` = a fine
    pointer listed, `h` = hover; Android phones often list a fine pointer they do not have).
  - Returning players without an identifier: localStorage `gokyuzu.visits` = `{ f, l, n, o? }` (first / last visit day
    `YYYYMMDD` in the player's calendar, number of visit days, `o` = 1 when the browser had other game data before the
    record existed). `open` sends `d0` (days since the first visit: `0`–`14`, `15-29`, `30+`), `vn` (visit days incl.
    today: `1`–`7`, `8-14`, `15+`), `vd` = 1 on the first page of the day, `vo` = 1 for pre-record browsers. Neither
    read nor written under DNT / GPC. The report builds cohorts from `d0=0, vd=1` (D1: `d0=1, vd=1`; D7: `d0=7, vd=1`;
    first return within 7 days: `vn=2, d0` 1–7).
  - `dead` (the previous page of this tab died in flight): `prev`, `after` (s), `nav`, `pv` / `pq` (the dead page's
    version / preset), `wd` = 1 when the browser discarded the tab itself, `bg` = 1 when the page was in the background, `dc`, and `v` (this page's version).
  - `gfx` `ev=sw`: the software-renderer notice was shown (src/core/gpu-guard.js).
  - `end` also carries `hid` (seconds the page was hidden), `cam` (the camera used longest) and, for a flight that began on
    the ground and never left it, `gt` (seconds there) and `thr` (the highest throttle it saw, 0 / 25 / 50 / 75 / 100 %).
    `ts` / `tsec` = the tutorial step the page was left at and the seconds spent on it.
    `mo` = what the page was doing: menu · load · card (briefing / result) · fly · pause · map · crash.
  - `ld`: the page was left while a flight loaded: `ph` world · aircraft · warm, `sec` waited, `hid` = 1 in the background.
  - `duel` (src/duel/runtime.js): `st` start · win · lose · draw · quit, `lv` rival, `ar` area, `ac`, `sec`; results add `why`
    (down · empty · crash) and `sc` damage dealt–received (0–100 each), quit `why` page · restart.
  - `ap` (src/core/flight-stats.js apOff): `st` off · refused · unstable (an approach broken off), `ac`; `off` adds `why` (pilot ·
    limit · stick · ground · touchdown · rollout · failure · ditch · assist · other), `md` hdg · nav · app · hov, `sec` engaged,
    `dv` / `dh` speed / height left to the selected one: b below · 0 there · 1 over · 2 far over (10 / 40 kt, 300 / 2000 ft).
  - `refuel` (src/refuel/runtime.js): `st` start · contact (the first of a refuelling) · end · no, `ac`, `sec` since the call, `as` 1 =
    the assisted pilot flew (end: the whole way), end also `why` full · quit · far · crash · ground · restart · other, `cn`
    contacts, `lo` contacts lost. Since 24 Dec 2026: start has `fu` fuel mode r real · u unlimited (a rehearsal: no fuel flows),
    with real fuel `fl` the fuel left in % of the tanks (0 · 10 … 100, rounded down), and `dk` km to the tanker (0-2 · 2-5 · 5-10 ·
    10-20 · 20+); end has with real fuel `tk` the fuel taken in % of the tanks (as `fl`; 0 = less than 10).
    Since the third package of 24 Dec 2026 end also has where it went wrong: `nr` the nearest the receptacle came to the boom's
    contact point and `hr` how far it was when the player first took over, m (0-5 · 5-20 · 20-100 · 100-500 · 500-2000 · 2000+; no
    `hr` = never), `lr` why the boom last let go (low · high · left · right · far · close · speed · touch), and after a crash into
    the tanker `hit` hull · boom with `vr` the speed relative to it, kt (0-10 · 10-30 · 30-60 · 60+). `no` = the player asked
    and could not have it, `why` (src/refuel/refusals.js): ac the aircraft cannot take fuel · ground · low (below 80 m) ·
    mission (a mission, a dogfight or a followed challenge) · load (the refuelling or its tanker could not be loaded); each reason
    once a flight, however often it is asked for. Builds before the third package of 24 Dec 2026 also sent wait (the refuelling itself was still
    loading): the call is kept now and answered when it is there, so fewer refusals are no change of the players. ac, ground and low come from the key (F2):
    the touch button is not shown there, but it is while a challenge is followed. A call cancelled while its tanker loads
    sends nothing. The paint is `lv` of `fly` (flight summary fields below); it cannot change during a flight.
  - `crash` also carries `ap` (nearest airport of the map) and `ad` (km to it: 0-2 · 2-5 · 5-15 · 15+); never coordinates.
  - Where a flight went (src/core/flight-log.js, since the third package of 24 Dec 2026): names of places in the game and wide steps, **never a
    coordinate**, nothing about where the player is. Looked at once a second, on the tick of the place kinds (`pf`); not at all where the
    statistics or the performance probe (`?perftel=0`) are off. `takeoff`, `land`: on a runway `ap` and `rwy` (the end it came in over, 28R),
    elsewhere `ap` and `ad` as on `crash`; `land` also `fr` where this leg took off: an airport, `x` away from one, `air` = it began in the
    air; none after a hop. (`takeoff` comes half a second after the wheels leave the ground, for a hop as well.) `stop` (new event), once
    after a landing: it stood for two seconds, or with `go` = 1 it was 20 m up again (touch and go), with `go` = 2 it was put back at a start
    (R) before it stood; none after a crash; `ac` and that landing's `ap` `rwy`
    `ad`. `end` of a page that flew: `vp` the first twelve places reached, in that order
    (airport codes, landmarks, islands, provinces' capitals as codes of up to nine letters, joined by a point: names in report.py
    `VISIT_TR`; airports within 3.5 km or 500 m past their farthest runway end and landmarks within 0.8–2.5 km below 3000 m above the
    ground, cities, mountains and islands within 3–10 km at any height),
    `ub` bridges flown under (a deck was above the straight way between two looks), `km` flown (0 · 1-5 · 5-20 · 20-50 · 50-150 · 150-500
    · 500+), `air` minutes in the air (0 · 1-5 · 5-15 · 15-30 · 30-60 · 60+), `mxa` highest, thousand ft (0 · 1-5 · 5-10 · 10-20 · 20-30 ·
    30-40 · 40+), `mxs` fastest, kt (0 · 50-150 · 150-250 · 250-400 · 400-600 · 600-1000 · 1000+), `ap` `rwy` `ad` where it ended and `fe` how:
    `g` on the ground since the last start (a restart after a crash too) · `a` in the air · `s` standing after a flight · `r` still rolling · `c` a wreck (with `mo`, what the page
    showed). Everything is of the page: a restart (R) goes on counting. `lp` on `fly`, or on the `end` of a page left in the menu or while loading: the
    paints chosen there, first first, at most six (`f16.soloturk_f16.std`): the one flown is `lv`, the others were looked at.
  - **Performance fields** (src/core/perf-telemetry.js; the probe exists only where the statistics are on, `?perftel=0`
    switches only the probe off for A/B runs). main.js calls `perf.frame(ts, mode, t0, tr, te, sim)` after every drawn
    frame once the flight is ready (flight / cruise / parked count; other modes reset the interval, so does a hidden tab),
    `perf.gpuBegin(mode)` / `perf.gpuEnd()` around `renderer.render`, and `perf.mark('world' | 'aircraft')` while loading.
    No allocation per frame (typed-array grids, doubles in a Float64Array, integer counters). GPU ms:
    EXT_disjoint_timer_query_webgl2 on 1 flight frame in 31 (odd: the far shadow cascade is drawn every second frame), at
    most one query in flight, read back on later frames, never waited for, dropped after 120 polls; the timer is a
    small interface (`begin / end / poll / busy / kind`) that a WebGPU timestamp-query timer can implement (step 4).
    Histograms are fixed grids sent as dot-separated bin counts with the trailing empty bins left out (`fh=0.0.3453.0.0.0.3`);
    the report sums them (frame-weighted, additive in the day records) and interpolates percentiles. Grid upper edges
    (the last bin is everything above; the report has the same lists): frame interval `FRAME_EDGES` 8 12 17 20 25 30 34 40
    50 67 100 150 250 500 ms; CPU / GPU `CPU_EDGES` 0.5 1 2 3 4 6 8 12 16 25 33 50 100 ms; interval / target `RATIO_EDGES`
    1.35 1.75 2.5 4 (1.35: 144 Hz pacing alternates 20.8 / 16.7 ms = 1.25, on time). Every value is bucketed or rounded; no raw strings beyond `open`'s GPU label, no limits, no screen size.

    | beacon | key | meaning |
    |---|---|---|
    | `hb` | `fh` | frame interval grid, drawn frames in **flight** mode (cruise and parked draw slower on purpose) |
    | | `fr` | interval / target grid (target = the pacer's frame rate for the mode, else the display interval), flight + cruise |
    | | `hs` `hr` `hg` | flight frames: grids of simulate ms (frame start → render start, frames with a simulation step), render-submit ms (`renderer.render` on the main thread), GPU ms (timer query; absent without the extension) |
    | | `sm` `rm` | mean simulate / render-submit ms (2 decimals) |
    | | `j50` `j100` | flight frames ≥ 50 / ≥ 100 ms (< 1 s) |
    | | `fz` `fzm` `fzc` | freezes: flight intervals of 1–60 s (in no other grid; longer = a sleeping computer), the longest as 1 / 2 / 5 / 10 s, their causes in the order of `jc` (since 24 Dec 2026; compile / upload = the frame before did one, which need not explain seconds) |
    | | `sc` `sl` | flight frames / late ones (> 1.35 × target) by scene `ground.low.high.deckGround.deckAir`: outside view on the ground, below 600 m, above; cockpit on the ground, airborne |
    | | `lk` | % of the flight time the pacer held 30 fps because 60 failed |
    | | `prn` `dof` | lowest pixel ratio of the minute when it is below `pr`; bits: 1 = fewer pixels did not help (scaling given up), 2 = the lighter scene is on |
    | | `il` | key / button presses in flight whose first picture came late: 100–200 · 200–500 · > 500 ms (Event Timing; absent where unsupported or none) |
    | | `jc` | causes of the ≥ 50 ms frames `compile.upload.unknown.sim.render.task.gpu`: the frame before compiled a program / uploaded ≥ 1 MB / unknown / its simulation or its render took half the interval / a long task outside the loop, or (Chromium 123+, since 24 Dec 2026) a row of shorter ones / nothing on the main thread (GPU, compositor). Before 24 Dec 2026 a third of the frames held up by bursts of tasks counted as GPU. The last two need Long Tasks (Chromium); an eighth, `gap`, stands for both in browsers without them (Safari, Firefox): the frame loop had ended and the next frame came late. A long frame whose loop took half the interval counts for the larger of simulation and render. Builds before 22 Dec 2026 send the first three only (third = neither), those before 23 Dec no `gap` (third there) |
    | | `pm` `p9` | where the simulate time goes: mean and 95th percentile, tenths of a ms, of `physics.world.panels.ui.rest`: flight model and its snapshot; terrain, city, airports, sky; cockpit displays (also those drawn between two frames); HUD, map, mission, touch controls, sound; the rest (camera, aircraft parts, effects). main.js calls `perf.lap(k)` between them |
    | | `jp` | the ≥ 50 ms frames of cause `sim` by the part that took longest (same order) |
    | | `pf` `pj` | flight frames / those ≥ 50 ms by the place under the aircraft, `city.water.airport.country` (src/core/place-kind.js, asked once a second): dense city (a km² with 700 buildings or one of 100 m), water within 800 m, below 1000 m within 3 km of a runway; no coordinate, no name |
    | | `gb` | not frame-loop bound: interval > 1.5 × target while the previous frame's loop work was < 0.5 × target (GPU / compositor, or main-thread work outside the loop: GC, workers' messages) |
    | | `md` | seconds of drawn frames per mode `flight.cruise.parked` |
    | | `dcl` `tri` | mean draw calls / triangles (thousands) per drawn flight frame (`renderer.info.render`) |
    | | `prg` `pc` `geo` `tx` | programs, programs compiled since the last hb, geometries, textures (`renderer.info`) |
    | | `ub` | MB of net growth of the GPU allocations over the minute's frames (src/core/gpu-meter.js; a frame that frees as much as it uploads counts 0) |
    | | `gm` `hp` | GPU memory estimate (gpu-meter) / JS heap (`performance.memory`, Chromium) in MB, rounded to 10 |
    | | `gs` | what `gm` is made of, `textures.vertices.targets` in MB, each rounded to 10 (targets: shadow maps, buffers of the passes, the canvas) |
    | | `sq` | streaming queues at the hb `terrain.city` (terrain pending + in flight, city queued + loading) |
    | | `cp` | compute pressure updates in the minute `nominal.fair.serious.critical` (PressureObserver 'cpu', 2 s; where available) |
    | | `prc` | pixel-ratio changes (dynamic resolution, quality) |
    | | `q` `sw` `mpx` `hz` | covariates: preset, shadows on, drawing buffer megapixels 1 / 2 / 4 / 8 / 8+ (coarse: with `pr` it must not give the window size), display refresh rounded to 30/48/60/75/90/100/120/144/165/240 |
    | `pl` | — | once per page, 35 s after its first flight frame (or at pagehide if shorter) |
    | | `te` | the texture encoder (src/core/gpu-bc.js): family `b` (BC, desktops) / `a` (ASTC, phones and tablets), then `k` = works, `f` = failed its test, both with the ms until that was known (rounded to 100), `w` = the flight stopped waiting for its programs, `l` = left out because an earlier page of this tab lost its picture over it |
    | | `js` `mb` | s from opening the page to the game's script running; MB downloaded until `pl` (page's own requests; < 10 whole MB, then steps of 5; 0 = cached) |
    | | `lw` `la` `lp` `lt` | load stages, s: loading start → world ready, world → aircraft ready, pre-warm, loading start → first flight frame |
    | | `h30` `m30` `pg` `p0` | first 30 s after the first flight frame (wall time, pauses included): flight frames ≥ 50 ms, worst frame ms, programs compiled, programs at the first frame |
    | | `m2` `w2` `mr` | the same worst frame told apart: of the first 2 s (ms), the frame loop's own work in that frame (ms; far below `m2` = held up by the browser, the graphics card or the game's work outside the loop: decoding, streaming), of the rest of the first 30 s (ms). 0 = no frame measured there; like `m30` without freezes of 1 s and more (`fz`), and without the first interval of a flight that begins parked (runway start after a pre-warm of 4 s or more). A mission's clock starts at the first flight frame after its card |
    | | `cpu` | how fast the main thread is, 1–5: < 10 / 20 / 40 / 70 % of an Apple M4, else 5 (src/core/cpu-class.js; ~4 ms of fixed work behind the loading screen, once per page). Tells old iPhones from new ones: all of them call themselves "Apple GPU" |
    | | `bt` `ch` | battery level 0 / 25 / 50 / 75 (% floor), charging 1 / 0 (where `navigator.getBattery` exists) |
    | | `q` `gk` | preset, GPU timer kind `gl` (EXT_disjoint_timer_query_webgl2) / `wg` (WebGPU timestamp queries, node path) / `none` |
    | `dev` | — | once per page after loading (menu: 15 s after opening; flight: after `pl`, outside the first-30-s window; flights shorter than 35 s send none), in an idle callback |
    | | `wg` | `navigator.gpu` present 1 / 0 |
    | | `wa` `wfl` | `requestAdapter()` (no powerPreference: must not wake a hybrid laptop's discrete GPU): 1 adapter, 0 none, `e` threw / > 2 s; `wfl` = 1 only a `featureLevel: 'compatibility'` adapter |
    | | `wv` `war` | adapter vendor from a fixed list (amd, nvidia, intel, apple, qualcomm, arm, imagination, microsoft, google, mesa, samsung, broadcom; else `other`), architecture if a known family name (rdna-3, ampere, gen-12lp, metal-3 …; else `other`) |
    | | `wfb` | fallback (software) adapter |
    | | `wf` | features: `t` timestamp-query, `b` texture-compression-bc, `e` -etc2, `a` -astc, `h` shader-f16, `f` float32-filterable, `s` subgroups, `d` dual-source-blending, `r` rg11b10ufloat-renderable |
    | | `wcf` | preferred canvas format `b` bgra8unorm / `r` rgba8unorm |
    | | `wd` | desktops only: `requestDevice()` succeeded within 3 s 1 / 0 (destroyed at once) |
    | | `mt` `ct` | WebGL max texture size 4 / 8 / 16 (k), compressed formats `b` s3tc `p` bptc `r` rgtc `e` etc `a` astc `v` pvrtc |
    | | `tq` `psc` `cbf` `cc` | EXT_disjoint_timer_query_webgl2, KHR_parallel_shader_compile, EXT_color_buffer_float, EXT_clip_control (reversed z, src/core/float-depth-target.js, needs it) (1 / 0) |
    | | `hc` `dm` | hardwareConcurrency 2 / 4 / 8 / 9+, deviceMemory 2 / 4 / 8 (GB) |
    | | `net` `sd` `dl` | connection effectiveType, saveData 1, downlink `<1` / `1-10` / `10+` Mbit/s |
    | | `coi` `pso` `gk` | crossOriginIsolated 1, PressureObserver available 1 / 0, GPU timer kind |
    | | `rb` `dz` | renderer backend `gl` WebGLRenderer (index.html) / `wg` WebGPURenderer on WebGPU / `wl` WebGPURenderer on its WebGL2 backend (node path, gpu.html); depth buffer `l` logarithmic / `r` reversed-Z / `s` standard (src/core/renderer-backend.js). On the node path the program counts (`prg` `pc` `pg` `p0`) count shader modules (vertex and fragment apart), not linked programs; with `rb=wg` there are no `ct` `tq` `psc` `cbf` `cc`, `mt` comes from the device limits, `gm` / `ub` from three's own allocation counters (not comparable with the WebGL meter) and `hg` is the sum of the frame's render-pass durations |

    Context losses are counted from `gfx` `ev=lost` (also `restored` / `render`), which carries what happened in the ten seconds before
    (src/core/loss-context.js): `wb` bits 1 page in the background or just back, 2 size or orientation, 4 quality, 8 pixel ratio;
    `wh` seconds it was in the background (0 / 10 / 60 / 600, floor; only with bit 1); `wu` MB newly allocated on the card (0 / 10 / 50 /
    200, floor); `wp` shader programs built (0 / 1 / 5 / 20, floor); `ws` seconds the page stood still right before (0 / 2 / 5 / 12, floor; Safari ends its graphics process after 15 s without an answer: 12 = a slow or busy card, no lasting quality limit then); `wl` where the game was: `menu`, loading `world` / `aircraft` / `warm`
    (`load` with the performance fields off), `first` ten seconds of flight, `swap` the full aircraft replacing its stand-in, `fly`; iPhones and iPads: `sv` Safari's version (`27.2`; `old` before 18, `c` another browser,
    `w` a page inside an app) and `sf` the long side of an iPad's screen (1024 / 1080 / 1112 / 1133 / 1180 / 1194 / 1210 / 1366 / 1376, 0 another). `up` minutes since
    the page opened (0.01 steps in the first one). `ev=restored` `gp` 1 the browser's whole graphics process had gone (its 2D canvases are empty) / 0 only the game's context. A `lost` with `next` = its own `q` came
    back at the same quality: taken in the background (`wb` bit 1; the page waits for the player) or in the menu with nothing loaded (`wl=menu`, no bit 1). Nothing is lowered then (the fourth within 30 min is; with
    site data blocked, where nobody can count, every one is). The way back is in the address (`resume=1`, `gfx=1`, `quality`, `pr`; `gfx=1` marks them as ours) and leaves it once the flight is on; the lasting limit is
    localStorage `gokyuzu.gpuCap` (`v: 2`, since 23 Dec 2026: on phones and tablets the older ones, set by losses in the background too, are not read).
    The game's own page changes go through `goTo` (src/core/leave.js), which replaces the page: one left by a link is kept whole by Safari, with everything it has on the card. The page starts again once the browser has given the context back, or after six seconds in front of the player: `ev=reload` `bk` 1 = it was back, 0 = it was not. `ev=back` `sec` (0 / 2 / 5 / 10 / 20 / 60 / 300, floor): the next page of the tab reached its flight that long after
    the loss (sessionStorage `gokyuzu.loss`, a time only, removed when read); a loss without one = the player did not come back.
    Beacon size in a real flight: hb 490 B, pl ≈ 135 B, dev ≈ 165 B;
    worst case hb 1029 B (tests/perf-telemetry.test.mjs checks < 1400 B). Probe cost: ≤ ~5 µs of main-thread JS per frame
    (Apple M4 Max, Chromium, an upper bound incl. the measuring wrapper; target 50 µs); the GPU side of the timer query
    and the one-off adapter / device request are not in that figure; Safari / Firefox and low-end phones unmeasured.
- CloudFront: the `/_e` behaviour runs the CloudFront Function `gokyuzu-beacon` (204 at the edge, uncached); standard access
  logs of both distributions go to `s3://<S3_BUCKET_LOGS>/<target>/` (deleted after 30 days; bucket and distribution ids
  come from the local deploy config, `tools/deploy/deploy.env.example`).
  Setup: `tools/analytics/setup.py <target>` (admin profile). The local dev server answers `/_e` with 204 and prints it.
- Report: `.venv/bin/python tools/analytics/report.py [production|staging] [--days N] [--hourly] [--no-sync | --logs DIR]`
  (read-only IAM user `gokyuzu-analytics`); visitors are salted hashes, raw IPs are never printed; own IPs and headless
  test browsers are left out. Mission / challenge / leaderboard numbers are counted in **people** (anonymous visitors):
  "Görevler (görev modu)", "Serbest uçuş görevleri", "Sıralama tablosu", a funnel (flew → opened the panel or the menu
  tab → tried ≥ 1 → completed ≥ 1, the landing entry left out); `--hourly` prints the hour-by-hour table (Türkiye time)
  with the columns görev / ffc / tamam (people who started a mission / opened the panel / completed one).
  "Telefon ve tablet": chip family × preset, minute of the flight, parts of the step, processor class, long frames by place, what
  came before a graphics loss, and whether the picture was back when the page started again (`bk`) (groups of fewer than 5 people
  are left out). "Açılış engeli" (from `gate`): the pages stopped at the start by reason, the share of those without WebGL 2 that
  came within ten minutes of a graphics loss (`al`) and of these the ones that went on by themselves (x=auto). `--compare OLD NEW` (parts of two versions, e.g. commits):
  the same figures of both builds side by side per device class · GPU family · preset, and over all of them with equal weights.
  "Platformlar": per browser / system and per system · GPU family: share of pages reaching a flight, load time p50 / p90,
  heartbeat fps against the cap, pixel ratio p50, dead pages, graphics events, own errors, and the visitors whose browser
  sends no beacon. "Uygulama içi tarayıcı": pages opened in each app's webview and the share that flew, the banner's
  `iab` events, the pages handed over to a browser (`hf`) and the share that flew, the touch screens' `ptr` / `in`.
  "Geri dönen oyuncular": D1 / D7 / within-7-days per cohort day and device from the visit fields, and
  the daily share of returning browsers. "Destekli uçuş": outcomes per `as` value on `fly` and the `assist` events; the
  take-off / landing / crash funnel per assist state and device; "Açma / kapatma (çip)": the chip tapped while on →
  "Kapat" / kept (why), tapped while off → on, and the people who switched it in Ayarlar instead; "Hatırlatmalar": the
  start callouts (seen with the assist on / off) and the suggestion after two crashes → the same page's chip switches.
  `--field KEY` lists any beacon field's values per event type (e.g. `as`). "Performans" (performance fields): per device
  class (`open` dc: phones / tablets by system, desktops by GPU tier) frame interval p50 / p95 / p99, late frames against
  the target, ≥ 50 / ≥ 100 ms frames per minute, GPU-bound share, simulate / render / GPU ms, draw calls, triangles, GPU
  and heap MB, what the GPU memory is made of (`gs`), pressure, context losses per 100 flights; load stages and long-frame causes; WebGPU readiness by system ·
  GPU family; battery / network / device facts. Dashboard (`--json`): Toplam `perf_device`, `perf_frames`, `perf_load`,
  `perf_stutter`, `perf_memory` (once a build sends `gs`), `webgpu`, Günlük `perf_daily`, from the day records' `perf` (per class: summed grids, counters, scalar fields binned on
  the report's `VALUE_EDGES`) and `wg` (WebGPU flag counts per system · GPU family); records written before the fields
  have neither (the tables start with the first build that sends them). "Ayarlar" (from `set`): people who mute, lower a
  volume (below its default bucket), zero the master volume, turn off assisted flight, reduce or turn off the spoken
  alerts, the alert chimes or the HUD warning texts, reduce flashing, and the settings changed most.
- Gameplay events (`trackEvent(type, data)`, ≤ 40 per type and page; data keys never `t s n m v`, values short codes and
  numbers, nothing personal — never a nickname). Frequent UI clicks have their own type so they cannot use up the cap of
  the outcomes:
  | type | st | fields |
  |---|---|---|
  | `mission` | brief · start · done · fail · quit · retry · next · menu | `id`; brief: `via` (menu, daily, link, ff = "Görev olarak oyna", next = "Sonraki görev"), `ac`, `d`=1 daily; start: `ac`, `run` (attempt on the page), `d`; done/fail: `stars`, `score`, `sec`, `as`=1 an assisted run; fail: `why` (time, bounds, crash, water, offrw, wrongrw, hard, padout, ground, deponly, ditch, corridor, obj = other; passed by the objective, not read from the message), `oi` (index of the objective active at the fail); quit: `sec`, `why`; retry: `ok`; next: `to`; menu: `ph` (brief, result) |
  | `mmenu` | open · daily · weekly · dland · detail | open: `via` (tab, daily, weekly); daily: `id` (the day's mission); weekly: `id` (the week's pick); dland (the day's landing card); detail: `id` (once per mission and page) |
  | `ffp` | open · track · untrack · play · final | open: `src` (key, tab, card = the compact result card, auto = a result / crash opened it); track, untrack, play: `id`; final: `id` ("Son yaklaşmaya git" on lseries / dland) |
  | `ffc` | start · done · fail · cancel · drop | `id` (bridge, lowpass, baytour, climb, alcatraz, land, eng, flameout, ditch, autorot, lseries = İniş serisi, dland = Günün inişi; other maps: their ids, `mp` tells the map), `ac`; done: `score`, `stars`, `sec`, `as`=1 a landing with assisted flight or on the autopilot (its entries go to the "Destekli" lists); cancel/drop: `sec`; drop: `why` (time, gap, far, landed, broken = a landing series broken) |
  | `lb` | show · submit · fail · name | `b` (board: a mission id, ff-<id>, w-<yyyyww>-<base>, or an assisted board as-<board> / w-<yyyyww>-as-<base>), `d`=1 daily, `as`=1 an assisted ("Destekli") board; show: `c` (entries); submit: `r` (rank), `im`=1 improved, `nm`=1 a nickname was given, `au`=1 automatic, `q`=1 quiet (a result that was not on screen: another result of the same landing); name: `ok` |
  | `streak` | day · badge · pick · open | the daily streak (src/retention/activity.js): day = a new streak day, `b` streak-length bucket (1, 2, 3-6, 7-13, 14-29, 30+), `k` what finished the day (m mission, l landing, a 2 minutes in the air, c free-flight challenge); badge: `id` (d3, d7, d14, d30, l3, l10); pick: `id` (a badge or none); open: the menu's streak card |
  | `wk` | show · play · submit · fail | the weekly challenge (src/retention/weekly.js): `id` = the week's pick (a mission id or ff:<challenge>); show: `c` (entries of the week's top 10 seen in the menu), `as`=1 its "Destekli" list; play: started from the menu; submit: `r` (weekly rank), `im`=1 improved, `as`=1 |
  | `chl` | open · beat · lost · back | challenge links (?mission=<id>&challenge=<score>): `id`; open: `d`=1 daily; lost: `o` (tie, short = finished below, fail = not finished); back: "Skorunu gönder" tapped |
  | `news` | show · close | the "Yenilikler" card: show: `id` (newest changelog entry), `c` (entries shown) |
  | `inst` | show · accept · dismiss · later · installed · app | "Ana ekrana ekle": show: `p` (android = the browser's install prompt, ios = the how-to, which also says that the iOS home-screen app starts with its own empty storage), `via` (mission, land); accept / dismiss: the browser dialog's answer; later: "Şimdi değil" / "Tamam"; installed: the browser's appinstalled event; app: a phone / tablet page opened from the home screen (`p` ios / android, `first` = 1 on the app's first page; iOS has no appinstalled) |
  | `assist` | app · drop · tip · chip · off · keep · on · hint | assisted flight (src/ui/assist-hud.js), `ac`: app = an assisted approach ("İnişe geç") started, `via` (button, gear = the gear lowered near a runway); drop = the player ended it (✕, "İnişi bırak"; a landing or a crash is no drop); every one of these events but `app` sent while an approach is flying has its stage `aa` and km to the runway `rd` as on `crash` (so `off` with `aa` = assisted flight switched off in the middle of one); tip = the one-time tip after assisted landings shown (it points at the chip), `lc` (assisted landings so far); the "DESTEKLİ UÇUŞ" chip on the flight screen (every flight but a hand-flown mission) switches the setting as Ayarlar does (patchSettings; the `set` k=assist beacon follows, v2=0 off / 1 on): chip = tapped while on (the question "Destekli uçuşu kapat?" opens); off = "Kapat" confirmed, `via` = chip; keep = not turned off, `via` = cancel (Vazgeç) · tap (a second tap on the chip) · timeout (4 s) · hide (the chip hid: pause, map, a card) · off (turned off elsewhere meanwhile); on = tapped while off, turned on at once, `via` = chip; hint = a callout pointing at the chip shown, `k` = start (at a flight's start, a player's first 3 flights) · crash (once per browser, after two crashes in a page with the assist off; a suggestion only, nothing switches), `as` = the assist state then. Assisted-flight state on other beacons: `as` = 1 on / 0 off on `fly`, `end`, `takeoff`, `land`, `crash` (on = the assist was on at any moment since the last take-off); `land` also `aa`=1 when "İnişe geç" flew the approach |
  | `set` | — | a setting changed (src/ui/settings-live.js; one beacon per changed setting, sent when the values have settled 1.5 s after the last change, so a slider drag is one beacon): `k` = `master` · `engine` · `voice` · `atc` · `ambient` with `v2` 0 · 25 · 50 · 75 · 100 (volume bucket); `mute` · `assist` · `chime` · `hudwarn` · `calm` (reduced flashing) · `tut` · `inv` · `tilt` with `v2` 1 · 0; `radio` (the ATC radio) with `v2` 1 on · 2 low · 0 off (1 and 0 as the older on/off switch); `valert` (spoken alerts) with `v2` 2 all · 1 critical · 0 off; `quality` · `fps` · `fail` · `hud` with the choice. (`v2`, not `v`: `v` is the envelope's version.) |
  | `iab` | show · rot | social-app webviews (src/ui/touch-gate.js, src/ui/touch.js): `id` (the app); show: the menu's "Tarayıcıda aç" banner appeared; rot: the portrait prompt of a flight appeared inside the webview (with "Ekran dönmüyorsa … tarayıcıda aç"); `x` = browser (the intent link to the default browser, Android; builds before 28 Sep 2026: chrome, Chrome only) · copy / copyfail (link copied, iOS) · close (the banner); `via` = rot for the prompt's button |
  | `gate` | — | the start gate / "Safari'de aç" screen: `r` (reason: webgl2, memory, gpu, software, iab, iab-lost), `dev`, `iab`, `gpu`; `x` = try · safari · copy · copyfail · share · auto. r=webgl2 within ten minutes of a graphics loss in this tab: `al` = seconds since it (0, 2, 5, 10, 20, 60, 300; the rows of `bucketBack`), and the screen waits and asks the browser for WebGL again every 5 s; x=auto = it got it, `al` seconds after the loss (missing: not known, the clock was changed), and the page starts again by itself (into the saved flight with ?resume=1) |
  Existing: `takeoff`, `land` (`fpm`, `cl`, `tdz`, `st`), `crash`, `tut`, `share` (`id`, `via`), `failure`, `gfx`.
- Flight summary fields (src/core/flight-stats.js, fed by main.js; added through `setEventExtras(type, fn, 'flight')`):
  `fly`: `lv` livery, the id in the aircraft's liveries.json (`std` = standard paint, `soloturk`, `turkishstars`; F-16C:
  `kaplan2016`, `ayyildiz`, `soloturkgri`, `gri`, `kaplan2014`, `kaplan2014mavi`, `atmaca`; F-4E 2020: `panterler`, `50yil`,
  `ataturk`, `60yil`, `nato70`, `panter`, `kamuflaj`; the report counts an id missing from its `LIVERY_TR` as `other`),
  `fu` fuel mode `r` real · `u` unlimited, `fm`
  flare mode `l` · `u` (fighters), `rs` = 1 on a flight resumed on a new page after a graphics failure (its take-off /
  landing / crash beacons are bound there too, tutorial.js track(); the report counts its outcomes, not a second
  flight, crashed flight, assisted-flight funnel row or hourly flight); `end`: `lv`, `fu`, `fm`, `rs`, `mi` = 1 on a
  mission (the report's fallback when `fly` was lost); a resumed mission (gpu-resume snapshot `mi`, it flies on as free
  flight) says `mi` = 1 on `fly` too. Statistics off: trackEvent returns before counting or computing the extras. Cumulative over the page flight on `land`, `crash`, `end`:
  `fs` flare salvos (fighters), `smk` smoke switched on 1 · 0 (smoke paints), `ck` % of the active flight time in the
  cockpit view. `land`, `crash`: `fo` = 1 when the fuel had run out (real fuel, ≤ 0.5 kg). `eo` engines that had stopped: `a` all (empty
  tanks too) · `p` some. With an assisted approach ("İnişe geç", the gear lowered near a runway, a helicopter's hover hold let down to the ground) flying or ended up to 30 s before: `hn` who had the
  controls in the last 10 s: `s` the player's stick · `l` the player's throttle lever (not where the game moved it, `input.state.synced`; never for a
  helicopter) · `a` the autopilot is on (fixed wing), joined in this order, `0` none (rudder and brakes are not looked at); `av` = `g`: the gear started it.
  `crash` also: `aa` its stage (`gate` · `out` · `in` · `final` · `rollout`; helicopter `slow` · `descend` · `water` · `blocked`; `other`) or `off` =
  it had ended, `rd` km to its runway when it was last flying (as `ad`; fixed wing). `land` has `aa` = 1 when it was flying at the touchdown (src/ui/tutorial.js), so `hn` without
  `aa` = it had ended. The report counts approaches (landings of a page
  within 60 s are one, a crash in the roll-out its outcome), only of builds that send `hn`, helicopters and the autopilot apart.
  `crash`: `ph` phase ~2 s
  before the impact (`gnd` on the ground before a take-off · `to` first 20 s after the model's take-off below 150 m ·
  `man` |roll| > 60° / |pitch| > 30° / |g| > 3 in the last 5 s · `hov` helicopter below 30 m, < 10 m/s · `ldg` gear down
  below 60 m descending, or on the ground after a take-off · `app` below 600 m descending with gear or flaps · `clb`
  > 3 m/s · `crz`), `stw` stall warning in the last 15 s 1 · 0 (fixed wing), `gx` max |g| in the last 15 s while
  airborne (the helicopter hover from the velocity). A segment (phase, stall, g) starts again at every FlightView reset
  (`view.resets`: R, the automatic reset, a mission retry, "Son yaklaşmaya git"); the worker host's `resetting` holds the
  sampling until it has answered. Nothing is measured where the statistics are off. Unknown aircraft ids are folded into
  `other` in every report table (also records stored before).
  The report (feature_flights) joins them to the page's `fly`, folds unknown values to fixed lists and clamps numbers;
  snapshot tables `feat_ac`, `feat_fuel`, `feat_flare`, `feat_smoke`, `feat_crash`, `feat_cockpit` (tab Toplam).
- Event extras: `setEventExtras(type, fn, owner = 'default')`, one fn per type and owner (a second call replaces it,
  null removes it); each fn gets the event's own data, the results merge in registration order, the event's own keys
  always win and a fn that throws adds nothing.
- Retention state is local only (localStorage, never sent; no account, no id): `gokyuzu.meydan` = `{ v, on: { ICAO: 'YYYYMMDD' } }`
  ("81 meydan": the Türkiye map's airfields landed on in free flight, src/retention/airfields.js);
  `gokyuzu.streak` = `{ v, days: ['YYYYMMDD', …]
  (the last 60 Istanbul days with a finished flight or mission), run0? (the first day of the current run when it began before the kept days), best, land: { cur, best } (runway landings in a row), badges:
  { id: day unlocked }, pick (badge id | null) }`; `gokyuzu.seen` = the newest "Yenilikler" entry id seen
  (src/data/changelog.json); `gokyuzu.lbList` = `{ <board>: 'a' | 'm' }` (the list the latest result on a board went to:
  the "Elle / Destekli" switch opens there); `gokyuzu.install` = `{ shown, accepted?, installed?, app? }` (app: first page opened from the home screen) (ms; the suggestion waits 14 days after
  `shown`); `gokyuzu.lang` = `tr` | `en` (chosen in the settings), `gokyuzu.langSeen` (found from the country, asked again on each visit) and, in
  sessionStorage, `gokyuzu.langVisit` (`?lang=`, for this tab) (src/i18n/language.js); `gokyuzu.ffc(.<map>)` also keeps the daily landing per day (`daily-land@YYYYMMDD`, the last 14 days) and `as`=1
  on a best set with assisted flight. The menu's handoff to free flight is in memory (`shared.retentionIntent`).
- Report "Geri gelme özellikleri" (report_comeback): streak days by bucket and what finished them, badges, weekly views /
  starts / submissions, challenge links opened / beaten / sent back, the "Yenilikler" card, the home-screen suggestion by
  platform and answer, İniş serisi / Günün inişi completions (assisted share) and "Son yaklaşmaya git".

## 12. Missions, landing score, failures, leaderboard (wave 7)

The owner's rules: no visual/art work. Gameplay markers (rings, gates, pad outlines) and UI panels are allowed but kept plain
and cheap (instanced, no new heavy assets). Everything must stay optimized: no per-frame allocations, lazy-loaded code
(missions are their own chunk in the production bundle), touch/mobile and desktop both supported, player text in both languages.

- **Failures (flight models)**: `flight.failures` = `{ inject(kind, opts?), clear(kind?), active /* Map kind → opts */ }`
  and `flight.on('failure', { kind, on })`. Kinds: `engine` (`{ index }`, 0-based; fixed wing and UH-60), `engineAll`,
  `fire` (`{ index }`, implies the engine fails after a delay unless handled), `hydraulic` (fixed wing: FBW reversion /
  manual reversion per type), `gear` (`{ which: 'nose'|'left'|'right'|'all' }`: stays up), `tailRotor` (UH-60). The
  aural/visual alerts follow the real systems through `flight.warnings.*` flags (audio maps them in `src/audio/alertlogic.js`).
  Free flight can enable random failures (setting `failures: 'off'|'rare'|'realistic'`, default off).
- **Landing score**: every touchdown emits `flight.on('touchdown', info)` (existing) and the missions/landing module computes
  a score card: vertical speed (ft/min), centreline offset (m), touchdown distance from the threshold (m), bank/crab, bounce,
  runway yes/no → 0–3 stars and a rating in words. Telemetry: `land` gains `fpm`, `cl`, `tdz`, `st` (stars).
- **Missions**: `src/missions/**` defines missions as data + small objective functions (reach point, pass gate/ring, land on
  runway X with ≥ N stars, hover over pad, survive failure …) evaluated from the flight state; start via the menu tab
  "Görevler" or `?mission=<id>` (`&daily=YYYYMMDD` for the daily mission). Progress (stars, best scores) in localStorage.
  Telemetry (§11): `mission` (brief with `via`, start, done, fail, quit, retry, next, menu), `mmenu` (the menu's
  missions tab), `lb` (tables shown, scores submitted), `share` (`id`, `via`).
- **Leaderboard (staging first)**: client `src/net/leaderboard.js` → `submitScore({ mission, day, score, stars, ac, name? })`
  and `topScores({ mission, day })`; both resolve `null` when the service is unavailable (the UI then hides the table).
  The service lives on the game's own origin under `/api/` (no third-party calls from the page). Names are optional,
  short, filtered; no other personal data. Production is only connected with the owner's approval.
  Board ids (`mission`, ≤ 40 characters, `[a-z0-9][a-z0-9_-]*`): a mission id; `ff-<challenge>` (free flight); weekly
  `w-<yyyyww>-<base>` (the Istanbul ISO week; scores only in that week ± 1 day, readable 8 weeks back, expiring 35 days
  after it); assisted `as-<board>` and weekly assisted `w-<yyyyww>-as-<base>` (the "Destekli" list: runs flown with
  assisted flight on, or with a touchdown on the autopilot, go there and never to the manual board; the base board's
  rules, days and expiry; `as-w-…` / `as-as-…` are refused). `infra/leaderboard/lambda/validate.mjs` and
  `src/retention/boards.js` (`assistedBoard`, `manualBoard`, `boardFor`) spell them the same way. Every leaderboard view
  (mission results, the free-flight panel, the menu's weekly card and Günün inişi) has an "Elle / Destekli" switch that
  opens on the list the player's latest result on that board went to, else "Elle"; nothing here changes settings.assist.

### 12.1 Free-flight challenges ("Serbest uçuş görevleri")

The missions' siblings for a player who is just flying: the same catalog data, objectives, landing score, markers,
pointer and leaderboard client, detected passively in free flight (no start button, no fixed start, every fitting
aircraft). Mission mode is unchanged and never builds any of this.
- **Code**: `src/missions/challenges.js` (entries + tracker, no DOM / three.js, Node-tested), `src/missions/ff-runtime.js`
  (glue: flight sample, markers + pointer of the tracked entry, results, progress, telemetry), `src/ui/challenges-panel.js`
  (panel), `src/ui/mission-parts.js` (pointer, star / row / leaderboard pieces shared with `src/ui/missions-hud.js`).
  `src/app/main.js` imports `ff-runtime.js` when the main thread is idle after the first playable frame (its own chunk;
  `?ffc=0` turns it off for measurements) and calls `ffc.update(dt, { paused })`, `ffc.onReset()`, `ffc.onCrash(flight)`.
- **Entries** (`CHALLENGES`; `mission` = the sibling mission for "Görev olarak oyna", deep link `?mission=<id>`):
  bridge (Golden Gate under the deck, any aircraft), low-pass / bay-tour (gate 1 starts the clock), climb (fixed wing:
  the clock starts with the take-off roll from a standstill on a runway, done at 10,000 ft MSL), alcatraz (UH-60: hover
  then pad), landing (every runway landing ≥ 1★), and emergencies with an explicit "Başlat" (airborne, fitting aircraft
  and place): eng (A320 / 737), flameout (F-16), ditch (A320 / 737 over water), autorot (UH-60) — `flight.failures`
  injected now, objective "land safely" (land / ditch objectives, autorotation landing profile). Per frame only distance
  checks until the aircraft is near a target; objectives are allocation-free; the UI renders at ≤ 10 Hz, only while the
  panel is open or after a change; markers exist only for the tracked entry (created and compiled on first use).
- **UI**: desktop — a "Görevler n/m" tab at the right edge (key **Enter**, listed in F1), the panel beside the altitude
  column; touch — a GÖREV button in the top-right row (`--gkx-slot-*` from `src/ui/touch.js`), the panel in the free side
  area (`--gkx-side-*`: right of the stick's ring, left of the altitude column and the lever's buttons), closed by ✕ or
  a tap outside. Opening it never pauses the flight. A result opens the panel (desktop) or a compact card at the top
  centre (touch); after a crash the flight's results + the last entry's top 10 open beside the crash card (touch: after
  the reset). The landing entry opens its result only for a new personal best.
- **Leaderboards**: boards `ff-<id>` (not comparable to missions), all fitting aircraft (entries carry `ac`, shown in the
  table), no daily boards (Günün inişi: daily only); `infra/leaderboard/build_rules.mjs` derives score / time / star
  rules from `CHALLENGES` (scoreMin: the points every completed run gets, `minChallengeScore`). Assisted results go to
  `as-ff-<id>` (§12 board ids). A retuned challenge (`v: n`) gets the board `ff-<id>-v<n>`; the old board stays
  readable, archived (no new entries).
- **Progress**: localStorage `gokyuzu.ffc` `{ v: 1, e: { [id]: { best, stars, runs, done, ac, as?, bb?, sb?, lb? } } }`
  (`gokyuzu.missions` untouched; another map: `gokyuzu.ffc.<map>`). `best` / `ac` / `as`: the lifetime best (every run,
  any board; older clients write only these and `stars`, the most stars ever). `bb = { best, stars, ac, as? }`: the
  best run as flown, written with the first completion too (0 points included); stale when an older client raised
  `best` since (then the record's stars are unknown). `sb = { b, best, stars, ac, as? }`: the best flown for board `b`.
  "Sıralama" reads the store again and offers `boardOffer` (`submittableBest`): a versioned board `…-v<n>` only its own
  `sb` (never an older record); an unversioned board the higher of `sb` and the stored best (a tie keeps `sb`; a noted
  best behind the stored one is replaced by it before the next run, which then must beat it); `sb` noted for another
  board: nothing; a record without its aircraft: nothing (an older client's 0-point completion kept no `ac`; it is not
  sent under the aircraft flown now, which may not be the one that flew it — the next completion offers its own run);
  stars unknown: the fewer of `stars` (the most any run earned) and what the score proves on the board's thresholds
  (`boardStarsFor`: a threshold board's, a landing-rated board's card thresholds `landingBoardStars`, the same as the
  shipped rules), a board that rates no score 1★. Both are upper bounds, so this can rate a legacy record above the run
  that flew it (an older tab's 1820/2★ after a 1800/3★: offered 1820/3★, which the score supports on the card
  thresholds) — a product decision: the old 1★ undersold every legacy record, and only records an older client wrote
  are affected. A record outside the board's score rules (`boardScoreRange`, the same formulas as `build_rules.mjs`
  scoreMin / scoreMax; e.g. a bridge run flown under a looser older formula) is not offered: the server would refuse it.
  A submission is remembered (`createSubmissions`) by progress key, board, list and score (a better run from
  another tab is offered again): confirmed ones and those in flight count as sent; a confirmation that names a better
  server best (`improved: false`, `best.score`) confirms that score too. Confirmed scores and failed payloads are kept
  across reloads in the store (`submissionStore`: per progress key `sent = { 'board|list': score }` and `unsent =
  { 'board|list': { k, o, day } }`), so a failed record its list can no longer beat (a tie, the maximum) is still offered; a landing's results that do not
  open their card go out quietly (`flushBatch`, `quiet`) when they are their own list's best (`lb = { m?, as? }`:
  `newListBest`, so an assisted landing under a better manual one still goes to the "Destekli" list), and a failed one
  keeps its payload — and a daily one its day — for "Sıralama" (offered when the stored best is already sent, or when
  it is that record — the stored one on a tie with more stars; a daily board with nothing to send for today offers an
  earlier day's failed result for that day, while the leaderboard takes the day: UTC yesterday … tomorrow, as
  `validate.mjs` checkDay). The lifetime best counts for its own list even when `lb` exists (an older tab raised it). Of two failed runs with the same
  score the one with more stars is kept; a failed run a confirmed one of its list beats or ties is not. A failure never
  clears another submission's confirmation. `bb` / `sb` keep the run's time (`sec`): the board's offer and that run's
  own result are one submission. The board record is the best one the board can take: a record without its aircraft
  gives way to a tie that has it, one outside the board's rules to a run inside them. A daily challenge's key is its run's day (`resultKey`: `r.day`, the day of the landing's
  first contact, `card.at`, so a touchdown at 23:59:59 rated after midnight counts for its own day); "Sıralama" reads
  the day once. A weekly pick is the week the run began in (`runStart`): a series counts for the week of its first
  touchdown (`r.startedAt`) — begun on Sunday and finished after Monday 00:00 it is Sunday's week's, never Monday's —
  else its end − its time; a week whose board no longer takes scores (`weekWritable`: the leaderboard writes a week
  within a day of it) gets no weekly POST, the run's own result stays. The first noted run of an unversioned board seeds `sb` from a stored completion at least as
  high.
- **Deploy order** (rules vs client): the leaderboard Lambda's rules (`build_rules.mjs` → `lambda/rules.json`) ship
  before the client or with it. The rules are strict: a client that submits to a board the live rules lack (a new
  `ff-<id>-v<n>`, a new challenge) gets `mission` and the result is lost from the board. Archived boards (a retuned
  challenge's old `ff-<id>`, e.g. ff-ist-kiz-kulesi, ff-ist-yarimada; retuned missions ist-kiz-kulesi, ist-yarimada,
  ist-heli-tur) stay readable; a tab still open on the old client submitting to them gets `archived` (accepted: the
  record stays local and goes to the new board only when flown there). The new rules are narrower than the live ones on
  some boards (e.g. ff-bridge scoreMin 0 → 1000, scoreMax 1981 → 1800): a stored completion outside them is not offered
  by the new client (`boardScoreRange`); an old client still open would get `score` for it (its record stays local).
  **Telemetry** (§11): `ffc` start / done / fail / cancel / drop and `ffp` for the panel. Gate runs, the
  climb, Alcatraz (after the hover) and emergencies send `start` first; the bridge and the landing entry are instant
  (`done` only). The climb's `start` is every take-off roll from a standstill on a runway. A flight reset ends a run
  without an event; a rejected take-off re-arms the climb without an event. "Görev olarak oyna" opens
  `?mission=<id>&from=ff` (keeping an explicit `telemetry` parameter), so the briefing reports `via=ff`.

### 12.2 Türkiye's missions (map `tr`)

The same runtime, card and markers as §12; the list is `src/missions/tr/catalog.js` (its header names every field a definition
may have), written by kind in `remember.js` (commemorative), `alert.js`, `combat.js`, `rescue.js` and `routes.js`. No board:
the ranking service does not know this map's missions.
- **Systems** (`src/missions/systems/<id>/`, interface in `systems/index.js`): what a mission needs beyond its objectives —
  `air` (other aircraft and their pilots, their light models in `assets/missions/air`), `combat` (the chase from behind, radar
  and lock warnings), `rescue` (fire, water, hoist, people), `show` (smoke figures, wing rock, on time), `snow`, `sound`
  (`assets/audio/missions`). A mission names the ones it uses; nothing of the others is fetched. Everything a system will draw
  is in the scene or compiled when `prepare()` resolves (no first draw in flight), and `update` allocates nothing.
- **Nobody fires**: no weapon flies in any mission. A round is won by staying behind the opponent for five seconds with him in
  the sight, and the warnings are the radar's search and lock.
- **Marks**: an aircraft wears the marks of its own air force only; an airliner has no real airline's name and no real
  registration. Real people, accidents and units are not used as characters.
- **Commemorative flights** (`tribute`): no score, stars, clock, failure, streak or invitation; one sentence with its date at
  the end. Every date, name and number has two sources in the change that brings it.
- **Assisted flight** is off until the player switches it on (then `assist` and `assistChosen` are stored) and banks 35° at most. A mission that cannot be flown with it says `manual: true` (the
  briefing tells the player; the setting stays). `tests/tr-mission-flight.mjs` flies a mission in Node with the real flight
  model; each mission is flown there with the assisted flight on, by a practised and by a clumsy pilot.
- **Stars**: the clumsy pilot finishes with one, now and then two; the practised one gets three.
