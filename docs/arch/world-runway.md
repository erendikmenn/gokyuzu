# WORLD local runway trial

The [WORLD chart](world.md) can pause its selected catalog leg for one A320neo exercise.
Start `node tools/serve.mjs 5825 --loopback` in a source checkout with the existing local
airport snapshot, aircraft GLB and Three.js decoders. Open the
[local chart](http://127.0.0.1:5825/src/maps/world/?map=world&experimental=1&catalog=1&runway=1&telemetry=0).
Append `&fdm=wasm` for the prebuilt local Rust model. The default model for this trial is JS.

1. Open **Meydan seç**. Search and select two fields, e.g. LTFM and KJFK, then **Rotayı uç**.
   **3B pist denemesi** appears below the flight controls only for a confirmed catalog pair.
   Either endpoint offers both starts. A disabled pair of buttons has a reason. Try EGLC or LTFD.
2. **Kalkış** starts 55 m past the first end. Use **0** for full power. At the Vr prompt hold **S**
   until the climb begins, then release. **W** lowers the nose, **A/D** bank, **Q/E** steer,
   **X/Z** change power and **B** holds the brakes. The takeoff exercise ends on a climb
   to 35 m above runway elevation after the model reports liftoff.
3. **Son yaklaşma** starts 1,800 m before the threshold with gear down, FULL flaps, approach
   trim and the model's autopilot on. Its standard 3° path aims 300 m past the threshold.
   Watch flare, contact, spoilers and autobraking or use **O** to take control.
   The trial requires an on-runway touchdown and a stop below 0.25 m/s. The FDM reports
   hard landings. Loaded wheels outside the pavement end the exercise.
4. **C** switches between chase and gear cameras. **P** pauses, **R** or **Yeniden dene**
   resets the same trial. **Haritaya dön** or Escape restores the selected chart, progress,
   zoom and pause state. The chart clock and its speed multiplier never drive the FDM.

## Geometry and limits

The picker hands over its two validated OurAirports records. No second route, external lookup,
map registration, menu change, save or global terrain is involved. The local game check requires
a land airport, two recorded ends, known width, reported length, designators, verified pavement,
a usable height and a passing `runwaySuitability` result. Estimated or unlocated ends never qualify.
The model flies the first direction of the directory's best qualifying strip. The A350-900 span
of 64.75 m triggers the directory's width warning at all five test fields. This trial keeps
the conservative game rule and offers only the A320neo.

The WGS84 tangent frame at the first end supplies east X and south Z in metres. The second
projected end determines the horizontal length and true heading. No magnetic designator is
used for orientation. The FDM uses MSL Y independently of ellipsoid height. A reported
strip `elevationM` takes precedence over the field value. The current snapshot only carries
field elevation. Both ends use that level. Recorded ends stand in for thresholds, without
displacements, real slopes, surveyed approach paths or obstacle data. Unsuitable for navigation.

The patch extends 100 m either side and 300 m beyond each end. Outside it the FDM receives a
finite sample 1,000 m lower, and descent to field level ends the trial before contact. The HUD
shows wheel clearance relative to runway level. The exercise also ends outside a 450 m lateral
corridor or the longitudinal interval from 2,100 m before the threshold to 300 m beyond the far end.
There is no physical transition to cruise, surrounding terrain, airport scenery or taxi network.

## Resources and local verification · 27 December 2026

Only a start button loads the renderer and flight code. The rig supplies its three contact
positions, checked against the spec within 2 cm. The same flight visual state drives strut
compression and wheel rotation. A 60 Hz host steps at most 100 ms per animation frame.
Two textured planes and one instanced light mesh make the strip. One worker per decoder is
released after loading. The drawing buffer is capped at 1600 × 900 or 720 × 480 on slower
devices and sustained slow frames. One shadow map follows the aircraft, refreshing on attitude
changes or every 0.4 simulated seconds. Pausing or ending stops the 3D animation loop.
Closing releases the model, WebGL objects, context, handlers and pending animation frame.

```sh
node tests/world-runway.test.mjs --snapshot
node tests/world-runway-surface.test.mjs
node tests/world-runway-fdm.test.mjs --snapshot
GK_FDM=wasm node tests/world-runway-fdm.test.mjs --snapshot
node tests/world-runway.mjs           # with the loopback server
node tests/world-runway.mjs --full    # also fly through liftoff and rollout
```

Without `--snapshot` the Node suites use synthetic cases including missing data, a date-line
crossing, runway excursion and aborted approach. The local snapshot runs use the GLB contact
nodes. Both models passed takeoff and autopilot landing at LTFM 17R, KJFK 04R, RJTT 16L,
YSSY 16R and LTCG 11. In these still-air runs touchdown was 459–461 m down the runway and
the stop was 1,292–1,301 m down the runway. These are game measurements.

Headless system Chrome used a fresh muted profile with external requests blocked. The browser
exercise covered JS liftoff at LTFM and WASM touchdown, braking and stop at YSSY. After initial
measurement the test can advance the browser frame timestamp by an extra 100 ms per frame.
The final short smoke after shadow caching also checked brakes, pause, retry, manual control,
a narrow viewport and return to the same chart position.

At LTFM, JS, chase camera, stationary aircraft, 1100 × 740 viewport, 720 × 396 drawing buffer,
ANGLE Metal on Apple M4, the 30 native frames after 18 warm-up frames issued 151–219 WebGL draws
including shadows, mean 162.6. Frame intervals were 99.9 ms median and 116.7 ms p95. These are
short headless requestAnimationFrame samples, including host scheduling. Frame pacing on this
run was slow even at the reduced resolution. No GPU-only timing or desktop frame rate is inferred.
