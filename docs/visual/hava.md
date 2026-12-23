# Hava: volumetric clouds

`?hava=parcali|kapali|yagmur|firtina` (and `&tohum=<seed>`), desktops with a real card on the presets high and ultra, WebGL only
(`src/world-sf/clouds-gate.js`). Without it nothing of the picture is loaded and a frame is byte for byte what it was (the flight models carry
the 7 kB that answer for the air, unasked). `?hava=levha` is a flat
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

## The air

A free flight with `?hava=` flies through the air of the clouds it shows. `clouds.js` hands the flight the same kind, seed and clear places the picture was
made of (`view.setWeather({ clouds })`, one line in `main.js` when an aircraft is set up); `src/flight/weather-field.js` answers from them for any place, and
the three flight models ask it through `src/flight/weather.js`: aeroplanes, the helicopter, and the Rust/WASM core with its bit-exact twins
(`weather_field.rs`, `cloud_field.rs`, `weather.rs`), in the page or in its worker. So one is shaken where one sees the cloud. How much of that air there
is goes with it as `share`, 0 to 1 (`clouds-air.js`): a change takes three seconds, up or down, never a jolt. When a preset hides the clouds it is 0.

Missions and duels stay calm: a score never depends on it. Without the address no sum in a flight is different, not by a bit
(`tests/weather-off.test.mjs` holds sums taken before the models knew the clouds).

### What is in it

| | figures here | source |
|---|---|---|
| Gusts | four sizes of eddies (420, 160, 60, 23 m) whose shares fall off with size^(-5/3): one figure, the eddy dissipation rate, describes them from 20 to 320 m. They drift with the wind at 8 m/s | Kolmogorov's law |
| Small heaps | EDR 0.16-0.28: light to moderate | ICAO Annex 3 (Amendment 79), for a medium transport: light from 0.10, moderate from 0.20, severe from 0.45 m^(2/3)/s [1] |
| Towers | EDR 0.28-0.42: moderate | [1] |
| Storms | EDR 0.53-0.67: severe; a chop for 20 NM around, light to moderate at the storm's side (EDR to 0.2) and more under the anvil | [1]; FAA AIM 7-1-26: "severe turbulence can be expected up to 20 miles from severe thunderstorms" [2] |
| Rising air | heaps 2-7 m/s, towers 5-13, storms 14-22 (times 0.8 to 1.15 from place to place), over an edge of 100 to 250 m. It stands where the trunk of the cloud stands | storms: 26 m/s measured in a severe one (Sinclair 1973, in [3]); the others are estimates |
| Falling air | in a storm's rain, downwind of the rising air with half a kilometre and more between them, 7-13 m/s, 2 m/s in the heaviest rain by itself; it spreads over the ground | an estimate; the AIM names 6,000 ft/min (30 m/s) as the most in a microburst [2] |
| Microburst | one where the densest rain of a storm or a high raining tower meets the ground: 39 to 62 kt from head wind to tail wind in a storm, 19 to 31 kt under a tower, strongest 60 m up and 600 to 1,100 m from its middle. Air is not lost in it: what sinks is what flows out | FAA AC 00-54: 45 kt on the mean, almost 100 at the most [4]; AIM: "within a few hundred feet of the ground" [2]; a closed formula after the idea of Oseguera and Bowles, NASA TM-100632 [5], with a shape of its own that needs no exponential |
| Wet ground | the tyres hold 1 / 1.32 on a wet runway, 1 / 1.74 in standing water | FAA AC 91-79B, table 3-1, jets with reverse: 2.2 and 2.9 against 1.67 on a dry one [6] |
| Ice | four minutes in the wettest cloud between 0 and -20 °C for the full load, which is a drag coefficient of 0.004; it melts in one minute lower down | an estimate, kept small on purpose: engines, sensors and lift are left alone |

Strong air outside of every cloud and of the rain (over 3 m/s up or down, or EDR over 0.18) is a small part of it: 3 to 16 % round heaps, 1 to 5 % round towers,
0 to 9 % round storms, by the height one looks at. The AIM has the draughts of a storm reach out of the cloud as well [2].

Nothing blows through the ground. Over low country nothing at 4,000 m and higher depends on how high the ground is drawn (a page and its worker get the terrain at
different moments); over mountains the draughts still fade within the last 450 m above it, the chop round a storm within 1,200 m.

Airports keep their 14 km without low clouds. On the last 5 NM of a final approach the head wind changes by 8 kt at most, the air sinks with 3 m/s at most and
it is hardly rough (EDR under 0.1): every runway end of the three maps, 4 to 25 seeds. Further out there are microbursts: up to 27 kt between 5 and 10 NM, up to
nearly 60 kt between 10 and 15 NM, where an approach begins.

### How an aircraft takes it

The air is read 20 times a second where the aircraft will be, and it feels the mean over its own size, 0.5 x span + 3 x chord (the lift follows a gust within
some three chords: Küssner). How the rising air changes from one wing tip to the other, and from nose to tail, rolls and pitches it as a rate of its own would
(MIL-F-8785C: p and q gusts); on the helicopter it tilts the rotor disc. The same air through the same clouds of `firtina`, seed 1, on the autopilot:

