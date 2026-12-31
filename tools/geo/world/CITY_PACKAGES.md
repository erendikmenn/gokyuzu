# Additional regional city and airport data

The World worker already reads compressed OpenMapTiles vectors at zoom 14. This
builder adds indexed ranges for locations that have no packaged vector page. It
leaves every existing key intact and rejects tiles intersecting the original
İstanbul or San Francisco bounds. Its output can be merged with terrain deltas.
It writes no game files and performs no deployment.

## Inputs and attribution

* Use a local OpenMapTiles PMTiles v3 archive (gzip MVT) or a dated
  [OpenFreeMap full planet export](https://github.com/hyperknot/openfreemap#full-planet-downloads).
  The build reads byte ranges of the export. It never bulk-fetches the public
  interactive tile API. The retrievable versions are listed in
  [the archive index](https://btrfs.openfreemap.com/files.txt).
* Credit [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://openmaptiles.org/),
  data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
  Keep the modified vector database under ODbL 1.0. For public distribution make the
  database or its reproducible changes available under that licence. The aircraft
  and other game assets are separate.
* The optional global plan uses the local Turkish town catalogue, the current
  [OurAirports](https://ourairports.com/data/) world-directory revision, the
  [reviewed Türkiye strips](TURKIYE.md) and the
  public domain [Natural Earth populated places](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/)
  simple 1:10m ZIP. City names and positions prioritize downloads. They never
  substitute generated shapes for a missing building or airfield.

`city_plan.airport_fields` and `region_packs.airport_sites` share the reader's
reviewed runway table and check the revision and airport owner. This matters
when the packed OurAirports tile has no located ends. The plan keeps the original
airport id and centre. The terrain plan also includes physical ends. Rebuild a
stale plan from its inputs before generating additional pages. A successful plan
does not guarantee that the upstream archive contains a usable tile at each site.

## Build

An index that holds `survey52` or `planet53` also needs `--archive`, and the check needs
the archive folder as its third argument. See "Whole cities on top of a nested archive".

From the project root, use an isolated Python environment. The game check uses
the same Node packages as the World worker. Replace BASE with the active input index.

```sh
python3 -m pip install pmtiles==3.8.2 requests==2.34.2 pyshp==3.2.0
D=.cache/world-city
BASE=.cache/world-stage/map.json
mkdir -p "$D"
curl -fL https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_populated_places_simple.zip -o "$D/places.zip"
python3 tools/geo/world/city_plan.py "$D/places.zip" .cache/world-airports "$D/plan.json" --pilot 610 1700
python3 tools/geo/world/city_packages.py 20261220_080001_pt "$BASE" "$D/plan.json" "$D" --limit 285000000
node tools/geo/world/check-city-packages.mjs "$BASE" "$D"
python3 tools/geo/world/test_city_packages.py
```

Omit `--pilot` to generate the full priority list. The first pilot parameter keeps
square neighbourhoods for that many locations. Up to the second threshold,
remaining airfields contribute their centre tile. All domestic areas remain
eligible even after that threshold. For specific areas supply your own ordered
JSON list, for example

```json
[{"name":"Ankara","lat":39.925,"lon":32.849,"radius":2},
 {"name":"KJFK","lat":40.639,"lon":-73.778,"radius":1}]
```

Radius 1 selects 3 × 3 tiles. Radius 2 selects 5 × 5. These are the same sizes
as the compact and desktop windows. The planner wraps at the antimeridian and
follows the worker's 84.95° latitude limit. For long approaches include extra
positions along the approach. The plan is a list of centres, not a claim of
complete metropolitan coverage.

The byte limit covers selected payload ranges, including small gaps between
coalesced neighbours. The compressed directory is cached separately (about
98 MB for this version). The first pass through a source creates a versioned
cache. The builder keeps three requests in flight by default, permits at most
four, and stops on HTTP errors. Retry with the same inputs to reuse completed
pages. Run with `--cached` for an offline rebuild of available pages. For a
second pass, merge the first delta into BASE, select a fresh output directory,
and set `--cache "$D"` to reuse the directory and vector cache.

## Whole cities on top of a nested archive

Since `compact22` most vector pages are not rows of map.json. They sit behind its
`survey52` and `planet53` records. Counting `osm/` rows therefore understates the
coverage. A direct row also wins over both in the reader, so a supplement must
never repeat their pages. Pass the archive folder (the one with `map/`) and the
builder skips everything the game can already read. The archive is only read.

`metro_plan.py` lists the tiles whose centre lies within `km` of each city, plus 6 km
around the chosen airports (ICAO codes) and both 20 km finals of each located runway.

```sh
ARCHIVE=/path/to/compact22
echo '[{"name":"Paris","lat":48.8566,"lon":2.3522,"km":30,"airports":["LFPG","LFPO"]}]' > "$D/areas.json"
python3 tools/geo/world/metro_plan.py "$D/areas.json" .cache/world-airports "$D/plan.json"
python3 tools/geo/world/city_packages.py 20261220_080001_pt "$ARCHIVE/map.json" "$D/plan.json" "$D/out" \
  --cache "$D" --archive "$ARCHIVE" --limit 1000000000
node tools/geo/world/check-city-packages.mjs "$ARCHIVE/map.json" "$D/out" "$ARCHIVE"
python3 tools/geo/world/test_metro_plan.py
```

`out/map.json` is the base index plus the new rows. No existing row changes. The
check confirms this, and asks the live reader that no new page was already served.
Per area, `coverage.json` counts tiles that were `already` served, `added`, `absent`
from the source, `empty` (no layer the game draws, such as open desert) and
`skipped`: over the byte limit, or not downloaded yet in a `--cached` run. An area is
complete when `skipped` is 0. To see the size first, run once with `--limit 0`. That
fetches the directory only. Then repeat with `--cached` and the real limit, and read
the `bytes` value. Always build into a clean folder outside the archive.

`planet53` of `compact22` ends at z14 Hilbert address 226996306. The rest starts at
40.98° N and 0° E, so it includes Barcelona and Rome. It reaches 90° E south of
66.5° N and further east above that. Most of 33.75° to 45° E up to about 55.8° N is
present. Elsewhere in it, pages exist only where a supplement or `survey52` adds them.

## Verification and scope

Only the layers used by the day, night, city and airport builders are retained.
The source geometry and IDs are preserved. The compiler writes immutable
SHA-256-addressed blocks of at most 6 MiB, plus `pages.json` mapping each
`osm/x-y` to its block, start byte and length. `coverage.json` records the base
hash and per-site counts. Sites can share tiles, so count unique keys in the
delta for total coverage. Empty tiles and pages without useful layers do not
override a live fallback. Keep the source cache and audit files off the server.

The Node check reads every range with the actual dense worker geometry builders,
checks hashes, positions, indices, atlas attributes and duplicate keys, and
reports per-page counts in `geometry.csv` plus totals in `geometry.json`.
The values describe clipped, budgeted game geometry before runway/landmark
exclusions and any device-specific culling. A page containing taxiways is not
a complete airport. A tile containing building coordinates is not a surveyed
3D city. Flight rendering and transition timing are separate tests.

The optional building-layout.mjs audit exports per-cell CSV with facade and
roof identifiers, local coordinates, base, height and lighting seed. Plan
geometry remains in the source MVT. The player never downloads a second
layout file or replaces an outline with a template.

## Distant silhouettes

Beyond a few kilometres the game draws the `skyline52` pages, not the z14 tiles.
A tile without a cell there disappears with distance. `skyline-pack.mjs` reads only
direct `osm/` rows, so it misses every tile behind `survey52` and `planet53`. After
adding tiles or planet leaves, fill the gaps with

```sh
node tools/geo/world/skyline-fill.mjs STAGE OUTPUT --with TILES --with PLANET
node tools/geo/world/check-skyline.mjs OUTPUT
```

STAGE holds `map.json` and `map/` and is only read. Each `--with` folder is an
unpublished supplement with a `pages.json` (tiles or earlier skyline pages) or a
`planet.json` (new `planet53` record). Publish it before or together with the result.
Published cells keep their bytes: the tool reads every written page back, compares it
with the stage and stops if one differs. It also stops if a supplement loses a published
cell, or brings another tile under one, because the ranks in a cell belong to one tile.

It packs all tiles of a supplement's `pages.json`, and other tiles of at least
`--min-bytes` (4,000) that have `--blocks` (100) silhouettes or a silhouette of
`--tower` (80) metres. Smaller tiles are not opened. A limit of
40,000 left gaps in Shenzhen, Dubai and Nanjing, 10,000 still missed skyscrapers in
new districts of Nanjing and Tianjin. A lower limit needs more memory. So does
`--rebuild`: start it with `node --max-old-space-size=8000`.

`--rebuild` packs all published cells again from their current tiles and adds the missing
ones. Use it after a change to tiles, `skyline-layout.mjs` or the height corrections.
A page on which nothing is left is listed under `removed` in `source.json`, because the
game refuses an empty page. `skyline_index.py` then writes `survey52` with the new pages
in place of all old ones, and a `map.json` without direct skyline rows:

```sh
python3 tools/geo/world/skyline_index.py STAGE/map.json STAGE/map OUTPUT INDEX
```

Start from the `map.json` that is served at that moment, with the tiles of the
supplements merged in. Then copy the `.bin` files of OUTPUT and INDEX to `map/`.
Do not run `skyline-pack.mjs --updates` on pages this tool has filled: it reads only
direct rows and would drop the other cells of the page.

Without `--rebuild`, copy the `.bin` files to `map/` and merge OUTPUT/pages.json, and those of the
supplements, into `map.json`. Direct rows win over the pages in `survey52`.
