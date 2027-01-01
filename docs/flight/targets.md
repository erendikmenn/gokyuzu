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

Three groups on empty, level land in the middle of the Sahara and five on the open sea. They were chosen by hand with public maps: no
village, road, base, test range, sacred or memorial site, nature reserve, pipe or ferry line was found near them. The test checks what the
data in the repository can show:

| At least | From | List |
|---|---|---|
| 500 km | Mecca, Medina and the other sites with `sacred: true` | `src/maps/world/game-landmark-sites.js` |
| 200 km | other holy and memorial places of many faiths | `HOLY` in the test: well-known ones, not all there are |
| 100 km | landmarks with a model of their own | `game-landmark-sites.js` |
| 50 km | towns | Natural Earth: no villages, and some small towns are missing |
| 30 km | airports | only where the airport data is at hand (not in CI) |

`ground` and `rise` were read by hand from the World map's relief pages (`relief42`: 1.2 km apart; its steps grow with height, 12 to 15 m
here), and that the sea places are sea is known from charts: the test does not check either. They say that the land is level, not how high
each thing stands. A flight that draws them has to ask its terrain, and to ask `src/maps/world/holy-places.js` before it shows a burst.

To do before a flight draws them: numbers of `tools/perf/` on a phone and a laptop, and the night's light on their material. The models
are published with the rest of `src/`, but nobody loads them until then.
