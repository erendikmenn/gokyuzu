# Türkiye and Northern Cyprus

The whole country lies on İstanbul's game grid: UTM zone 35N, easting and negative northing from the Galata origin, also in the far east. There is no switch at a zone boundary. The grid is 3 % longer than the ground at Iğdır and turned by up to 11° from true north; `src/maps/tr-grid.js` holds the compass variation (`variation.py`, World Magnetic Model 2025) and the scale.

The terrain's quadtree has a root of 2,097,152 m (file level −1). İstanbul's published tree is one square of it (3, 2, 2) and is not copied. Files keep the level numbers they had when the map ended at İzmir and Ankara.

## Build inputs

Use the geodata environment from `requirements.txt` and start with the İstanbul game assets. Take the Türkiye and Cyprus extracts from [Geofabrik](https://download.geofabrik.de/europe/turkey.html) (21 December 2026 for this build). `TR_CACHE` is the build cache (default `data/tr/_cache`, about 40 GB). `TR_RUNWAYS` and `TR_PADS` may name a draft of the airfield table and of its even ground.

```sh
python tools/geo/tr/download.py
python tools/geo/tr/country.py turkey.osm.pbf cyprus.osm.pbf
python tools/geo/tr/osm.py                        # the two city surveys
```

All downloads are anonymous public data. The game never contacts a satellite service. Terrain, airports and chart are for simulation only.

## Sources

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) through Geofabrik, and the [land polygons](https://osmdata.openstreetmap.de/data/land-polygons.html) made from it: coast, lakes, borders, names, streets, buildings. [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- [Copernicus DEM GLO-30 and GLO-90](https://registry.opendata.aws/copernicus-dem/), licence and notice as for the İstanbul layer. Reprojected and resampled.
- SRTM 1 arc second (NASA / USGS, public domain) from the [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) for the five degree cells at the Armenian border that GLO-30 does not publish.
- [ESA WorldCover Sentinel-2 annual RGBNIR composite](https://registry.opendata.aws/esa-worldcover-vito-composites/), 2021 v200, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Colour graded.
- [EMODnet Bathymetry DTM](https://emodnet.ec.europa.eu/en/bathymetry), CC BY 4.0: sea depth, resampled into a texture.
- [Natural Earth](https://www.naturalearthdata.com/), public domain: names of the neighbouring countries.
- [World Magnetic Model 2025](https://www.ncei.noaa.gov/products/world-magnetic-model) (NOAA / BGS), public domain.
- [OurAirports](https://ourairports.com/data/), public domain: cross-check of runways and identifiers.

## Airfields

Ankara Esenboğa and İzmir Adnan Menderes use the existing game airport renderer. Runways follow OSM pavement ends, with end heights checked against DHMİ’s [Ankara](https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_LTAC_ADC_en.pdf) and [İzmir](https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_LTBJ_ADC_en.pdf) aerodrome charts. This is an approximation for the simulator. The finished layer uses the same shared airport materials and collision shapes as the other maps.

Çiğli is a fictional game start. Its strip, lettering, exhibition hall, club hangars and terrain pads are authored in [cigli.py](cigli.py). It does not represent a facility layout. Two launch directions are available on the same İzmir map. Check a departure with `GK_CONTACTS=glb GK_START=TR-LTBL-09 node tests/tr-flight.mjs IZM-ANK` and a local arrival with `GK_CONTACTS=glb GK_FINAL=LTBL-27 node tests/tr-flight.mjs`. The same tests support `GK_FDM=wasm`.

Esenboğa’s numbered lead-in lines next to the passenger terminal are tagged as short taxilanes in this survey. The local builder recognises those lines as stands. Both fields include fixed walkways mapped around their outside walls, separately from the mobile bridges. The mesh builder uses each passage’s centreline and moves the cab of an occupied stand to the aircraft door.

```sh
python tools/geo/tr/airfields.py
for code in ltac ltbj ltbl
do
  GEO_REGION=tr blender --factory-startup -b --python-exit-code 1 -P blender/airports/build_buildings.py -- "$code"
done
node tools/assets/textures.mjs --only assets/tr/airports
node tools/geo/tr/club.mjs --root .
node tools/geo/tr/club.mjs --root . --check
node tests/tr-airports.test.mjs
node --test tests/tr-club.test.mjs
```

Once the three İstanbul passenger airport exports are also available, run the [civil hangar](hangars/README.md) and terminal layers. Neither changes the fictional club. Apply the visual layers before generating prewarm packs.

```sh
node tools/geo/tr/terminal/build.mjs --root .
node tools/geo/tr/hangars/build.mjs --root .
node tools/geo/tr/terminal/build.mjs --root . --check
```

## Ground, water and photography

```sh
python tools/geo/tr/tiles.py freeze               # once: keep the published three-city tree (hard links)
python tools/geo/tr/base.py water rgb dry height  # 64 m base of the whole square
python tools/geo/tr/tiles.py align
python tools/geo/tr/cells.py rough
python tools/geo/tr/cells.py build                # 8 m ground around fields and towns, 32 m on steep ranges
python tools/geo/tr/tiles.py heights
python tools/geo/tr/photos.py native              # streams about 60 GB, can be stopped and continued
python tools/geo/tr/photos.py top
python tools/geo/tr/sea.py
python tools/geo/tr/tiles.py index pins           # after the pictures: a picture that is all water is not kept
node tests/tr-terrain.test.mjs
```

`cover.py` decides which tiles exist: 64 m vertices everywhere, 32 m on the steepest ranges, 8 m (4 m for a few) around airfields and towns; photography of 8 m a texel inside the border and 32 m around it (the composite itself has 10 m). A lake or reservoir is flat at its own level; one younger than the elevation model is filled to the ground along its mapped shore. A tile is packed alone, so neighbours differ along their border; within 6 km of a runway they are packed less tightly (`photos.py near`). İstanbul's own pictures are of another year and season: over one ring of 33 km the photographs around its square turn into their colours (`blend.py`). Whatever was published at level 9 and finer (Ankara, İzmir, Menderes) and İstanbul's own tree stay byte for byte, except where a new field is graded.

A new or corrected field needs only its surroundings again:

```sh
python tools/geo/tr/cells.py build --near LTBL,LTFC
python tools/geo/tr/tiles.py heights --near LTBL,LTFC
python tools/geo/tr/photos.py near                # (reads about 6 GB)
python tools/geo/tr/tiles.py index pins
node tools/geo/tr/starts.mjs airports.csv         # start points, approach ends, sights: src/maps/tr-starts.js
```

`pads.py` grades aprons and taxiways from `data/tr/airfield_pads.json`. The ways in are cleared of what the surface model puts on the ground (woods, roofs: up to 40 m from 1.3 km on); a real hill stays, `starts.mjs` marks the runway end behind it: no automatic landing there, the planner takes the other one. A ridge that begins right before the runway (`RIDGE` in `rasters.py`) is cut with sloping sides. `python tools/geo/tr/test_rasters.py` and `tests/tr-terrain.test.mjs` check runways, summits, lakes and coasts.

## Light

```sh
python tools/geo/tr/lights.py read turkey.osm.pbf cyprus.osm.pbf
python tools/geo/tr/lights.py bake
node tests/tr-night.test.mjs && node tests/night-rings.test.mjs
```

One light map cannot hold a country. `night_lights.png` shows all of it at 852 m a texel; two rings follow the camera at 24 m (49 km across) and 96 m (197 km), cut from `terrain/night/` (`src/world-sf/night_rings.js`). Lamps stand where buildings or village streets are; country roads stay dark. Phones read the same tiles at half the size. The strip along the Menderes coast (`menderes/twilight.py`, which wrote into the earlier atlas) is carried over from the pair in use.

## Names

```sh
python tools/geo/tr/names.py
```

## Buildings and vegetation

```sh
python tools/geo/tr/city.py
GEO_REGION=tr python tools/geo/city_build.py --jobs 5
python tools/geo/tr/konak_pier.py
python tools/geo/tr/trees.py
node tools/assets/packs.mjs --maps tr --only treeslow
```

The near models come from the two local OSM surveys, with shared walls and roofs derived in a neighbourhood pass. Untagged houses have estimated heights. The [Konak waterfront](KONAK.md) uses the measured pier and ferry outlines and the same city material. The next two levels simplify small footprints and group distant blocks, with a skyline layer beyond. Trees are a seeded distribution derived from vegetation reflectance, green-space geometry, buildings and road masks. Original and thinned tree tiles use the same deterministic sort as the live renderer.

## Ankara and İzmir landmarks

```sh
blender --factory-startup -b --python-exit-code 1 -P blender/landmarks_tr/sites.py
node tools/assets/textures.mjs --only assets/tr/landmarks
```

The Blender script generates three levels of each site, including its materials, collision shapes and lights. The models use approximate proportions for viewing from the air. No reference photos are embedded. Footprints and placement follow the local OSM extract. When moving a model, update the matching exclusions in `city.py` and regenerate the pin groups before rebuilding the city.

Architectural references include the [Anıtkabir complex](https://www.anitkabir.tsk.tr/02_insaasi/anit_blok_hakkinda.html), [Atakule observation terraces](https://atakule.com.tr/kule-seyir-terasi/), [Kocatepe Camii](https://islamansiklopedisi.org.tr/kocatepe-camii), [İzmir Saat Kulesi](https://www.kulturportali.gov.tr/turkiye/izmir/gezilecekyer/saat-kulesi404803), [Folkart Towers](https://folkart.com.tr/upload/media/folkart-towers-catalogue_2021-02-17_10-01-23_2022-02-23_14-56-17.pdf) and the [İzmir municipality’s history of Asansör](https://www.izmir.bel.tr/tr/asansor/272).

## Link the map packs

```sh
python tools/geo/tr/package.py
node tools/assets/packs.mjs --maps tr --check
node tests/tr-city.test.mjs
node tests/tr-konak.test.mjs
node tests/tr-landmarks.test.mjs
node tests/tr-night.test.mjs
```

Run this last step again after rebuilding a pin or city pack. It joins the small indices and preserves the existing shared shader, tree, airport and façade resources. Publish `assets/tr/` alongside the original assets. The normal distribution builder skips all private build caches.

## Navigation chart

```sh
python tools/geo/tr/chart.py                      # after lights.py
node tests/tr-map.test.mjs
```

The chart's picture (600 m a pixel, grid north up) comes from the same heights, photographs and lights; the map draws the terrain's own tiles over it when enlarged. Keep the JPEG and metre bounds in `src/ui/assets/tr-map.*` together.

## Flight verification

```sh
node tests/tr-terrain.test.mjs
node tests/tr-flight.mjs
```

The flight test steps the JavaScript airliner models at 60 Hz in simulation time. It performs runway starts, takes off, engages the normal navigation controller, follows all six intercity itineraries with each of the A320neo and 737 and checks touchdown at the intended field followed by rollout below 1 m/s. It loads the actual terrain, city obstacles and airport structures. GPU streaming is checked separately in the browser. A single leg can be repeated on both airliners with `node tests/tr-flight.mjs ANK-IZM`.

Examples for local verification include `?map=tr&aircraft=a320neo&spawn=TR-LTAC-03R&to=IZM` and `?map=tr&aircraft=b737&spawn=TR-LTBJ-34R&to=IST`. Omitting the destination keeps free flight. The route is editable through the navigation map. The player still controls takeoff and the decision to engage the autopilot.

The browser check runs against a local server. Start `node tools/serve.mjs 5173` and run `node tests/tr-ui.mjs 5173` in another shell. It exercises phone, landscape and desktop route selection, direction reversal, the existing map switcher and the actual loaded arrival in a departure from İstanbul.

The browser streaming test moves the game camera and parked flight between cities in one session. It checks that Istanbul’s landmark bodies, bridges, traffic and airports stay out of an Ankara or İzmir start. On the return pass, it checks terrain placement, collision and the nearest level of detail again.

```sh
node tests/tr-stream.mjs 5173
node tests/tr-stream.mjs 5173 --mobile
node tests/tr-stream.mjs 5173 --night
node tests/tr-stream.mjs 5173 --night --mobile
```

## Radio

The regional map shares the game’s existing Turkish ATC recordings. The three İstanbul towers retain their normal clips. Beyond local coverage, including both new fields, the radio uses only background exchanges and traffic reports that name no city, runway or local frequency. Ankara and İzmir have no bespoke tower recordings. No new voices are generated. Run `node tests/tr-radio.test.mjs` to check the clip choices at each runway end.
