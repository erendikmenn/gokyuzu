# LTBA visual apron

This offline step addresses terrain breaking through the apron in the two maps that load İstanbul's LTBA files. It reads the existing 8 m İstanbul height grid. The original 40 m pavement cells can interpolate below a hill even when every sampled corner starts 5 cm above ground.

The tool selects triangles where the surface penetrates that clearance. It compares the two piecewise-linear surfaces at cell corners and edge crossings, including the terrain diagonals. Adjacent triangles share their new boundary samples. Both signs of the error matter inside a repaired face, since a chord above a hollow could hide paint or a parked wheel.

## Rebuild

Set `ROOT` to the private export before this step. It needs `assets/ist/airports/ltba.{json,bin}`, `assets/ist/terrain/index.json` and the local height groups under `assets/ist/terrain/hz/8/`. The integration test reads the original checkout's regional terrain and airport inputs. Use a separate empty `DELTA` directory. Node uses the existing game sampler and does not need a package installation for this tool.

```sh
node tests/tr-apron.test.mjs
node tests/tr-apron-assets.mjs
mkdir -p "$DELTA"
node tools/geo/tr/apron/build.mjs --root "$ROOT" > "$DELTA/plan.json"
node tools/geo/tr/apron/build.mjs --root "$ROOT" --expected "$DELTA/plan.json" --out "$DELTA" > "$DELTA/result.json"
cmp "$DELTA/plan.json" "$DELTA/result.json"
```

Without `--out` the tool only previews. When `--expected` is present it checks both input and output hashes. A repeat accepts an identical pair in the output directory and refuses a conflicting file.

## Package

1. Finish any building steps whose source hashes refer to the original LTBA JSON.
2. Apply the two generated files under `$DELTA/assets/ist/airports/` together to an unpublished package and check the output SHA-256 values. Keep the old pair together for rollback.
3. Refresh package hashes and caches after the pair has been installed. Check the same view in Türkiye and İstanbul.

The pair must stay together because the lengths of `surf.apron.p` and `surf.apron.i` change. The bytes before those arrays and after them stay identical. The later array offsets move in the JSON. Existing runway, taxiway, paint and light values are preserved. There are no terrain, flight, shader, draw-call or physics changes.

On the current export, 263 out of 3,342 apron triangles intersect the terrain. Another 81 need shared edge cuts to prevent cracks. The other 2,998 keep the exact same indices. The result adds 2,204 vertices and 4,324 triangles, or 43,576 bytes on disk.