| | tower, g | storm, g | knocks a second (tower / storm) | jerk, g/s | roll rate in a storm, rms |
|---|---|---|---|---|---|
| A320neo, 280 kt | 0.1 .. 1.8 | -0.4 .. 2.6 | 0.26 / 0.35 | 0.6 / 0.9 | 2.6 °/s |
| B737, 280 kt | 0.2 .. 1.8 | -0.4 .. 2.5 | 0.26 / 0.34 | 0.6 / 0.9 | 3.0 °/s |
| F-16, 400 kt | 0.0 .. 1.8 | -0.2 .. 2.4 | 0.72 / 0.93 | 1.3 / 2.0 | 1.9 °/s |
| F-22, 400 kt | -0.3 .. 2.0 | -0.6 .. 2.9 | 0.67 / 0.80 | 1.4 / 2.2 | 2.2 °/s |
| F-4E, 400 kt | -0.1 .. 2.0 | -0.9 .. 2.9 | 0.51 / 0.69 | 1.2 / 1.8 | 1.9 °/s |
| UH-60, 120 kt | -0.2 .. 1.6 | 0.0 .. 1.9 | 0.31 / 0.30 | 0.5 / 0.5 | 3.8 °/s |

An airliner is moved slowly and rolls more, a fighter is knocked two to three times as often and twice as hard.

The A320's "SPEED SPEED SPEED" has to last for 2 s in this air: in rain a stable approach was called out for single gusts. A true loss of speed is still
called after 3 s.

The autopilot's laws for wind are on, and three things in it know of this air. Its estimate of the airspeed counts the climb through the air and not over the
ground: held level in sinking air it had taken the aircraft for one in a dive and closed the throttle, and the fighters stalled in every second microburst. A
fighter near its slowest speed flies faster by half of the wind and the gusts, 20 kt at most. And one gust that stalls the wing does not switch it off: 3 s of
a stall do. 192 crossings of microbursts at approach speed (eight types), 816 flights through storms and towers, and 136 approaches: it never let go, and no
aircraft hit the ground. A B737 in the clean configuration at 210 kt has its stick shaker for a second or two in most storms, and a UH-60 at 120 kt its blade
stall warning; the UH-60 is carried up or down by up to 370 m at 60 kt under a storm's rising air. That is what storms are flown around for.

Beside a tanker (within 1,200 m) about a seventh of the air is left (`share` 0.15). The tanker flies in still air and holds its track; with all of the air on the receiver alone
63 of 128 joins through storms lost the boom, next to every one with its contact in the core, and one ended in the boom. With the seventh none of the same 128
did, nor touched it; `tests/weather-refuel.test.mjs` flies 18 of them. A tanker that lands or is parked at its base changes nothing. Real crews would fly around the storm; a player who called the tanker did not choose its track.

### What it costs

Processor instructions of a physics step of 1/60 s in thousands, once the code is warm (Mac mini, Node 25; the seconds of a loaded machine say less). The clouds'
own part is their code alone, run along the path of a real flight; the whole step has the older laws of the wind in it as well (1 to 5 %) and a rotor that works
harder in moving air:

| | step without weather | the clouds' own part, JS: parcali / yagmur / firtina | whole step, WASM: parcali / yagmur / firtina |
|---|---|---|---|
| F-16 | 134 k JS, 103 k WASM | 2.4 / 1.8 / 3.2 % | +4.8 / +2.1 / +3.8 % |
| A320neo | 162 k JS, 138 k WASM | 1.9 / 1.5 / 2.5 % | +3.1 / +1.8 / +4.0 % |
| UH-60 | 49 k JS, 53 k WASM | 2.9 / 5.2 / 5.3 % | +5.3 / +4.5 / +4.6 % |

The whole step in JS cannot be told closer than some 10 % with this method: the compiler lays the code out differently from run to run (the UH-60: +10 to +14 %).
The aim of 3 % is met by the clouds' own part on the aeroplanes, about, and not by the whole step.

In the frames of a real page, where the step runs once and finds its memory cold, the F-16's JS step went from 13 to 15 µs in a storm: 0.013 % of the frame.
Cheap because a storm's hundreds of puffs lie in a row and only those within 200 m are looked at, a storm far off is asked for its rough ring alone, and one hash
serves three gusts.

### What is not in it

A strike of lightning on the aircraft, hail, ice in engines or pitot tubes, damage from load factor, a gust front ahead of the storm, the clouds' air on the tanker.

[1] ICAO METP-WG/MOG-7 SN/35, "Revised EDR values", 2018. [2] FAA Aeronautical Information Manual, chapter 7 section 1 (Microbursts; Thunderstorms).
[3] NOAA repository 17638. [4] FAA AC 00-54, "Pilot Windshear Guide", 1988 (now in the Aviation Weather Handbook). [5] R. M. Oseguera, R. L. Bowles, "A simple,
analytic 3-dimensional downburst model based on boundary layer stagnation flow", 1988. [6] FAA AC 91-79B, 2023.

One file, `rust/gokyuzu-fdm/tests/weather_field.txt`, holds the sums over 12,000 places for each of eleven weathers; the JS test and the Rust test both check
against it. `tests/weather-flight.test.mjs` flies.
