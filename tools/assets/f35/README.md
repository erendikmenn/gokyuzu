# Gökyüzü · Ayaz 035

Original F-35A airshow art for the game, with an invented Gökyüzü demonstration
livery. Lettering, panels, markings, the shaded canopy, pilot and moving
geometry are authored in this repository. The three-dimensional artwork is an
illustration. The flight model follows published figures: they are listed with their
sources in `src/aircraft/f35/spec.js` and checked by `tests/f35-flight.test.mjs`.

The proportions and colours were studied from public photographs. The
[airshow close-up](https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-35A_Lightning_II_Royal_Norwegian_Air_Force_5208_5D4_2380_%2853921025875%29.jpg)
shows the warm canopy tint. The [Houston flyover](https://commons.wikimedia.org/wiki/File:F-35A_Lightning_II_at_the_Wings_Over_Houston_Airshow.jpg)
informed the silhouette seen from behind. The [departure photograph](https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-35A_Lightning_II_Royal_Norwegian_Air_Force_5208_5D4_1811_%2853921026085%29.jpg)
was useful for the overall stance. Close photographs of the
F-35A in the Dayton museum (cybermodeler.com, `aircraft/f-35/images/dayton_f-35a_*.jpg`) served for looking at details: the
sawtooth coating edges, the canopy bow, the wheels and the nozzle. The stance, the landing gear with its doors and the
line of the spine follow public-domain photographs of the U.S. Air Force (dvidshub.net, images 4632729, 5745288, 8241984,
9264783 and 6297058); the wheel track and wheel base are cited in `src/aircraft/f35/spec.js`. The [Top Gear exhibition gallery](https://www.topgear.com/car-reviews/lockheed-martin/f-35-lightning/interior) and [simulator overview](https://newatlas.com/f-35-full-mission-simulator/18442/) informed the shading, dark panoramic screen and contrast of the sidewalls. The instrument artwork, trim and motion are designed for this game. No photographs, third-party paint maps or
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

Each wing carries one flaperon (`ctl_flaperon_*`) and no aileron. The fifteen nozzle flaps
are one mesh (`nozzle_flaps`), modelled half open; the game adds a morph target that opens
and closes them. In the cockpit `cockpit_gear` is the gear handle and `cockpit_arch` the lining of the
canopy bow (`arch.mjs`), which opens with the canopy. Hands, forearms and upper arms come from the kit
of every cockpit (`tools/assets/crew`) in this pilot's colours; `pilot.mjs` sews the seams and the
pocket on them. The game joins everything that moves into one draw per material. The panoramic display and
the helmet symbols are drawn by `src/avionics/f35.js`; `src/aircraft/f35/helmet.js` hangs the
symbols in front of the pilot. The eye point must not move.

The standard paint shows no national marks. Those belong in livery packages.

The outline follows published photos of the F-35A, at its 4.38 m height. The refuelling
slipway is laid on the spine at z -.92: whoever moves the spine there also corrects its
height and slope in `src/refuel/receivers.js`.

`lib/airframe-relief.mjs` turns the panel lines of the livery into a normal and a
roughness map. `textures.mjs` leaves both out of the phone copy.

`lib/airframe-bay.mjs` cuts the wheel wells out of the finished belly and turns the
cut pieces into the doors. Their outlines are in `livery.mjs`, which also paints
the gaps. There are two nose doors, and in each flank a small door beside the leg
(`gear_door_main_*`) and a long one over the wheel (`gear_door_wheel_*`). A main leg swings
forward and inward and lays its wheel flat; the long door is open only while it passes
(`mainLeg` in `src/aircraft/f35/model.js`).

## Gallery

Run `blender -b -t 8 --python-exit-code 1 -P blender/aircraft/airshow/render.py -- f35`
for the apron views. With the game served locally and Playwright available,
`node tools/assets/airshow/gallery.mjs f35 5173` captures the live displays from
the pilot's viewpoint in daylight and at night. Update the gallery index with
`node tools/make_gallery.mjs` once all captures are ready.
