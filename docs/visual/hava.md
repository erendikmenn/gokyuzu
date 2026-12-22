# Hava: volumetric clouds

`?hava=parcali|kapali|yagmur|firtina` (and `&tohum=<seed>`), desktops with a real card on the presets high and ultra, WebGL only
(`src/world-sf/clouds-gate.js`). Without it nothing of this is loaded and a frame is byte for byte what it was. `?hava=levha` is a flat
test sheet for the drawing order and the depth, nothing else. The preset can change in flight (the settings, or the guard of the graphics memory):
below high the clouds go off, the ground is dry and the sun full again, and what they hold on the card is given back; high and ultra switch the
number of rays.

## The parts

| File | What it does |
|---|---|
| `clouds-gate.js` | who gets clouds; in the main bundle, 1 KB |
| `clouds.js` | puts the parts together, one frame's work, mountains near the camera |
| `cloud-stage.js` | where in the frame the clouds are drawn, and what is in front of them |
| `cloud-field.js` | the weather as a seeded list of clouds; no three.js, only `+ - * / sqrt` and an integer hash, for its Rust twin |
| `cloud-noise.js` | two 128³ noise volumes, made on the card at the start |
| `cloud-volume.js` | the list as three nested volumes around the camera, the light in them, and the shade map for the ground |
| `cloud-march.js` | the picture: rays, history, composite |
| `cloud-land.js` | how far away the ground is: the terrain alone, small, for the frames that need it |
| `cloud-behind.js` | smoke, flares and a tanker's glass behind a cloud |
| `cloud-air.js` | the game's own haze and tone mapping for the composite |
| `cloud-ground.js` | shade on the terrain, on what stands on it and on the aircraft, wet land, wet runways and the lamps mirrored in them |
| `cloud-sheet.js` | the flat test sheet (`levha`) |
| `cloud-sky.js` | a grey twin of the game's environment map, in place while the eye is under a closed sheet |
| `cloud-rain-map.js`, `cloud-rain.js` | where it rains as a map around the camera, and the veils one sees of it from afar |
| `lightning.js` | when and where lightning strikes, when its thunder is heard, the path of a channel; pure and seeded |
| `cloud-storm.js` | what that light does to clouds, rain, land and aircraft; draws the channel |
| `rain-near.js` | drops, snow and ice crystals that fly past the eye |
| `rain-glass.js` | water and rime on the cockpit's panes |
| `weather-sound.js` | thunder, rain and snow; asks only for files that stand in `assets/audio/manifest.json`, silent until then |

## Where in the frame

The canvas has 4x MSAA and a logarithmic depth. The clouds are worked out before the frame, and one triangle blends them straight on the canvas. It
writes the clouds' own distance as its depth, so the ground, the wings and the HUD cut them sample by sample, with the canvas's own anti-aliasing.

That is exact as long as no ground reaches up to a cloud. Where ground within 18 km stands higher than a cloud's underside (`createPeaks`, a few
blocks looked at per frame) or it rains, the rays have to know where the ground ends them: `cloud-land.js` draws the terrain's own tiles at half the
size, depth only, before the clouds. At a ridge the farthest of the places around a ray counts; the frame's depth test makes the edge. (The first
version drew the frame into a target, read its depth in the middle and copied it back: 4 ms on an M4 and 100 MB, for the same picture.)

Order of the see-through things: sky, (ground lights), clouds, (ground lights), the aircraft's glass and HUD. The ground's lights are over the
clouds only while the camera is lower than every cloud. Smoke, flares and a tanker's glass are drawn last and write no depth, so each of their pixels
looks up the cloud's distance there and how much it lets through.

## Shape

A cloud is a handful of ellipsoids ("puffs") with a flat underside. The volumes hold the distance to the nearest body, not a density: a ray
crosses clear air in long steps. The rounded lobes of a cumulus are the distance to scattered points (Worley noise) cut into that distance,
four octaves of it; an octave finer than a pixel is left out, so nothing glitters far away. Ice (`wisp`) is cut by noise drawn out along the wind,
and it is thirty times thinner and fades with its thickness: an anvil is closed over the trunk, frays into the wind and ends in streaks.

Airports and towns keep 14 km without low clouds. A sheet that rains has no hole over them, but lies at least 750 m over the highest airport of the map
(`CEILING`): there is room for a circuit under it. That is to the body of the sheet; its lobes hang up to 130 m lower, so 620 m are free.
Single low clouds rise with the country: over Erzurum, Kars or Van (1,700 m and more) the bases of a plain would lie on the grass. How high the country is
comes from the airports' heights in the map's `runways.json`: from 1,000 m on (`HIGHLAND`) 1.5 of the rest is added, since airports lie in the valleys,
the same 70 km around them and less and less out to 220 km. A new map with high ground and no `elevation` at its airports has clouds on its hills.

Nothing in the field moves. So a voxel is worked out once, the volumes wrap around, and in flight only the strips entering at the far edge are filled,
a few slices per frame. The world is flat and the sky is not: a point's altitude along a ray gets `t² (1 - dir.y²) / 2R`, so far clouds sink below the horizon.

## Light

The sun's or the moon's light with three orders of scattering (less forward and less shaded each time), marched through the lobes nearby and read from
the light volume further away; sky from above and the ground's light from below, each with its own share of what is open. The lit side is white because
a camera set for daylight shows it white: the light is balanced to a sun 30 degrees up, and warms only as the sun sinks.

