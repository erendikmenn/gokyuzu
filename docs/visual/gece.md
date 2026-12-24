# Night look (gece) — design, costs, switches

Status: built (Fable design review applied). Branch `claude/gece-gorsel` from `claude/senaryolar-283407` 51ee063.
Research: side-session note `gece-arastirma.md` (sources, ICAO table, cost estimates).

## 1. Today (51ee063 = a079b0f + missions), defects

Screenshots: İstanbul, `&night=1`, 1600×900, high preset (capture.mjs poses `ist-ltfj-final-06l`, `-ck`,
`ist-free-bogaz-high`, `ist-bogaz-low`, `ist-free-15temmuz`, `ist-peninsula`, `ist-free-sultanahmet`, `ist-ltfj-apron`).
"Before" = 4006180 (pre-a079b0f) with `&sunEl=-10`.

Before a079b0f (4006180, `sunEl=-10`):
- B1 City windows never light (no setNight path): the city is a black mass; only landmark lamps.
- B2 Clouds glow grey-white on a black sky (lit by an ambient term that never goes dark).
- B3 Cockpit: everything black except the displays.
- B4 Airport lights at "half night" (moon/sun search), landmark lamps off.

After a079b0f (51ee063, `night=1`):
- A1 Sky pure black: no gradient, no stars, no moon, no light-pollution dome; the horizon disappears.
- A2 Sea pure black: no moon path, no reflection of the shore / bridge lights; the Boğaz reads as a hole.
- A3 Land outside the building tiles pure black: the city carpet stops a few km out; no street lights, no road pattern.
- A4 City windows: one cold near-white colour, hard per-cell hash; far away it turns into salt noise / sparkle
  (no LOD); far merged blocks (Levent) read as flat orange boxes; lit fraction too high and uniform.
- A5 Airport lights: every light has a ≥ 3.4 px radius at any distance (`uMinPx*2.1` at night, up to 12×): at 3 NM
  the taxiway blue + green sprites add up to cyan blobs; runway edges a solid white bar; no candela hierarchy
  (approach / edge / taxiway all similar).
- A6 Bridges: towers' red lights only; no lit cables (15 Temmuz and FSM have LED necklaces), deck lamps faint.
- A7 Cockpit interior lit like day (cockpit fill PointLight 2.5 + exposure ×1.43): grey plastic flat-lit while the
  outside is black.
- A8 Clouds: dark blotches on black, no underside city glow.
- A9 ACES at raised exposure: warm lights go yellow-white; aviation red goes orange.
- A10 A second directional light (moon) in every lit material: a cost on phones, where the shadow pass it was meant to
  pay for is already off (phone preset: `shadows: false`).

## 2. As built (one switch per part)

`?nightfx=0` = the a079b0f look; `?nightfx=-sky,-water` turns parts off; `?nightfx=sky,city` only those. Day: no part
runs; every night shader part sits behind a define with its own program cache key, so day programs, their uniforms
and their keys are unchanged. Night is fixed per page (mission flag / `?night=1`): the night programs compile at load
like the day ones. WebGPU (node path): the night shader parts are off there (its ports keep the a079b0f look).

