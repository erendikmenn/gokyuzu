# Targets on the ground and at sea

Models to look at and places for them. No flight loads them yet: they are seen on `dev/targets.html` only.

| Part | File |
|---|---|
| Models | `src/targets/models/targets.glb`, built by `blender/targets/build.py` (`--renders` for pictures) |
| A target for a scene, whole or damaged | `src/targets/index.js` |
| Where they could stand on the World map | `src/targets/places.js` |
| Test | `tests/targets.test.mjs` |

A hangar, a radar with a dish that turns, a fuel depot, a truck, a fuel truck, a freighter and a target drone. They are made-up things of
common kinds and sizes: no real site, vehicle or ship, no marks, flags or numbers, no people. Each has a whole and a damaged model in the
same place and a coarse copy of both for afar.

## What they do not do

The caller says whether the whole or the damaged one is seen. Nothing in `src/targets/` or `src/weapons/fx/` finds out whether something was
reached, and neither knows of the other. The demo page shows them together from a script with set times.

## Places

Three groups close together in an empty part of the Algerian Sahara, south-west of Reggane, and five on the open sea. They were chosen by
hand. OpenStreetMap shows no village, road, airfield, camp or border within 60 km of any of the three; that does not prove that nothing is
there. The sea places are in water more than 3,000 m deep, more than 40 km from the cables, pipes and sea borders we found. Real things
farther off: gas wells with airstrips (from about 50 km) and the old nuclear test site near Reggane (about 160 km). None of the groups
stands for a real installation or a real attack.

The test checks what the data in the repository can show:

| At least | From | List |
|---|---|---|
| 500 km | Mecca, Medina and the other sites with `sacred: true` | `src/maps/world/game-landmark-sites.js` |
| 200 km | other holy and memorial places of many faiths | `HOLY` in the test: well-known ones, not all there are |
| 100 km | landmarks with a model of their own | `game-landmark-sites.js` |
| 50 km | towns | Natural Earth: no villages, and some small towns are missing |
| 30 km | airports | only where the airport data is at hand (not in CI) |

`ground` and `rise` were read by hand from the World map's relief pages (`relief42`: 1.2 km apart; its steps grow with height, 12 m here),
and that the sea places are sea is known from charts: the test does not check either. They say that the land is level on the World map, not
how high each thing stands. A flight that draws them has to ask its terrain, and to ask `src/maps/world/holy-places.js` before it shows a
burst.

To do before a flight draws them: numbers of `tools/perf/` on a phone and a laptop, and the night's light on their material. The models are
published with the rest of `src/`, but nobody loads them until then.
