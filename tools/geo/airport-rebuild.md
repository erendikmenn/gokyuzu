# Refit the six SF and İstanbul airport copies offline

Start in the project root with private copies of the two `airports/` directories,
the matching read-only terrain tiles and the local Draco encoder. The Alameda
input here is the older build with two fence rings and 300 m overruns. Use the
original building GLBs with their terminal and hangar layers in place.

Keep the input pairs together. Take this snapshot **once**, before the first
pass. Run in Bash or Zsh.

```sh
mkdir -p .cache/before/{sf,ist}/airports
cp -n assets/sf/airports/{ksfo,koak,kngz}.{json,bin} .cache/before/sf/airports/
cp -n assets/ist/airports/{ltfm,ltfj,ltba}.{json,bin} .cache/before/ist/airports/
cp -n assets/ist/airports/{ltfm,ltfj,ltba}_buildings.glb .cache/before/ist/airports/
```

Repeat the following commands from that snapshot. The refiner preserves the
destination layout except for array offsets and lengths and Alameda's fence.
The footings tool recognises an identical existing layer. If changing terrain,
restore the original GLBs from the snapshot before rebuilding the footings.

```sh
node tools/geo/airport_refine.mjs --map sf --src .cache/before/sf/airports --icao ksfo,koak,kngz --legacy-kngz --apply
node tools/geo/airport_refine.mjs --map ist --src .cache/before/ist/airports --icao ltfm,ltfj,ltba --apply
node tools/geo/airport-footings.mjs ltfm ltfj ltba
node tools/assets/airport_pack.mjs --packs-only sf ist
node --test tests/airport-*.test.mjs tests/slices.test.mjs
```

For a fresh single-fence build from `airports_kngz.py`, omit `--legacy-kngz`.
The legacy option reconstructs the 75 m and 60 m overruns, shoulder ends,
chevrons and continuous perimeter in the 06/24 runway frame.

Keep each field's `<icao>.json`, `<icao>.bin` and `packs/<icao>.bin` together.
Include all three İstanbul `<icao>_buildings.glb` files with their layouts.
The pack-only command verifies decompression against the originals and prints
the new `airports.geo` entries. It leaves the map-level `packs.json` files
untouched. A full asset build also needs the updated source hashes in SF,
İstanbul and the Türkiye aliases for İstanbul.
