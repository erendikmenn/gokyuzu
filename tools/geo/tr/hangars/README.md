# Türkiye civil hangar details

This offline step adds a child to each existing civilian hangar or cargo-depot anchor at five airports. The roots keep their own ground sampling and shadows. It uses the existing building materials, including window strips from the current lit facade texture. No new textures, light sources, simulation hooks or map entries are required.

| Field | Hangars | Cargo depots | Additional triangles |
| --- | ---: | ---: | ---: |
| LTAC | 19 | 0 | 7,352 |
| LTBJ | 12 | 0 | 3,486 |
| LTBA | 22 | 2 | 10,280 |
| LTFM | 6 | 0 | 3,702 |
| LTFJ | 5 | 1 | 3,984 |

The five field IDs are explicit. A sixth field in the game's manifest is ignored. Run this step after the base building export and before packaging. If a terminal layer has already been added to those GLBs, use those files as the inputs to this step.

## Build and verify

Use Node with the locked dependencies from `npm ci --prefix tools/assets` and the shared `tools/geo/airport-detail.mjs` writer. Set `ROOT` to a **private copy** of the game root. It needs the matching `<icao>.json`, `<icao>_buildings.glb` and `shared/` texture folders under `assets/tr/airports` for LTAC and LTBJ and `assets/ist/airports` for the three İstanbul fields.

```sh
node tests/tr-hangars.test.mjs
node tests/tr-hangar-assets.mjs "$ROOT"
node tools/geo/tr/hangars/build.mjs --root "$ROOT" --dry-run > "$ROOT/hangars-plan.json"
node tools/geo/tr/hangars/build.mjs --root "$ROOT" --expected "$ROOT/hangars-plan.json" > "$ROOT/hangars-result.json"
node tools/geo/tr/hangars/build.mjs --root "$ROOT" --expected "$ROOT/hangars-result.json" --dry-run
```

The asset test expects the files before this layer. It builds temporary copies to verify decoding, finite coordinates, valid indices, the source binary prefix, existing children and materials, triangle budget, independence from the manifest and safe repetition. The CLI validates all expected source hashes before replacing files. A successful repeat should show `changed: false` for each field. For a subset, supply the same `--only ltac,ltbj` on both the planning and application commands.

When another layer or exporter changes an input, make a fresh plan against the replacement files. The `signature` in each result identifies this artwork independently of the final GLB hash. To revise the artwork use fresh pre-hangar inputs. Copying a hangar-only GLB onto a terminal build would discard that build.

## Visual studies

The repeated skylight banks draw on [the public Sabiha Gökçen civil maintenance project photographs](https://www.yda.com.tr/ydagroup/sabiha-gokcen-havalimani-havacilik-bakim-onarim-ve-modifikasyon-merkezi-istanbul/). [Ankara's civil aviation hangar](https://www.btk.gov.tr/en/news/genel-havacilik-hangari-ankara-da-acildi) informed the metal surrounds and raised lit strips. The proportions and small bay plaques follow [civil hangar door examples](https://championdoor.com/en/products/hangar-doors). The geometry and decorative numbering are original to the game. No reference photographs were bundled.
