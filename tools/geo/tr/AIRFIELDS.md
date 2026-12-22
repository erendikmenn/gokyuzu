# The airfields of Türkiye and Northern Cyprus

81 fields: every civil airport, every military field with a published or surveyed runway, Ercan and Geçitkale. The game's table is `data/tr/runways.json`; the facts behind it, with the source of each field and what could not be confirmed (`notes`), are in `data/tr/airfields.json`. For a game, not for navigation.

## Sources

- Runway thresholds, lengths, widths, surfaces, elevations, displaced thresholds, lights, PAPI angles, ILS, stands: AIP Türkiye (DHMİ, `dhmi.gov.tr/AIPDocuments`) and the AIP of the TRNC, AD 2 pages and parking charts, amendment named per field.
- Taxiways, aprons, buildings, roads, car parks, fences: © OpenStreetMap contributors, ODbL 1.0.
- Cross-check and the list of fields: OurAirports (public domain) and the OSM centre lines (`airfields_check.py`).
- Two values are not published: the approach angles of LTCL 24 (4.5°) and LTFK 01 (3.9°). The AIP gives no PAPI and no straight-in procedure there; the angle was computed over the game's ground.

**Military fields.** Runways, taxiways, aprons and names are those of open maps and the public AIP. Everything that stands on them is generic and freely arranged: hangars, shelters, barracks, depots, masts, parked aircraft and their numbers are the game's own and show no real base. The obstacle lists of the AIP were not used, and nothing from a restricted source.

## Build

Order matters: the terrain is levelled from the layouts, and the pavement is then fitted to the terrain.

```sh
python tools/geo/tr/airfields_aip.py               # AD 2 PDFs -> aip.json (cache outside git: TR_AIRFIELDS)
python tools/geo/tr/airfields_stands.py            # parking charts -> stands.json
python tools/geo/tr/airfields_osm.py               # OSM extract per field
python tools/geo/tr/airfields_table.py             # -> data/tr/airfields.json, data/tr/runways.json
python tools/geo/tr/airfields_build.py --all       # layouts: assets/tr/airports/<icao>.{json,bin}
python tools/geo/tr/airfields.py                   # the same for LTAC and LTBJ (terminals modelled by hand)
node tools/geo/tr/airfields-ground.mjs --pads      # -> data/tr/airfield_pads.json, read by the terrain bake (pads.py)
#    … bake the terrain (README.md) …
node tools/geo/tr/airfields-ground.mjs --fit --check
python tools/geo/tr/airfields_buildings.py --all && node tools/geo/tr/airfields-glb.mjs --all
blender -b -P blender/airports/build_props_tr.py   # light aircraft, trainers, transports: props.glb
python tools/geo/tr/airfields_build.py --index     # manifest.json, exclusions.json
```

- `--fit` splits the triangles of a layout where the ground bends, so that no soil comes through the pavement. Run it again after every rebuild of a layout.
- LTFM, LTFJ and LTBA live in `assets/ist/airports`; with LTAC and LTBJ they have recipes of their own and are skipped by the generic tools.
- `elevation` of a runway end is that of the landing threshold; `endElevation` that of the pavement's end where the threshold is displaced.
- Do not run `tools/assets/textures.mjs` on `assets/tr/airports`: it deletes the files of `shared/` that it does not know.

## Check

```sh
node tests/tr-airports.test.mjs        # the table, the manifest, the streaming
node tests/tr-fields.mjs --jobs 8      # a landing and a take-off at every runway end, a helicopter start on every field
node tools/geo/tr/airfield-shots.mjs --serve --only ltai,ltbs --views air,apron,land,final,ground [--night]
```
