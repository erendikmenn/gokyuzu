# Gökyüzü · Ayaz 035

Original F-35A airshow art for the game, with an invented Gökyüzü demonstration
livery. Lettering, panels, markings, the shaded canopy, pilot and moving
geometry are authored in this repository. The three-dimensional artwork is an
illustration. All flying characteristics are fictional gameplay choices.

The proportions and colours were studied from public photographs. The
[airshow close-up](https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-35A_Lightning_II_Royal_Norwegian_Air_Force_5208_5D4_2380_%2853921025875%29.jpg)
shows the warm canopy tint. The [Houston flyover](https://commons.wikimedia.org/wiki/File:F-35A_Lightning_II_at_the_Wings_Over_Houston_Airshow.jpg)
informed the silhouette seen from behind. The [departure photograph](https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-35A_Lightning_II_Royal_Norwegian_Air_Force_5208_5D4_1811_%2853921026085%29.jpg)
was useful for the overall stance. The [Top Gear exhibition gallery](https://www.topgear.com/car-reviews/lockheed-martin/f-35-lightning/interior) and [simulator overview](https://newatlas.com/f-35-full-mission-simulator/18442/) informed the shading, dark panoramic screen and contrast of the sidewalls. The instrument artwork, trim and motion are designed for this game. No photographs, third-party paint maps or
meshes are included. The game has no affiliation with the manufacturer.

## Build

From the repository root with Node, the game dependencies and pinned asset tools installed, run

```sh
npm ci --prefix tools/assets
node tools/assets/setup.mjs
node tools/assets/f35/build.mjs
node tools/assets/textures.mjs --only aircraft/f35/
```

The binary art lives under `assets/aircraft/f35` outside Git. Pass
`--preview` to the build script for local inspection of uncompressed GLBs.
Run the regular build again before distribution. `lib/airframe-standin.mjs`
cuts the stand-in shown until the full model has arrived from the same
exterior, with a 1K skin and working landing gear. The full model shares a single painted
atlas between all moving surfaces and has a separate pilot and tyres.

The outline follows published photos of the F-35A, at its 4.38 m height. Keep the
spine between z -1.5 and -.6: the refuelling slipway is laid on it.

`lib/airframe-relief.mjs` turns the panel lines of the livery into a normal and a
roughness map. `textures.mjs` leaves both out of the phone copy.

`lib/airframe-bay.mjs` cuts the wheel wells out of the finished belly and turns the
cut pieces into the doors. Their outlines are in `livery.mjs`, which also paints
the gaps.

## Gallery

Run `blender -b -t 8 --python-exit-code 1 -P blender/aircraft/airshow/render.py -- f35`
for the apron views. With the game served locally and Playwright available,
`node tools/assets/airshow/gallery.mjs f35 5173` captures the live displays from
the pilot's viewpoint in daylight and at night. Update the gallery index with
`node tools/make_gallery.mjs` once all captures are ready.
