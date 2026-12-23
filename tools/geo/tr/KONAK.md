# Konak Square

## Clock tower

The Blender model uses real horizontal measurements from OpenStreetMap contributors, ODbL 1.0. The surveyed base and step outlines include ways 401790576, 401790577, 401790579 and 401800120. The lower octagon, gallery and opposing pavilion centres follow the annotated building parts. Heights in the survey disagree with the measured monument. The game uses the published 25 m height and proportions estimated from front and oblique photographs. This is an artistic reconstruction for flight views.

The [Ministry of Culture and Tourism catalogue](https://www.kulturportali.gov.tr/turkiye/izmir/kulturenvanteri/saat-kules363591) describes the four sections, three basins per fountain, 20 pink and 20 green gallery columns, the crescent-and-star reliefs and the top lantern's twelve supports. The [official visitor gallery](https://www.kulturportali.gov.tr/turkiye/izmir/gezilecekyer/saat-kulesi404803) and İnci Kuyulu Ersoy’s [İzmir Saat Kulesi, Türk Dünyası İncelemeleri Dergisi 4, 2000](https://dergipark.org.tr/tr/download/article-file/406157) provide additional visual and historical context.

The [eastern elevation](https://commons.wikimedia.org/wiki/File:Izmir_square_clock_tower.jpg), [dial and upper cornice](https://commons.wikimedia.org/wiki/File:İzmir_Clock_Tower_(6).JPG), [entrance ironwork](https://commons.wikimedia.org/wiki/File:Izmir_Saat_Kulesi_Detay.jpg), [fountain and basin](https://commons.wikimedia.org/wiki/File:Izmir_Saat_Kulesi_Çeşme.jpg), [gallery](https://commons.wikimedia.org/wiki/File:Izmir_Clock_tower_2573.jpg), [square](https://commons.wikimedia.org/wiki/File:Izmir_Konak_Square_and_Clock_Tower,_2026.jpg) and [night view](https://commons.wikimedia.org/wiki/File:Izmir_Clock_Tower_at_night_February_2024.jpeg) informed the silhouettes, materials and lighting. No photographs or third-party meshes are in the game model. The dial is drawn procedurally and the hands show a fixed illustrative time.

## Square

The clock stands between two mature palms. Their positions, the southern row of trees and the long western basin follow OpenStreetMap. The stone, foliage, benches, iron lamps and paving details are authored for the game. The street falls towards the sea using a small grid sampled from the regional Copernicus bake. The two palm trunks share one generated light pattern. The light on the cobbles around the steps is baked into the paving. The middle tier simplifies the leaves and omits the light pools.

## Buildings facing the clock

The [İzmir municipality](https://www.izmir.bel.tr/tr/YaliCamii/209) and [Ministry visitor guide](https://www.kulturportali.gov.tr/turkiye/izmir/gezilecekyer/yali-camii) describe the octagonal plan of Yalı Camii, the dome and the turquoise Kütahya tiles around the doors and windows. The [exterior](https://commons.wikimedia.org/wiki/File:Izmir_Yalı_or_Konak_Mosque_5858.jpg) and [carved entrance](https://commons.wikimedia.org/wiki/File:Izmir_Yali_or_Konak_mosque_2571.jpg) were used as visual references. The game uses original geometric motifs for the tiles and entrance panel.

Hükümet Konağı follows the [present-day building](https://izmir.ktb.gov.tr/TR-77368/hukumet-konagi.html). Its three arcades, stair, lettering and paired flags follow the [front elevation](https://commons.wikimedia.org/wiki/File:İzmir_Governorship_Building.jpg). Heights and roof slopes are estimates. The two buildings share the clock's three detail levels, ground reference and load request.

Ways 401967283 and 59869337 still inform neighbourhood statistics. The regional city builder omits their generic meshes and collision surfaces when it writes tile records. After changing this selection, rebuild the [regional building tiles and packs](README.md#buildings-and-vegetation) before testing. Rebuilding only the clock asset leaves the two old buildings in the city.

## Approach from İzmir Bay

The [municipality’s account of the moored Bergama ferry](https://www.izmir.bel.tr/tr/Haberler/bergama-vapuru-gencler-icin-demir-atti-rotamiz-universite/56323/156) documents its use as a study space at Konak. In the game the boat stays alongside the pier. The [ferry profile](https://commons.wikimedia.org/wiki/File:Bergama_Vapuru.jpg), [waterside view](https://commons.wikimedia.org/wiki/File:Konak_vapur_iskelesi.jpg) and [terminal elevation](https://commons.wikimedia.org/wiki/File:Konak_Ferry_Terminal,_2026.jpg) informed the hull, deck windows, roof lantern, patinated metal and painted signs. Heights are visual estimates.

The footprints follow OpenStreetMap ways 48598130 and 1423063072. The hall, lantern, wheelhouse and mast have separate collision envelopes. Run `python tools/geo/tr/konak_pier.py` after rebuilding the regional city meshes and before packaging. This step replaces the two nearest representations in the existing tile. Both use the shared city texture atlas, including its night windows.

## Rebuild and verify

From the repository root with the geo environment active, run the following after preparing the other regional landmarks.

```sh
blender --factory-startup -b --python-exit-code 1 -P blender/landmarks_tr/sites.py -- saat_kulesi
node tools/assets/textures.mjs --only assets/tr/landmarks
PYTHONPATH=tools/geo/tr python -c 'import package; package.merge_landmarks()'
node tests/tr-konak.test.mjs
blender --factory-startup -b --python-exit-code 1 -P blender/landmarks_tr/test_occlusion.py
```

The close model bakes ambient occlusion into vertex colour and uses tiled, normal-mapped relief. Its middle tier keeps the hollow gallery geometry. At long distance the silhouette uses solid colours only. The Draco test uses the asset tools' dependencies and checks the individual supports, faces, fountains, finial and adjoining façades in the compressed mesh. A separate check verifies that the old generic collision shapes are gone.
