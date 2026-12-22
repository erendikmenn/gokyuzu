# Gökyüzü · KC-135R Stratotanker

Original model of the refuelling tanker GÖK-01, in the markings of the Turkish Air Force's 10th Tanker Base (İncirlik). All
geometry, paint, lettering, panels, weathering, the unit badge and the boom operator's station are authored in this
directory. No third-party mesh, texture or photograph is included. Names and national markings identify the depicted
subject and imply no endorsement. The serial 58-0110 is one flown by the Turkish Air Force; the badge is a free drawing.

## References (looked at, not included)

- Shape: the KC-135A three-view of USAF T.O. 1C-135(K)A-2-3, a work of the United States government in the public domain
  ([scan on Commons](https://commons.wikimedia.org/wiki/File:Boeing_KC-135A_Stratotanker_3-view_line_drawing.png)). The
  J57 nacelles of the drawing were replaced by CFM56-2B ones. Overall figures: USAF KC-135 fact sheet (41.53 m long,
  39.88 m span, 12.70 m high).
- Photographs on Wikimedia Commons, for shape details, colours and markings only:
  - Turkish aircraft: "KC-135 of TUAF 60-0325", "62-3563, 2018, Fairford, KC-135R Stratotanker, Turkey - 8007
    (54063571969)", "57-2609, 2017, Fairford, KC-135R Stratotanker, Turkey - 4410 (53949061472)", "62-3567 K35R TURKISH AIR
    FORCE (55125704882)", "KC-135 - RIAT 2018 (44025839022)", "KC-135 - RIAT 2018 (45069629532)".
  - Boom: "Boeing KC-135R boom detail", "KC-135R 61-0299 Turku Airshow 2015 04 / 05 refueling boom", "KC-135 - RIAT 2017
    (35430467194)", "KC-135 refuelling boom ADW MD1".
  - Operator's station: "Boeing KC-135R Stratotanker Boomer Pit MacDill AirFest 5Oct2011 (14699381492)", "Boeing KC-135R
    Stratotanker Boom Operator Controls 63-8000 (7619368048)", "KC-135Boom-operator-521", "Airman Miller boom operator
    (6671376)", "Mid-air refueling station (17499254219)", "KC-135 supports F-16 refueling operation in CENTCOM (9890991)".
- Letters are drawn into the sheets with Arial from the build machine; no font file is distributed.

## Build

Needs Blender 5.3 (`BLENDER`, default `/opt/homebrew/bin/blender`) and python3 with numpy, scipy and Pillow (`PYTHON`). From
the repository root:

```sh
npm ci --prefix tools/assets
node tools/assets/setup.mjs
node tools/assets/kc135/build.mjs                       # about 6 minutes; --keep <dir> leaves the intermediate files
node tools/assets/kc135/build.mjs --from <dir>          # pack again only (--only kc135_operator)
node tests/kc135.test.mjs
```

The files go to `assets/refuel/`, outside Git: `kc135.glb` (near), `kc135_lod.glb` (beyond 700 m, wears the near model's
sheets), `kc135_operator.glb` (the station, fetched when the boom comes down) and `.phone.glb` copies with half-size sheets.

| Script | Makes |
| --- | --- |
| `shape.py` | every contour as a function: body, wing, tail, nacelles, boom. Shared by the mesh and the painters |
| `kit.py`, `atlas.py`, `brush.py` | mesh, sheet layout and paint helpers |
| `exterior.py`, `gear.py`, `details.py`, `model.py` | near and far geometry with their nodes; `bake.py` adds the occlusion |
| `paint_a.py`, `paint_b.py` | sheet a (fuselage, boom) and b (wing, tail, nacelles, gear) |
| `paint_night.py` | what the aircraft's own floodlights reach, as an emissive sheet |
| `station.py`, `operator.py`, `paint_op.py` | the station; its day and night light is baked with Cycles over the finished paint |

## Nodes

Metres, nose -Z, up +Y, right wing +X, origin halfway along the fuselage; wheels down at y = -3.606. A hinged node's local X
is its hinge (gear_main: Z). `src/refuel/kc135-rig.js` moves them and documents the signs.

`fan_1..4`, `flap_in/out_R/L`, `spoiler_in/out_R/L`, `aileron_in/out_R/L`, `elevator_R/L`, `rudder`, `gear_nose`
(`gear_nose_piston`, `wheel_nose`), `gear_main_R/L` (piston, brace, `wheel_main_*_f/a`), `gear_bay_R/L`, `door_main_R/L`,
`door_nose_R/L` and `_aft`, `boom_yaw` > `boom_pitch` > (`boom_tube`, `ruddevator_R/L`, `boom_inner` > `boom_tip`),
`director_lights`, `lamp_*`. Station: `station`, `needle_az/tel/el/flow`, `lever`, `stick`,
`lit_ready/contact/disconnect`, `glass`.
