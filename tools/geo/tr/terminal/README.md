# Civil terminal details

The offline generator adds a visual layer to the existing airport building GLBs. It reads each airport's surveyed footprint, places details under the original scene anchors, and reuses the game's terrain drape, shadow proxy, merged materials and day/night controls. The new geometry has no independent collision or interaction data. Runways, taxiways, stand positions, other structures and airport JSON are unchanged. The selection contains exactly five commercial fields.

## Visual references

All meshes and lettering are procedural. No photographs or third-party models are embedded. The roof shapes, subdivisions, signs and colours are artistic interpretations for flight views. Clearances and decorative heights are approximate. Some elevated features sit several metres above the existing simplified collision envelopes.

- **LTFM** uses the arched curtain walls, ribbed soffits and flared columns shown by [Grimshaw](https://grimshaw.global/projects/aviation/istanbul-new-airport/), [Haptic](https://hapticarchitects.com/istanbul-airport/) and the [façade contractor](https://www.metalyapi.com/projects/istanbul-airport). The model follows the original 32 × 30 m roof grid with 257 skylights. Gate boxes follow 56 existing pier intersections. One recorded bridge starts 57 m from the nearest pier. It keeps its current position and has no new connection across the apron.
- **LTFJ** takes its seven-bay entrance rhythm, metal trim and curved canopy from [Tekeli Sisa](https://tekelisisa.com/portfolio/sabiha-gokcen-uluslararasi-havalimani/?lang=tr). A single opaque patinated finish serves both roofs, with subdued night emission.
- **LTBA** follows the former [international terminal](https://www.architectmagazine.com/project-gallery/istanbul-ataturk-airport-international-terminal/) and [departure hall](https://enmar.com.tr/tr/projeler/ataturk-havalimani-yeni-dis-hatlar-terminali-katli-otopark-projesi). The steel-and-glass grid uses 24 m spacing. The existing boarding fingers are part of the perimeter. The current game survey has no movable bridges here.
- **LTAC** takes the sweeping concourse, secondary roof and bands of transverse skylights from [Ercan Çoban Architects](https://www.ecmimarlik.com/works/esenboga-international-airport-terminal-building-and-parking).
- **LTBJ** follows the vaulted hall, four light wells, diamond roof lights and folded canopy from [Arkitera's terminal study](https://www.arkitera.com/proje/adnan-menderes-havalimani-ic-hatlar-terminali/), its [aerial perspective](https://www.arkitera.com/wp-content/uploads/2015/03/016-AMIH-013.jpg-1024x332.jpeg) and the [airport terminal plan](https://cdn.adnanmenderesairport.com/files/1523883099_gidis1.pdf).

The existing airport and bridge outlines originate with [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The generator preserves the two original terrain anchors at each split bridge. A glazed vertical connection closes the visible gap between a fixed link and its rotunda when their apron elevations differ. The test cases include a 5.56 m difference at Ankara.

## Build

Run from a private game checkout with the base airport GLBs and the corresponding JSON. Install the asset tools with `npm ci --prefix tools/assets`. Use the existing texture pipeline first so that all shared KTX2 references are final.

```sh
node tools/geo/tr/terminal/build.mjs --root . --dry-run
node tools/geo/tr/terminal/build.mjs --root .
node tools/geo/tr/terminal/build.mjs --root . --check
node --test tests/airport-detail.test.mjs tests/tr-airports.test.mjs tests/tr-terminals.test.mjs
```

`--only ltfm,ltfj` limits the selection. `--check` exits unsuccessfully for missing details. The tool preflights the entire requested selection, then writes each changed GLB atomically. Repeat builds of the same layer are idempotent. The input may already have a separate hangar layer. If updating an older terminal revision, start with the airport GLB from before the terminal layer was applied, preserving or reapplying other layers as needed.

For a transfer between private checkouts, record the deterministic instructions with `--dry-run --record /tmp/terminal-signatures.json` at the source. At the destination use `--expect /tmp/terminal-signatures.json`. The comparison covers the generated geometry and placement without requiring the complete GLB to share a file hash. The generator appends Draco primitives and child nodes, leaving the old binary payload in place. No texture recompression is needed.

After all layers and the airport catalogue are final, refresh shared prewarming and the regional source signatures in the normal prepared geo environment.

```sh
node tools/assets/packs.mjs --maps ist --only prewarm
python tools/geo/tr/package.py
node tools/assets/packs.mjs --maps ist,tr --check
```

| Airport | Additional triangles, including repeated placements | Additional bytes on the original pack | Additional colour draws |
|---|---:|---:|---:|
| LTFM | 20,226 | 121,128 | 0 |
| LTFJ | 12,328 | 86,280 | 1 |
| LTBA | 15,236 | 103,704 | 0 |
| LTAC | 9,948 | 75,108 | 0 |
| LTBJ | 12,220 | 96,476 | 0 |

## Verify in the game

For baseline comparisons save only the five original `*_buildings.glb` files, using `/tmp/airport-base/ist/` for LTFM, LTFJ and LTBA and `/tmp/airport-base/tr/` for LTAC and LTBJ. Serve the prepared checkout with `node tools/serve.mjs 5173 --loopback`. In another terminal run the desired cases.

```sh
node tests/tr-terminals.mjs 5173 --shots /tmp/terminal-qa --baseline /tmp/airport-base
node tests/tr-terminals.mjs 5173 --shots /tmp/terminal-qa
node tests/tr-terminals.mjs 5173 --shots /tmp/terminal-qa --night --mobile
node tests/tr-terminals.mjs 5173 --shots /tmp/terminal-qa --flight --baseline /tmp/airport-base
node tests/tr-terminals.mjs 5173 --shots /tmp/terminal-qa --flight
```

The silent test harness uses the regional map, cinematic look and the main-thread simulator. `--flight` measures an unpaused A320 cockpit pass at each field. Use `--ms 4050` to adjust sampling time, `--ids ltac,ltbj` to select fields and `--views overview,apron,land,roof,bridge` for additional fixed views. The output includes full metrics. Compare `perf.perSec.drawnFps` and `perf.perSec.perDrawn` for devices with frame pacing. The touch profile runs at 844 × 390 on the same host GPU and does not establish physical phone performance.
