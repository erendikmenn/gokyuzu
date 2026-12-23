# The airfields of Türkiye and Northern Cyprus

81 fields: every airport with an AD 2 page and runway data in the AIP, the military fields whose runway the open maps show, Ercan and Geçitkale. The game's table is `data/tr/runways.json`; the facts behind it, with the source of each field and what could not be confirmed (`notes`), are in `data/tr/airfields.json`. For a game, not for navigation.

## Sources

- Runway thresholds, lengths, widths, surfaces, elevations, displaced thresholds, lights, PAPI angles, ILS, stands: AIP Türkiye (DHMİ, `dhmi.gov.tr/AIPDocuments`) and the AIP of the TRNC, AD 2 pages and parking charts, amendment named per field.
- Taxiways, aprons, buildings, roads, car parks, fences: © OpenStreetMap contributors, ODbL 1.0.
- Cross-check and the list of fields: OurAirports (public domain) and the OSM centre lines (`airfields_check.py`).
- Two values are not published: the approach angles of LTCL 24 (4.5°) and LTFK 01 (3.9°). The AIP gives no PAPI and no straight-in procedure there; the angle was computed over the game's ground.

**Military fields.** Runways, taxiways, aprons and names are those of open maps and the public AIP. Everything that stands on them is generic and freely arranged: hangars, shelters, barracks, depots, the tower, roads, masts, parked aircraft and their numbers are the game's own and show no real base; where the map has a base's tower or buildings, they are left out. At a field that shares its runway with an airport, mapped buildings are used only within 330 m of the passenger terminal, and none of those that lie on military land without that terminal or carry a military name (the military passenger terminals neither). The obstacle lists of the AIP were not used, and nothing from a restricted source.

**Not in the game**, because no published threshold data were found: the club and private strips of OurAirports (Bursa Yunuseli LTBE, Isparta's old field LTBM, Karain LTXE, Samsun Engiz LTON, Bolu, İnönü, Sivrihisar Aviation Center, Divriği, Bozcaada and about thirty private or agricultural strips), Temelli, Diyarbakır Northwest, the highway strips of Çardak and Yüksekova. Closed fields (Şanlıurfa LTCH, Kayseri's and Samsun's old airports and others) are left out on purpose.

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

- What stands on a layout keeps clear of everything else: fences of runways, taxiways, buildings and roads, parked aircraft of each other, buildings, masts and lead-in lines, a base of the pavement of the field next door (Isparta Kılıç and Süleyman Demirel) and of İstanbul's houses (Samandıra). `tests/tr-airports-layout.test.mjs` checks it.
- Where the map has no car park or no road near a terminal, a plain one is laid out (`warnings` in `_cache/<icao>.report.json`).
- `--fit` splits the triangles of a layout where the ground bends, so that no soil comes through the pavement. Run it again after every rebuild of a layout.
- `--steep` lists car parks whose ground is steeper than 12 % (`data/tr/steep_lots.json`); the next build leaves them out. Run it, and the build again, after a rebuild that moved car parks.
- `--pads` reads the land as it was before grading. Run on graded ground it would copy its own planes, so keep the file that is in git unless a layout's aprons change.
- LTFM, LTFJ and LTBA live in `assets/ist/airports`; with LTAC and LTBJ they have recipes of their own and are skipped by the generic tools.
- `elevation` of a runway end is that of the landing threshold; `endElevation` that of the pavement's end where the threshold is displaced.
- Do not run `tools/assets/textures.mjs` on `assets/tr/airports`: it deletes the files of `shared/` that it does not know.

## Terminals modelled one by one

`terminal/recipes.mjs` gives fifteen fields their own architecture (Antalya, Dalaman, Milas-Bodrum, Trabzon, Ordu-Giresun, Rize-Artvin, Kayseri, Kapadokya, Gaziantep, Çukurova, Van, Kars, Diyarbakır, Erzurum, Ercan), `terminal/towers.mjs` seven towers. Esenboğa, Adnan Menderes, Sabiha Gökçen, Atatürk and İstanbul have files of their own. The outlines are those of OpenStreetMap; shapes, colours and heights were read off photographs, so heights are estimates. No picture is part of the game or of this repository.

Openly licensed photographs used (Wikimedia Commons): Dalaman: Tiha0711, Karim Jamal (CC BY 3.0). Milas-Bodrum: Ad Meskens (CC BY-SA 3.0), Madmick13 (CC BY 3.0). Trabzon: Stolbovsky, Kayhan Ertugrul (CC BY-SA 3.0). Rize-Artvin: Kurmanbek, Engin Tavlı (CC BY-SA 4.0), Zafer (CC BY 4.0). Kayseri, old halls: Kayhan Ertugrul (CC BY-SA 3.0), Zafer, Robot8A (CC BY-SA 4.0). Kapadokya: Codas (CC BY-SA 4.0), Kayhan Ertugrul (CC BY-SA 3.0). Antalya: Vikiçizer, Marcel Heinrichs, Netfuture, Gunnar Richter (CC BY-SA 3.0). Gaziantep: Josefito123 (CC BY-SA 4.0), Ygmr01 (CC0). Çukurova: Uzunx44 (CC BY-SA 4.0). Van: Babbsack (CC BY-SA 3.0), Myararat83 (CC BY-SA 4.0). Diyarbakır: ToprakM, Mark Lowen, Myararat83 (CC BY-SA 4.0). Erzurum: rheins (CC BY 3.0), Sabri76 (public domain), Kayhan Ertugrul (CC BY-SA 3.0). Kars: Ex13 (CC BY-SA 3.0), Perencal (CC BY-SA 4.0). Ercan, old hall: Dickelbers, Wikiolo (CC BY-SA 3.0).

Looked at for proportions only, where no open picture shows the building: project pages of DHMİ (new halls of Kayseri, Gaziantep, Antalya) and of the builders and architects (Ordu-Giresun, new Ercan, Kars, Diyarbakır).

## Check

```sh
node tests/tr-airports.test.mjs        # the table, the manifest, the streaming
node tests/tr-airports-layout.test.mjs # fences, parked aircraft, buildings, the invented bases
node tests/tr-recipes.test.mjs         # the terminals modelled one by one
node tests/tr-fields.mjs --jobs 8      # a landing and a take-off at every runway end, a helicopter start on every field
python tools/geo/tr/airfields_clear.py # no house and no tree of the city on an airfield; a hit: build the city's tiles again
node tools/geo/tr/airfield-shots.mjs --serve --only ltai,ltbs --views air,apron,land,front,gate,final,ground [--night]
```