The scene has one sun. While a frame is drawn it is as strong as it is at the own aircraft (`sunAt`); the terrain, houses, trees, airports and ships take
that back in their shaders and put the shade of their own place there (`shadeGround`, `shadeStanding`); so do the land beyond the tiles and San
Francisco's fog bank. The sun is a three `SunLight`, which has a loop of its own in `lights_fragment_begin`: the shade stands after that one and after the
directional lights' one. Layers are found by their names (`STANDING`): a new one that stands on the ground must be added there. Under a cloud the sun's
mirror image goes too (`sfCloudBeam`): no glint of a sun nobody sees. Between the frames the sun has the strength of the day, dark under a closed sheet:
the airports read it to switch their lights on.

At night the game's air takes blue away and puts nothing in its place until far out. Clouds in moonlight would turn mustard half way to the horizon, so
they fade evenly (`cloudAirGLSL(night)`); the glow of the streets is on the undersides over the towns only.

## Without grain or ghosts

One ray for every 2 x 2 pixels on ultra and 3 x 3 on high, at a place that changes over 16 frames. The history is read where the cloud was a frame
ago (its own distance is known), and clamped to what the neighbours show now. Where nothing is to be seen but the pattern of the steps (in the fog, on a
dark side) the mean of 3 x 3 rays is taken. That leaves a fine hatching of one or two of 255 steps inside a cloud, no more.

What makes a far cloud cheap spoils a near one. Where a pixel sees more than 4 to 9 m (from 3 to 6 km on, `coarse` in the march) a ray takes longer steps, looks
less often towards the light and asks for a flash's light every other step; there the picture moves less than its own noise. Nearer it takes half of
the distance to the skin per step: the lobes make that distance too long, and a ray that jumps over a lobe's edge leaves a dark scratch.

## Rain

`rainAt(x, z)` of the seeded field says how hard it rains out of the cloud over a place; `fallAt(x, y, z)` the same for a point in the air, where the
rain has drifted 0.75 m for every metre it fell (`SLANT`). Everything reads these two: the map (192 x 192 places over 96 km, a few rows per frame), the
veils, the wet ground, the drops at the eye, and the physics later.

- **Veil**: 44 steps on a quarter of the frame's width and height, shifted by a 4 x 4 pattern and smoothed once, in strands with gaps between them. It ends
  at the ground, carries the light of the storm and, with the sun behind the eye, a rainbow. Two triangles lay it down, the part behind a ridge first:
  one alone leaves a pale rim there.
- **Wet ground**: land gets darker and smoother, runways get puddles and long reflections of their lamps.
- **At the eye**: 2,600 streaks in a box of 46 m that wraps around; a streak is the path of 1/70 s. From 2,100 to 2,800 m rain turns to snow: above
  that there is no liquid water, only flakes, crystals and rime on the glass.
- **Glass**: no copy of the frame. A drop is a small lens that shows the sky at its foot and the ground at its top. Three sizes in patches, water that has
  run together and leaves a beaded track, down the sides at rest and back over the canopy at speed; less of it where one looks to land.
  Panes are found by the names of their materials (`PANES`): a new aircraft that uses another name stays dry until it is added there.

## Lightning

A discharge has one to three strokes, and more than a second lies between its last one and the first of the next, so **no second holds more than three
flashes** (WCAG 2.3.1;
`tests/lightning.test.mjs` counts them over ten minutes of several storms). With `prefers-reduced-motion` each is one weak glow of 2.2 s without a channel. The light at a point is
capped (`BRIGHTEST`): at 0.85 for an eye outside, where the storm is a part of the picture, and at 0.2 inside the cloud, where it is all of it. The brightest
flash at night, 400 m from an eye in the storm, takes the picture to 0.16 of white (it was 0.41).

In a cloud the light is shaded by what lies between it and the point: four samples towards the discharge, the nearest with the lobes. Without that a lit storm is a
flat wall. No storm is equally thick everywhere, so the glow from within shows in windows, as on photographs. The samples are only taken while something shines.
The channel is drawn over clouds and rain, as bars with a glow round them, and asks the clouds' own picture what stands before it. It begins 900 m inside
the cloud and ends on the ground under its foot; every branch begins on another, and the two arms under the cloud leave the channel at different heights and never climb back into it.

Thunder follows at 340 m/s and is heard up to 22 km, one of three recordings by the seed, fetched when the flash is seen. The weather's sounds go into the
game's own mix (`audio.input`), before its limiter. A clap's body is lifted by a compressor of its own and its gain follows the aircraft's loudness: over a
cruising UH-60's cockpit a near one stands 11 dB out, over an F-16's 11 dB, and the output never passes -0.7 dBFS.

## The air (not wired in yet)

`src/flight/weather-field.js` and its bit-exact twin `rust/gokyuzu-fdm/src/weather_field.rs` (with `cloud_field.rs`) answer for any place: the air's
velocity with its gusts, how strong the gusts are, how deep in a cloud, rain, snow, ice, and how wet the ground is. They read the list the picture is
made of, puff by puff, so the shaking begins where the cloud does. No flight model asks them yet.

- Rising air: small clouds 2-7 m/s, towers 5-13, storms 14-22, over an edge of 100 to 250 m. Falling air in a storm's rain 7-13 m/s, which spreads out
  over the ground. Nothing blows through the ground.
- Gusts are smooth noise in space (eddies of 420, 150 and 55 m), without state or time: the same seed is the same flight, and a wing tip that is asked for
  its own place feels another gust than the tail.
- Rough air reaches 20 NM around a storm. Airports keep their 14 km without low clouds and get a light chop at most.
- `gripOf(wet)`: landing distance x 1.32 on a wet runway, x 1.74 with standing water.

One file, `rust/gokyuzu-fdm/tests/weather_field.txt`, holds the sums over 12,000 places for each of ten weathers; the JS test and the Rust test both
check against it.
