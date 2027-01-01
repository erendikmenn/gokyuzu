# Targets on the ground and at sea

Models to look at and places for them. No flight loads them yet: they are seen on `dev/targets.html` only.

| Part | File |
|---|---|
| Models | `src/targets/models/targets.glb`, built by `blender/targets/build.py` (`--renders` for pictures) |
| A target for a scene, whole or damaged | `src/targets/index.js` |
| Where they could stand on the World map | `src/targets/places.js` |
| Test | `tests/targets.test.mjs` |

A hangar, a radar with a dish that turns, a fuel depot, a truck, a fuel truck, a freighter and a target drone. They are made-up things of
common kinds and sizes: no real site, vehicle or ship, no marks, flags or numbers, no people. Each has a whole and a damaged model in
the same place and a coarse copy of both for afar.

## What they do not do

The caller says whether the whole or the damaged one is seen. Nothing in `src/targets/` or `src/weapons/fx/` finds out whether something
was reached, and neither knows of the other. The demo page shows them together from a script with set times.

## Places

Five groups on empty, level land (desert, steppe, salt flats) and five on the open sea. The test keeps each at least 500 km from the
holy places (`sacred: true` in `game-landmark-sites.js`), 100 km from landmarks and bridges, 50 km from towns (Natural Earth) and, where
the airport data is at hand, 30 km from airports. Natural Earth does not list villages or single farms.

`ground` and `rise` were read from the World map's relief pages (`relief42`, 1.2 km apart, steps of up to 20 m in high land), so they say
that the land is level, not how high each thing stands. A flight that draws them has to ask its terrain, and to ask
`src/maps/world/holy-places.js` before it shows a burst.

To do before a flight draws them: numbers of `tools/perf/` on a phone and a laptop, and the night's light on their material.
