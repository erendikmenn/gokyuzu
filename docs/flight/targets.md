# Training targets

In an armed [solo free flight](weapons.md), **F8** or the first map designation loads the models. Preview the targets and platform in `dev/targets.html`.

| Part | File |
|---|---|
| Models | `src/targets/models/targets.glb` (whole) and `targets-hurt.glb` (damaged, solo range only), built by `blender/targets/build.py` (`--renders` for pictures) |
| A target for a scene, whole or damaged | `src/targets/index.js` |
| Where they stand on the World map | `src/targets/places.js` |
| Loading and drawing nearby sites | `src/targets/stream.js` |
| Live targets, movement, damage and destruction | `src/targets/training.js` |
| Chart selection and minimap marker | `src/ui/map.js` |
| Target selection and green HUD | `src/targets/sight.js` |
| Tests | `tests/targets.test.mjs`, `tests/targets-stream.test.mjs`, `tests/training-range.test.mjs` |

A hangar, a radar with a dish that turns, a fuel depot, a truck, a fuel truck, a freighter, a target drone and a floating platform. They are
made-up things of common kinds and sizes: no real site, vehicle or ship, no marks, flags or numbers, no people. Each has a whole and a
damaged model in the same place and a coarse copy of both for afar; the platform is never damaged.

## In flight

The range places moving drones ahead of the aircraft and checks for space for a radar and hangar or ships.
It skips protected areas, runways and obstructed or uneven ground. The range samples contacts through
`src/weapons/released.js`. Each hit changes the model and reduces health. A destroyed drone spins and falls.
Destroyed targets leave the selection cycle.

The infrared seeker treats powered training drones as hot and uses a narrower field of view.
A [map mark](weapons.md#marking-a-surface-target) is a separate training prop. Only one mark is
kept per flight. It survives regeneration of the ordinary range. On the World map the range
reprojects its geographic position as the local map origin moves.

The demo page still uses a scripted sequence.

## Sites streamed on the World map

These sites are independent of the range generated during free flight.

Eight places, all on the open sea, chosen by hand: five with ships, and three floating platforms that carry the things of the land, each
about 8 km from one of the five. No group stands in a country: an earlier list had three in the Algerian Sahara, in a region where vehicles
have been struck in recent years, and it was given up for that reason.

The places are in water more than 3,000 m deep, more than 60 km from the cables on the public cable map (its lines are approximate) and
outside every country's 200-mile zone; the two in the North Atlantic lie above seabed that Portugal claims beyond its zone. Places near a
shrine, a cable, a missile range, an area announced for falling space debris and a boat that was lost with most of its people were tried and
left. None of the groups stands for a real installation or a real attack. We searched lists of wrecks since 1900, U-boat losses and reports
of recent attacks and lost migrant boats: no wreck with known deaths was found within 60 km of any of the places. Such lists are not
complete.

The test checks what the data in the repository can show:

| At least | From | List |
|---|---|---|
| 500 km | Mecca, Medina and the other sites with `sacred: true` | `src/maps/world/game-landmark-sites.js` |
| 200 km | other holy and memorial places of many faiths | `HOLY` in the test: well-known ones, not all there are |
| 100 km | landmarks with a model of their own | `game-landmark-sites.js` |
| 50 km | towns | Natural Earth: no villages, and some small towns are missing |
| 30 km | airports | only where the airport data is at hand (not in CI) |

That the places are sea is known from charts: the test does not check it. They are far away: about 700 km from the nearest long runway
(Porto) in the North Atlantic, 1,000 km in the eastern Pacific and the South Pacific, 1,800 km and more in the others.

## In a flight

`src/targets/stream.js` draws them on the World map, as a picture only: always whole, nothing can touch them, no map, radar or cockpit page
shows them, and an aircraft flies through them.

| Distance | What happens |
|---|---|
| over 30 km | nothing: no download, no draw (the model file is let go 40 km from the last place) |
| 30 km | the model file is loaded (1.8 MB) |
| 15 km | one draw: the whole place in coarse models, without the radar's dish |
| 4 km | the drone flies its circle, the radar's dish turns |
| 1.1 km from the nearest thing | the near models in one draw, put together one thing a frame |

A material of the night sky (`src/aircraft/night-skin.js`) lights them after dark. Shadows are thrown by the near models (the dish with them) and the drone, by
day and where the graphics setting has shadows for the city. Whoever adds a burst has to ask `src/maps/world/holy-places.js` first.
