# Hava: volumetric clouds

`?hava=parcali|kapali|yagmur|firtina` (and `&tohum=<seed>`), desktops with a real card on the presets high and ultra, WebGL only
(`src/world-sf/clouds-gate.js`). Without it nothing of this is loaded and a frame is byte for byte what it was. `?hava=levha` is a flat
test sheet for the drawing order and the depth, nothing else.

## The parts

| File | What it does |
|---|---|
| `clouds-gate.js` | who gets clouds; in the main bundle, 1 KB |
| `clouds.js` | puts the parts together, one frame's work, mountains near the camera |
| `cloud-stage.js` | where in the frame the clouds are drawn, and what is in front of them |
| `cloud-field.js` | the weather as a seeded list of clouds; no three.js, only `+ - * / sqrt` and an integer hash, for a Rust twin later |
| `cloud-noise.js` | two 128³ noise volumes, made on the card at the start |
| `cloud-volume.js` | the list as three nested volumes around the camera, the light in them, and the shade map for the ground |
| `cloud-march.js` | the picture: rays, history, composite |
| `cloud-air.js` | the game's own haze and tone mapping for the composite |
| `cloud-ground.js` | shade on the terrain and on the aircraft, wet land, wet runways and the lamps mirrored in them |
| `cloud-sheet.js` | how much light a sheet of cloud lets through |
| `cloud-sky.js` | a grey twin of the game's environment map, in place while the eye is under a closed sheet |
| `cloud-rain-map.js`, `cloud-rain.js` | where it rains as a map around the camera, and the veils one sees of it from afar |
| `lightning.js` | when and where lightning strikes, when its thunder is heard, the path of a channel; pure and seeded |
| `cloud-storm.js` | what that light does to clouds, rain, land and aircraft; draws the channel |
| `rain-near.js` | drops, snow and ice crystals that fly past the eye |
| `rain-glass.js` | water and rime on the cockpit's panes |
| `weather-sound.js` | thunder, rain and snow; asks only for files that stand in `assets/audio/manifest.json`, silent until then |

## Where in the frame

The canvas has 4x MSAA and a logarithmic depth. Two ways, chosen per frame:

- **Before the frame** (nearly always): the clouds are worked out first, and one triangle blends them straight on the canvas. It writes the
  clouds' own distance as its depth, so the ground, the wings and the HUD cut them sample by sample, with the canvas's own anti-aliasing.
- **In the middle of the frame**: only when ground within 18 km stands higher than a cloud's underside (`createPeaks`). Then the scene goes
  to a target, its depth is resolved after the opaque things, the rays end at the ground, and the result is copied to the canvas. This is what
  makes a peak sink softly into a cloud. It costs about 4.5 ms at 1920x1080 on an M4, which is why it is the exception.

Order of the see-through things: sky, (ground lights), clouds, (ground lights), the aircraft's glass and HUD. The ground's lights are over the
clouds only while the camera is lower than every cloud.

## Shape

A cloud is a handful of ellipsoids ("puffs") with a flat underside. The volumes hold the distance to the nearest body, not a density: a ray
crosses clear air in long steps. The rounded lobes of a cumulus are the distance to scattered points (Worley noise) cut into that distance,
four octaves of it; an octave finer than a pixel is left out, so nothing glitters far away. Ice (`wisp`) is cut by noise drawn out along the wind.
Nothing in the field moves. So a voxel is worked out once, the volumes wrap around, and in flight only the strips entering at the far edge are filled,
a few slices per frame. The world is flat and the sky is not: a point's altitude along a ray gets `t² (1 - dir.y²) / 2R`, so far clouds sink below the horizon.

## Light

The sun's or the moon's light with three orders of scattering (less forward and less shaded each time), marched through the lobes nearby and read from
the light volume further away; sky from above and the ground's light from below, each with its own share of what is open. The lit side is white because
a camera set for daylight shows it white: the light is balanced to a sun 30 degrees up, and warms only as the sun sinks.

## Without grain or ghosts

One ray for every 2 x 2 pixels on ultra and 3 x 3 on high, at a place that changes over 16 frames. The history is read where the cloud was a frame
ago (its own distance is known), and clamped to what the neighbours show now.

## Rain

`rainAt(x, z)` of the seeded field says how hard it rains out of the cloud over a place; `fallAt(x, y, z)` the same for a point in the air, where the
rain has drifted 0.75 m for every metre it fell (`SLANT`). Everything reads these two: the map (192 x 192 places over 96 km, a few rows per frame), the
veils, the wet ground, the drops at the eye, and the physics later.

- **Veil**: 40 steps on a quarter of the frame's width and height, each reading the map as coarse as the step is long. It ends at the ground, carries the
  light of the storm and, with the sun behind the eye, a rainbow.
- **Wet ground**: land gets darker and smoother, runways get puddles and long reflections of their lamps.
- **At the eye**: 2,600 streaks in a box of 46 m that wraps around; a streak is the path of 1/70 s. From 2,100 to 2,800 m rain turns to snow: above
  that there is no liquid water, only flakes, crystals and rime on the glass.
- **Glass**: no copy of the frame. A drop is a small lens that shows the sky at its foot and the ground at its top. Three sizes in patches, water that has
  run together and leaves a beaded track, down the sides at rest and back over the canopy at speed; less of it where one looks to land.
  Panes are found by the names of their materials (`PANES`): a new aircraft that uses another name stays dry until it is added there.

## Lightning

A discharge has one to three strokes and at least 1.15 s without light after it, so **no second holds more than three flashes** (WCAG 2.3.1;
`tests/lightning.test.mjs` counts them over ten minutes of several storms). With `prefers-reduced-motion` each is one weak glow of 2.2 s without a channel. The light at a point is
capped, and lower the nearer the discharge is to the eye, so the picture never turns white.

In a cloud the light is shaded by what lies between it and the point: four samples towards the discharge, two of them with the lobes. Without that a lit storm is a
flat wall. No storm is equally thick everywhere, so the glow from within shows in windows, as on photographs. The samples are only taken while something shines.
The channel is drawn over clouds and rain, as bars with a glow round them, and asks the clouds' own picture what stands before it.
Thunder follows at 340 m/s and is heard up to 22 km.

## The air (not wired in yet)

`src/flight/weather-field.js` and its bit-exact twin `rust/gokyuzu-fdm/src/weather_field.rs` (with `cloud_field.rs`) answer for any place: the air's
velocity with its gusts, how strong the gusts are, how deep in a cloud, rain, snow, ice, and how wet the ground is. They read the list the picture is
made of, puff by puff, so the shaking begins where the cloud does. No flight model asks them yet.

- Rising air: small clouds 2-7 m/s, towers 5-13, storms 14-22, over an edge of 100 to 250 m. Falling air in a storm's rain 7-13 m/s, which spreads out
  over the ground. Nothing blows through the ground.
- Gusts are smooth noise in space (eddies of 420, 150 and 55 m), without state or time: the same seed is the same flight, and a wing tip that is asked for
  its own place feels another gust than the tail.
- Rough air reaches 20 NM around a storm. Airports keep their 14 km without low cloud and get a light chop at most.
- `gripOf(wet)`: landing distance x 1.32 on a wet runway, x 1.74 with standing water.

One file, `rust/gokyuzu-fdm/tests/weather_field.txt`, holds the sums over 12,000 places for each of eight weathers; the JS test and the Rust test both
check against it.