| key | part | how (file) | phone cost |
|---|---|---|---|
| moon | light set | the SunLight *is* the moon at night (az 140°, el 35°, bluish, 3 % of the day sun), no second DirectionalLight (environment.js) | −1 light per lit fragment |
| tone | mapper | night-only NeutralToneMapping, exposure 1 (environment.js) | 0 |
| sky | dome + env | `SF_NIGHT_SKY`: no LUT fetch; zenith floor 0.003 + skyglow (1, .72, .38)·0.024·exp(−e/0.11) weighted toward the map's city centres; moon disk (r 0.0085 rad) lit by the real sun (phase), aureole; stars capped at 1.5 CSS px on high-DPR screens; ±0.5/255 dither; ~1800 stars as one Points draw; env map baked from the same shader without the disk (night_sky.js). No LUT re-render with altitude at night | sky px: fewer ops than the LUT path; +1 draw (stars) |
| clouds | cloud layer | `SF_CLOUD_NIGHT`: moon direction / colour, city glow on the bases (environment-clouds.js) | +3 ALU |
| city | windows | `CITY_NIGHT_WIN`: integer hash on a flat per-building seed; lit share 25-35 % per building; 70/20/10 warm/neutral/cool; brightness mix(0.25,1.6,h²); with distance the cells merge 2×2 per level (log2 of the cell's pixel size, two levels blended) keeping the lit share: ~1 px stable dots, no sparkle, no flat beige facade (city_material.js) | 2 × 3 hashes per city px |
| ground | terrain | `SF_NIGHT_LAND`: OSM night light map (tools/geo/night_lights.py: sodium streets with ~1-cell spill + 0.2 × building density in R, LED arterials without spill in G, sqrt, 2048², 31 m) → RG8 + mips (phone/tablet 1024²); lamp = smoothstep(0.12, 0.9, map), sodium (1, .62, .28) + LED × 0.5; emissive = (min(albedo, 0.20) + 0.06) × lamp × 0.25 on land (night_ground.js) | +1 fetch on terrain px; 11 MB (2.8 MB phone) |
| water | terrain water | `SF_NIGHT_WATER` (independent of the land part; the map loads for either): 2 blurred light-map fetches where the reflected ray passes lamp (12 m) / facade (45 m) height, × Fresnel × 0.5, each faded out by its mirror distance (400 / 900 m) (night_ground.js); the moon glitter comes from the moon light on the existing wave normals | +2 fetches on water px |
| apt | airport lights | `APT_NIGHT`: candela per type; E = cd/d² (log) sets radius (≥ 1.2 px, growing slowly with brightness) and alpha; main-beam cd at the low night step: runway edge 3000, centreline white 900 / red 300, TDZ 900, threshold 1500, approach white 3000 / red 900, flashers 6000, PAPI 3000, taxiway edge (blue) 8, taxiway centreline (green) 30; radius capped at 40 × the minimum (near floodlights); fixes Fable #2-6 (NaN below the camera, distance-scaled depth pull, flasher pulse, phone px floor, additive cyan clusters) (airports_lights.js) | ≤ before |
| bridge | landmark glow | Tower floods through LOD3 differ per bridge so the three read apart at night. 15 Temmuz is warm white and also picks up painted panels and face orientation. FSM is cool white. YSS is red. The height falloff follows the night factor. Red elsewhere is reserved for the blinking obstruction lights on the tower tops. 15 Temmuz has 1,760 white suspender LEDs. FSM has a violet/blue necklace and violet deck edge. YSS has red main cables and deck edges, with faint neutral stays. All three real bridges run programmable colour LEDs, so no single scheme is "correct". Distinguishability was chosen over one shared red (orchestrator decision, December 2026). | One shared point draw. Bridge lamps retain a 3.5 px minimum through 2.2 km and taper to 1 px with zero additive contribution at 10 km. Each far bridge uses two surface draws with the WebGL night bridge effect and one with the effect inactive. |
| cockpit | aircraft | warm flood (~3800 K) 0.7, baked panel emissive × 0.08 (main.js); the F-16 sets its own (`illuminateCockpit` in model.js): blue-green instrument flood 0x8fd0d2, 1.3 at full night; A320 landing SpotLight under the nose at night: from between the wing roots its cone lit the flight deck like day (a320neo/model.js) | 0 |
| cockpit lamps | F-4, NF-5, KAAN, F-35, F-22, 737, A320 | from the aircraft's manual, each light by itself: lettering lit from behind, dials lit from within, lamps under the glare shield and over the consoles, the glow of the display on the hand, the bounce of the panel. A term in the cockpit's own materials on night pages (src/aircraft/cockpit-night.js; what burns where, in which colour and from which source: `night.js` of the aircraft); the scene's PointLight is out then, it left a glint and a veil on the canopy. F-4: red. NF-5: white, a touch blue. KAAN, F-35, F-22: NVIS Green A (MIL-STD-3009). 737, A320: the lights of their operations manuals, incandescent | ≤ 0.1 ms at the medium setting |
| cockpit displays | UH-60, KAAN, F-35, F-22, 737, A320, F-4 | on night pages the moving maps use the relief palette `night` (nav.js: land and water dark, names and runways light) and sky and ground of the attitude displays are drawn darker (`nightVeil`, core.js), lines and figures as by day. Rule: no map brighter than the flight display beside it; an even field of one colour at most L 50 (of 255; the UH-60's flight display is as it was). By day every display draws exactly what it drew before | 0 |

Asset to publish with the next asset upload: `assets/ist/terrain/night_lights.png` + `.json` (1.9 MB; generated
locally with `GEO_REGION=ist python tools/geo/night_lights.py <turkey-latest.osm.pbf>`). Without it the ground and
water parts render nothing (a 1×1 black texture), the rest works. Contract, two levels:
- loader and release build (src/world-sf/night_pair.js): a square power-of-two image of 256..4096 px, equal to the
  sidecar's required `size`, and a `box` of 4 finite ordered bounds. The loader checks these on the decoded bitmap
  (the browser decodes any PNG it can) and keeps the black fallback otherwise.
- release build only (tools/deploy/night_pair_check.mjs, on the files as built into dist, regular files): the PNG is
  8-bit, non-interlaced, grey / grey+alpha / RGB / RGBA (indexed and interlaced are rejected), every chunk CRC and the
  IHDR methods are valid, the image data inflates to the right size with valid row filters (PLTE only as a suggested
  palette in RGB / RGBA: one, before the image data, 1..256 entries; no tRNS).
- loader, phones / tablets: the half-size copy is asked of the image decoder only for an opaque PNG (grey / RGB);
  RGBA / grey+alpha, a browser that ignores the option or one whose resize throws get a plain decode and the box filter. An error for a deploy,
  a warning for a local build.
Results (`globalThis.__gkNightGround`): 'loaded' (with the uploaded size); 'missing' when a file of the pair is not
there or does not parse (404 / 403, a 200 with bad JSON, a PNG the browser cannot decode); 'rejected' when the sidecar's
`box` / `size` are invalid, or the PNG header's size (read before decoding) or the decoded image does not match them; 'error' when the load threw past that (a network error, or reading
the decoded pixels back failed). `tools/deploy/check_dist.mjs` waits for it, on İstanbul only (--ist; night is offered
there alone, San Francisco ignores `&night=1`): 'loaded' as published, and 'missing' when the check itself answers both files
404 (both must be requested). © OpenStreetMap contributors (ODbL), already in NOTICE.

Budget: night phone frame ≤ day phone frame × 1.10 (same pose, same commit), measured on the Mac mini
(phone-cpu4 profile, `tools/perf/ab.mjs`, A = day, B = `&night=1`).

## 3. Review decisions (Fable)
1. Light map: a published asset (not git), RG8 / sqrt / mipmapped, 404 → black.
2. NeutralToneMapping on night pages only.
3. Moon = the SunLight; `ctx.sunDirection` stays the real sun (LUT, baked terrain shadows), `env.lightDirection` is the light's.
4. WebGPU: night parts off (a079b0f look) in this step.
5. Second review (3bf2273): ground contrast and gain, shore albedo cap, airport from the air, water fade, sky/moon/star/cockpit trims. The milky shore band at Sultanahmet came from the LED arterial's spill blur (not the water): G has no spill now.

## 4. Follow-ups (not in this branch)
- A320 landing SpotLight: the day position also puts the flight deck in its cone (hidden by the sun); moving it for
  day changes refshots, so it is night-only here.
- Night parts on the WebGPU node path (ports of SF_NIGHT_SKY, CITY_NIGHT_WIN, SF_NIGHT_LAND/WATER, APT_NIGHT).
- A real-phone GPU check of the night frame before sign-off (phone-cpu4 throttles the CPU only).

## Air and far cities (2026-12-22)

- `air`: the dome is a dark blue with the city's light low over the horizon, and the haze over far ground has the colour the dome ends in
  (`NIGHT_AIR` in `night_sky.js`; how much of it is city light follows the camera, `cityGlow`, and reaches the haze through the fog colour's
  blue, `carryGlow`: three turns fog colours into sRGB). The far sea used to end in a hard line.
  The haze is grey and grows with the square of its density: a blue one, even with distance, made the sea look lit from 6 km up.
  The environment map keeps the old dome, so on İstanbul aircraft and cockpits are lit as before. San Francisco and Türkiye have glow
  centres of their own now, in the environment map too: brighter near a city, darker far from one.
- `streets`: more light on the streets, and where a pixel covers more than a street (from about 2 km up) the light map is broken up into points of
  about two pixels, fixed to the ground. A plain mean was a flat mustard area. Phones: more light, no points.
- WebGL only, like the rest of the night.
