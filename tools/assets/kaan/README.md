# KAAN · Gökyüzü

This is an original, flight-only game model. The exterior was drawn from public photographs of the grey first-flight aircraft. The contours, stylised lettering, livery strokes, panels, moving geometry and painted atlases are authored in code. No reference photograph, manufacturer's artwork, third-party mesh or game texture is distributed. Names and national markings identify the depicted subject. They imply no endorsement.

The [Anadolu Agency flight gallery](https://www.aa.com.tr/tr/pg/foto-galeri/turkiyenin-milli-muharip-ucagi-kaan-ilk-ucusunu-gerceklestirdi/0) informed the overall profile in the air. The [TRT gallery of the second flight](https://www.trthaber.com/foto-galeri/milli-muharip-ucak-kaan-ikinci-kez-gokyuzu-ile-bulustu/64662.html) provided front, side, open-canopy and rear views. The wide display and dark shroud take visual cues from a [public simulator gallery](https://www.trthaber.com/foto-galeri/turk-pilotlar-kaan-icin-hazirlaniyor/57171.html). The panel layout and instruments are a fictional design, with civil flight data from the game.

## Build

Run from the repository root with Node, the game dependencies and the pinned asset tools.

```sh
npm ci --prefix tools/assets
node tools/assets/setup.mjs
node tools/assets/kaan/build.mjs
node tools/assets/textures.mjs --only aircraft/kaan/
node tools/assets/textures.mjs --check
```

The generated files are under `assets/aircraft/kaan`. They are deliberately outside Git. The distant version is a single opaque primitive with vertex colours. The player model has a lightweight cabin for exterior views, named hinge groups, shadows, working lights, and three ground contacts. Use `--preview` on the build command for uncompressed GLBs for offline rendering. Re-run the regular build and texture steps before publishing.
