# Mistral İzmir

## Site and sources

The regional pin sits halfway between the area centroids of the [office](https://www.openstreetmap.org/way/1304501848) and [residence](https://www.openstreetmap.org/way/1304501849) in the [mixed-use parcel](https://www.openstreetmap.org/way/1304501846). The footprint data and heights are from [OpenStreetMap contributors, ODbL 1.0](https://www.openstreetmap.org/copyright). The centre is 38.4479592° N, 27.1786590° E, about 134 m between the two axes. The Blender model uses metres east, north and up. The same model in the game uses east, up and south.

| Tower | Offset east | Offset north | Plan angle | Height | Storeys |
|---|---:|---:|---:|---:|---:|
| Office | 66.36 m | 8.09 m | 25.3° | 216 m | 48 |
| Residence | −66.36 m | −8.09 m | −5.26° | 154 m | 38 |

The storey counts include the two retail levels. The design team describes the fixed cores, three successive folds, double glass façade, wraparound residential balconies and pedestrian street in [Arkiv](https://www.arkiv.com.tr/proje/mistral-izmir/3715?lang=en) and [Natura](https://www.naturadergi.com/ingilizce/dna-architecture-progetto-cmr-mistral-izmir/?lang=en). The [office layouts](https://mistralizmir.com.tr/ofis-planlari/) and [residential terraces](https://mistralizmir.com.tr/konut/) informed the different outer contours.

The [aerial view](https://mistralizmir.com.tr/wp-content/uploads/2019/06/mistral-ofis-kule-galeri8-1024x683.jpg), [office gallery](https://mistralizmir.com.tr/ofis/), [street view](https://mistralizmir.com.tr/wp-content/uploads/2019/07/carsi_home_page.jpg) and [view from the north](https://commons.wikimedia.org/wiki/File:Mistral_%C4%B0zmir.jpg) show the arcade slots, angled crowns, trusses, glazing and lights. The geometry, window maps and wave roundels are original. The exact twists, individual balconies, mechanical equipment and light patterns are visual estimates for flight views. The assets contain no photographic imagery.

## Rendering and collision

The office windows use a repeating folded elevation with lit rooms, blinds and blue bands. Those bands live in the mipmapped emission texture to reduce aliasing on a phone. The residence has projecting slabs, dark parapets, corner louvres and a separate lattice. The shared landmark renderer applies the night factor and batches untextured components by face side.

| Tier | Nominal range before quality scaling | Triangles | Colour draws | Window textures |
|---|---:|---:|---:|---|
| LOD0 | 0–1,650 m | 26,668 | 4 | 2 × 512² and 2 × 256² KTX2 |
| LOD1 | 1,650–7,400 m | 5,612 | 4 | 2 × 256² and 2 × 128² KTX2 |
| LOD2 | Beyond 7,400 m | 284 | 1 | None |

Distances are measured to the site bounds. The near tier also uses the existing shadow pass when enabled. Its ambient occlusion is baked into vertex colours. The physics boxes follow each stack in six-floor sections and step up under the sloping roofs. A separate low set covers the arcade and bridges. The tree layer clears only the site polygon.

The city builder keeps the surrounding height survey intact and skips exactly 12 ways during output. These are both towers, three older shells 866036578–866036580, and seven street shops 866036756–866036762. The affected city tiles are L0 `-302_574`, L1 `-151_287` and L2/L3 `-76_143`. Obstacle cell `-151_287` and terrain pin group `85_304` serve the site. An existing pin group can cover both coordinates while missing their finest 512 m tiles.

## Rebuild

Follow the [regional data preparation guide](README.md) for the OSM extract, local survey caches and terrain heights. When the pin or exclusion list changes, regenerate the regional terrain pins and run the complete **Buildings and vegetation** section there, including the Konak post-process. The command for the pin pass is `python tools/geo/tr/terrain.py pins`.

With the other map assets in place, rebuild just this landmark and refresh the regional indices.

```sh
blender --factory-startup -b --python-exit-code 1 -P blender/landmarks_tr/sites.py -- mistral
node tools/assets/textures.mjs --only assets/tr/landmarks/mistral
python tools/geo/tr/package.py
node tools/assets/packs.mjs --maps tr --check
node tools/assets/textures.mjs --only assets/tr/landmarks/mistral --check
node --test tests/tr-{mistral,landmarks,city,konak,night,terrain}.test.mjs
```

Install the asset tools' dependencies for the compressed mesh checks. The tests read all four meshopt city tiles, the static obstacle records, the two tower centres and roof heights, and all three Draco landmark models.

## Browser checks

Start the local game with `node tools/serve.mjs 5173 --loopback`. In a second terminal, run the following from the project root.

```sh
for device in '' --mobile; do
  for time in '' --night; do
    node tests/tr-mistral.mjs 5173 $device $time --shots /tmp/mistral
  done
done
```

This uses the cinematic look in Chromium and the game's normal streaming, materials and collision queries. The optional output directory receives ten PNGs and a metrics file per configuration. Omit `--shots` for a shorter far-to-near-to-middle check. The phone profile emulates an 844 × 390 touch viewport. Its draw counts and screenshots are suitable for comparing LODs. Frame timing on physical phones requires a separate hardware run.
