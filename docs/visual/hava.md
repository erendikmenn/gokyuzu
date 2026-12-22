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
| `cloud-ground.js` | shade on the terrain and on the aircraft |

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
