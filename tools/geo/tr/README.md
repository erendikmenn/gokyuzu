# Türkiye regional terrain

All three cities share İstanbul's game grid. There is no switch at an administrative or UTM boundary. The İstanbul source quadtree occupies one level-3 square of the regional grid. Easting and negative northing are always relative to the Galata origin.

## Build inputs

From the repo root use the regular geodata environment from `requirements.txt`. Start with the İstanbul game assets. Point `TR_PBF` to the Turkey extract from [Geofabrik](https://download.geofabrik.de/europe/turkey.html). The survey for this build was generated on 6 December 2026 UTC. The documented extractor omits personal and unrelated tags. Set `TR_CACHE` to a local working directory if desired. Its default is `data/tr/_cache`.

```sh
python tools/geo/tr/download.py
python tools/geo/tr/osm.py
```

The download step uses anonymous public data. It requests only the windows and overviews needed from each optical composite. The game never contacts a satellite service. A new OSM extract or a different release of an upstream product may change the generated results. Game terrain, airports and chart information are for simulation only.

## Sources

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) through Geofabrik. Derived streets, buildings, parks, aerodromes and other OSM geometry remain available under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Run the extraction above to recreate the two local OSM surveys from the same PBF.
- [Copernicus DEM GLO-90 and GLO-30](https://registry.opendata.aws/copernicus-dem/), public English-language licence and notice as for the İstanbul layer. Reprojected and resampled for game terrain.
- [ESA WorldCover Sentinel-2 annual RGBNIR composite](https://registry.opendata.aws/esa-worldcover-vito-composites/), 2021 v200, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Colour grading and mipmaps for this game.
- [OurAirports](https://ourairports.com/data/) airport dataset, public domain. Cross-check for runway lengths and identifiers, superseded when it conflicts with the local survey.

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

## Regional imagery and light

The rendering pyramid has a 1,048,576 m root with the existing İstanbul tree under level 3. Each local sector uses 8 m terrain vertices, native Sentinel-2 survey windows and higher-resolution OSM geometry. A 2 m imagery texel in a downtown area includes street and park detail. It does not improve the optical resolution of Sentinel-2. The 32 m mosaic remains available for distant views. Nearer route tiles use the native Sentinel-2 composite (nominally 10 m) resampled onto 16 m and 8 m game grids. Regional terrain samples remain 64 m apart. This layer creates no buildings or obstacles.

Run the following after building the airports. The first three cache stages write large memory-mapped arrays and temporary masks. Plan for at least 15 GB in the cache. The lights step uses the same street and building data and existing night renderer as İstanbul.

```sh
python tools/geo/tr/rasters.py
python tools/geo/tr/test_rasters.py
python tools/geo/tr/surface.py
python tools/geo/tr/imagery.py
GEO_REGION=tr python tools/geo/night_lights.py "$TR_PBF" --size 4096 --out "${TR_CACHE:-data/tr/_cache}/night_lights.png"
GEO_REGION=tr python tools/geo/tr/night.py
```

The night texture uses four quadrants. One covers the regional routes, and three carry the denser İstanbul, Ankara and İzmir street lighting at 31.3, 21 and 20 metres per pixel. The city borders blend into the regional background during the bake. Night mode uses one texture sampler. Mobile devices get a half-size texture.

## Height and water streaming

```sh
python tools/geo/tr/terrain.py
python tools/geo/tr/corridors.py plan
python tools/geo/tr/corridors.py download
python tools/geo/tr/corridors.py bake --jobs 4
node tests/tr-network.test.mjs
node tests/tr-terrain.test.mjs
```

The height bake invokes Node to enumerate all departures and destinations from the game registry. New cities inside the geodata region are included on the next bake. To expand beyond the supported grid, extend the source coverage and playable bounds first. The fine imagery pass caches native optical blocks in `TR_CACHE/regional`, joins them across degree boundaries and reprojects each local group before encoding. It fills uncovered land and mixed cells on levels 7 and 8 and preserves existing city photography and the shared İstanbul branch. Rerun the fine pass after rebuilding heights. Only the game tiles and updated streaming index are distributed.

The same height tiles and water bits drive the rendered terrain and the simulation worker. Airport elevations are sampled along each runway in the regression test. The water tint uses estimated depth derived from the shore distance. Height files under the İstanbul branch continue to live in `assets/ist/terrain/`. Keep that folder alongside the regional assets. Rerun `python tools/geo/tr/terrain.py pins` after changing landmark footprints or runway coordinates.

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
python tools/geo/tr/chart.py
node tests/tr-map.test.mjs
```

The navigation chart is a compact, north-up derivative of the same elevation, satellite and night rasters. Keep the JPEG and metre bounds in `src/ui/assets/tr-map.*` together.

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
