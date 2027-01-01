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

Three groups close together in the Algerian Sahara, west-south-west of Reggane, and five on the open sea. They were chosen by hand.
OpenStreetMap shows no village, road, airfield, camp or border within 60 km of the three; that does not prove that nothing is there. They
lie inside the Touat-Gourara-Tidikelt Cultural Park, which covers about 300,000 km² of that desert; old burial mounds are about 74 km away,
the nuclear test site near Reggane more than 270 km, the border of Mali more than 200 km, a site marked as military about 99 km and the
airfield of Chenachen about 130 km. Vehicles have been struck in that wider region in recent years: before a flight draws the three groups,
decide whether they should stand in a named country at all. The sea places are in water more than 3,000 m deep, more than 60 km from the
cables on the public cable map (its lines are approximate) and outside every country's 200-mile zone; the one in the North Atlantic lies
above seabed that Portugal claims beyond its zone.
Places near a shrine, a tourist route, a missile range, a closed military zone, a gas pipe, a cable and a boat that was lost with most of
its people were tried and left. None of the groups stands for a real installation or a real attack. For the sea places we searched lists of
wrecks since 1900, U-boat losses and reports of recent attacks and lost migrant boats: no wreck with known deaths was found within 60 km.
Such lists are not complete; look again for new events before a flight draws them.

The test checks what the data in the repository can show:

| At least | From | List |
|---|---|---|
| 500 km | Mecca, Medina and the other sites with `sacred: true` | `src/maps/world/game-landmark-sites.js` |
| 200 km | other holy and memorial places of many faiths | `HOLY` in the test: well-known ones, not all there are |
| 100 km | landmarks with a model of their own | `game-landmark-sites.js` |
| 50 km | towns | Natural Earth: no villages, and some small towns are missing |
| 30 km | airports | only where the airport data is at hand (not in CI) |

`ground` and `rise` were read by hand from the World map's relief pages (`relief42`: 1.2 km apart; its steps grow with height, 14 m here),
and that the sea places are sea is known from charts: the test does not check either. They say that the land is level on the World map, not
how high each thing stands. A flight that draws them has to ask its terrain, and to ask `src/maps/world/holy-places.js` before it shows a
burst.

To do before a flight draws them: numbers of `tools/perf/` on a phone and a laptop, and the night's light on their material. The models are
published with the rest of `src/`, but nobody loads them until then.
