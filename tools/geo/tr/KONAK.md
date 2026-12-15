# Konak Square

## Clock tower

The Blender model uses real horizontal measurements from OpenStreetMap contributors, ODbL 1.0. The surveyed base and step outlines include ways 401790576, 401790577, 401790579 and 401800120. The lower octagon, gallery and opposing pavilion centres follow the annotated building parts. Heights in the survey disagree with the measured monument. The game uses the published 25 m height and proportions estimated from front and oblique photographs. This is an artistic reconstruction for flight views.

The [Ministry of Culture and Tourism catalogue](https://www.kulturportali.gov.tr/turkiye/izmir/kulturenvanteri/saat-kules363591) describes the four sections, three basins per fountain, 20 pink and 20 green gallery columns, the crescent-and-star reliefs and the top lantern's twelve supports. The [official visitor gallery](https://www.kulturportali.gov.tr/turkiye/izmir/gezilecekyer/saat-kulesi404803) and İnci Kuyulu Ersoy’s [İzmir Saat Kulesi, Türk Dünyası İncelemeleri Dergisi 4, 2000](https://dergipark.org.tr/tr/download/article-file/406157) provide additional visual and historical context.

The [eastern elevation](https://commons.wikimedia.org/wiki/File:Izmir_square_clock_tower.jpg), [dial and upper cornice](https://commons.wikimedia.org/wiki/File:İzmir_Clock_Tower_(6).JPG), [entrance ironwork](https://commons.wikimedia.org/wiki/File:Izmir_Saat_Kulesi_Detay.jpg), [fountain and basin](https://commons.wikimedia.org/wiki/File:Izmir_Saat_Kulesi_Çeşme.jpg), [gallery](https://commons.wikimedia.org/wiki/File:Izmir_Clock_tower_2573.jpg), [square](https://commons.wikimedia.org/wiki/File:Izmir_Konak_Square_and_Clock_Tower,_2026.jpg) and [night view](https://commons.wikimedia.org/wiki/File:Izmir_Clock_Tower_at_night_February_2024.jpeg) informed the silhouettes, materials and lighting. No photographs or third-party meshes are in the game model. The dial is drawn procedurally and the hands show a fixed illustrative time.

## Square

The clock stands between two mature palms. Their positions, the southern row of trees and the long western basin follow OpenStreetMap. The stone, foliage, benches, iron lamps and paving details are authored for the game. The street falls towards the sea using a small grid sampled from the regional Copernicus bake. The two palm trunks use a single generated light pattern rather than individual lamp meshes. The middle tier simplifies the leaves and omits the light pools.

## Rebuild and verify

From the repository root with the geo environment active, run the following after preparing the other regional landmarks.

```sh
blender --factory-startup -b --python-exit-code 1 -P blender/landmarks_tr/sites.py -- saat_kulesi
node tools/assets/textures.mjs --only assets/tr/landmarks
PYTHONPATH=tools/geo/tr python -c 'import package; package.merge_landmarks()'
node tests/tr-konak.test.mjs
blender --factory-startup -b --python-exit-code 1 -P blender/landmarks_tr/test_occlusion.py
```

The close model bakes ambient occlusion into vertex colour and uses tiled, normal-mapped relief. Its middle tier keeps the hollow gallery geometry. At long distance the silhouette uses solid colours only. The Draco test uses the asset tools' dependencies and checks the individual supports, faces, fountains and finial in the compressed mesh.
