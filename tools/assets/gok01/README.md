# GÖK‑01

GÖK‑01 is an original fictional civil service jet for the arcade challenge. The mesh is a static in-flight exterior. Its twin nacelles, cockpit glazing, swept wings, livery, lettering and sunbird emblem are generated here. No photographs, font files, audio, action tracks or external models are used.

## Rebuild

Use the repository's existing [asset toolchain](../README.md). From the repository root, run the generator and then the decoded asset checks.

```sh
node tools/assets/gok01/build.mjs
node tools/assets/gok01/test.mjs
```

Generated files are local build outputs under `assets/tr/support/`. Copy both files together when preparing a release. Desktop and mobile use the same files. Both are ready to load through the game's standard glTF loader.

| Asset | Triangles | Primitives | Embedded textures |
| --- | ---: | ---: | --- |
| `gok01.glb` | 29,185 | 9 | Four prefiltered KTX2 maps |
| `gok01_lod.glb` | 2,219 | 3 | Four small indexed PNG maps |

The frame is +Y up and −Z forward. The origin lies halfway along the fuselage at its centreline. The span is about 49.5 m and the length is about 48.2 m. Both detail levels are aligned at unit scale. Use the near model for views within 300 game metres.

The near generator bakes ambient occlusion into vertex colours. The lit windows and tail are painted into emissive maps. Distance artwork preserves the gold chevrons and the registration at lower resolution. The tests decode Draco geometry and KTX2 textures before checking the mesh, dimensions, orientation, memory and transfer budgets, then validate the uncompressed glTF data.
