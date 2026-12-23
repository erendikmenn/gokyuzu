# KAAN · Gökyüzü

This is an original, flight-only game model. The exterior was drawn from public photographs of the grey first-flight aircraft. The contours, stylised lettering, livery strokes, panels, moving geometry and painted atlases are authored in code. No reference photograph, manufacturer's artwork, third-party mesh or game texture is distributed. Names and national markings identify the depicted subject. They imply no endorsement.

## Measurements

Seven photographs of the TRT gallery (second flight) were solved together as cameras round one aircraft: position, direction and focal length of each, and the place of every landmark seen in at least two of them. The published span sets the scale; `form.mjs` and its neighbours keep the units of the solution, and `resize` in `fit.mjs` brings the finished parts, pilot included, to 13.4 m. Points kept out of the solution land 1 to 10 pixels from where the photographs show them (images 1200 pixels wide). The hull, the flying surfaces, the intakes and the gear in `form.mjs` and `gear.mjs` go through these points; the paint in `skin.mjs` was read off the same photographs after unwrapping them onto the model. Wheels on the ground, metres:

| | model | [published](https://www.tusas.com/en/products/aircraft/indigenous-development/tf) |
|---|---|---|
| span | 13.4 | 13.4 |
| length, nose cone to tail / with the prototype's air data boom | 20.5 / 21.9 | 20.3 |
| height over the fins | 4.99 | 5 |
| wing, its edges drawn on to the centre line | 69 m² | 71.6 m² |
| wheelbase / track | 6.09 / 2.89 | – |

Not published, so estimated: the inside of the wheel wells, the doors' hinge lines, the nozzle's travel (from the F110 family), the control surfaces' angles, and in `src/aircraft/kaan/spec.js` everything marked "est.".

The [Anadolu Agency flight gallery](https://www.aa.com.tr/tr/pg/foto-galeri/turkiyenin-milli-muharip-ucagi-kaan-ilk-ucusunu-gerceklestirdi/0) informed the overall profile in the air. The [TRT gallery of the second flight](https://www.trthaber.com/foto-galeri/milli-muharip-ucak-kaan-ikinci-kez-gokyuzu-ile-bulustu/64662.html) provided front, side, open-canopy and rear views. The wide display and dark shroud take visual cues from [TRT's public simulator gallery](https://www.trthaber.com/foto-galeri/turk-pilotlar-kaan-icin-hazirlaniyor/57171.html) and [Anadolu's simulator photography](https://www.aa.com.tr/tr/savunma-sanayisi/turk-pilotlari-milli-muharip-ucak-kaan-icin-simulatorle-ucus-egitimi-yapiyor/2921310). The panel layout and instruments are a fictional design, with civil flight data from the game.

## Build

Run from the repository root with Node, the game dependencies and the pinned asset tools.

```sh
npm ci --prefix tools/assets
node tools/assets/setup.mjs
node tools/assets/kaan/build.mjs
node tools/assets/textures.mjs --only aircraft/kaan/
node tools/assets/textures.mjs --check
node tests/kaan.test.mjs
node tests/airshow-rig.test.mjs
```

The generated files are under `assets/aircraft/kaan`. They are deliberately outside Git. The stand-in shown until the full model has arrived is cut from it by `lib/airframe-standin.mjs`: the same outline, a 1K copy of the skin, and the landing gear on its own hinges. The player model has a lightweight cabin for exterior views, named hinge groups, shadows, working lights, and three ground contacts. `lib/airframe-relief.mjs` turns the panel lines of `skin.mjs` into a normal and a roughness map; `textures.mjs` leaves both out of the phone copy. `lib/airframe-bay.mjs` cuts the wheel wells out of the finished belly and turns the cut pieces into the doors; the outlines are in `skin.mjs`, which also paints their gaps. The doors shut again behind the lowered legs, as on every photograph with the gear down. The flight deck keeps its own shape; `fit.mjs` lowers the finished cabin into the measured hull. Use `--preview` on the build command for uncompressed GLBs for offline rendering. Re-run the regular build and texture steps before publishing.

## Cockpit gallery

Start the local game with `node tools/serve.mjs`. With Playwright Chromium installed, run `node tools/assets/airshow/gallery.mjs kaan 5173` from another terminal, using your chosen port. The script writes 1920×1080 day and night views to `renders/aircraft/kaan`. It flies over İstanbul with live screens and the ordinary cockpit camera. The HTML controls are hidden during capture. The world streams while the aircraft moves, so successive frames can differ slightly. Run `node tools/make_gallery.mjs` once all exterior and cockpit images are in place.
