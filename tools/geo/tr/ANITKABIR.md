# Anıtkabir

`blender/landmarks_tr/anitkabir.py` creates the geometry in metres.
`memorial_surfaces.py` generates the stone, inlays, cloth, planted avenue and column uplighting.
`memorial_reliefs.py` builds two original reliefs with a shared normal atlas.

## References and interpretation

- The [official site](https://www.anitkabir.tsk.tr/02_insaasi/anit_blok_hakkinda.html) gives the 262.20 × 12.80 m avenue, 26 approach steps, paired lions, 129 × 84.25 m ceremonial square, 373 inlays, 42 steps and 14.40 m column height.
- The [Ministry of Culture and Tourism](https://www.ktb.gov.tr/TR-96392/anitkabir.html) and [Chamber of Civil Engineers](https://www.imo.org.tr/Eklenti/7177%2Ckamu-binalaripdf.pdf?0=#page=20) inform the materials and massing. The lower podium uses a 72 × 52 m rectangle.
- [Anadolu Agency aerial images](https://www.aa.com.tr/tr/pg/foto-galeri/ataturkun-ebedi-istirahatgahi-anitkabirde-farkli-bir-yolculuk/0) and the [overhead view](https://www.aa.com.tr/tr/turkiye/msb-anitkabirin-havadan-cekilmis-goruntulerini-paylasti-/2122282) guided the setbacks, lead roof, ten bowls and pale stair forecourt.

No photographic artwork or third-party meshes enter the build. The exact distribution of the four-colour rug motifs, carved figures, roof seams, gardens, distances between piers and light washes are visual approximations. There is no legible reproduction of inscriptions. The interior is a shallow sightline through the outer gallery, designed for views from an aircraft.

## Rebuild and verify

From the repository root with the local Blender, texture toolchain and regional data already installed, run

```sh
blender -b --factory-startup --python-exit-code 1 -P blender/landmarks_tr/sites.py -- anitkabir
node tools/assets/textures.mjs --only tr/landmarks/anitkabir --jobs 3
PYTHONPATH=tools/geo/tr .venv/bin/python -c 'import package; package.merge_landmarks()'
node tests/tr-anitkabir.test.mjs
node tests/tr-landmarks.test.mjs
```

The camera distance is measured from the bounds. The detailed and intermediate versions switch at 1,320 and 8,500 metres at normal landmark scale. The distant version uses only plain materials. Both active cities retain separate 100k near budgets including all far sites of the other city. All six distant models together stay below 5k triangles. The geometry check counts the actual decoded risers, carved bodies, column faces and tiled UV area after Draco compression.
