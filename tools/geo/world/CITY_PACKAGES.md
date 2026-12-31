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

`metro_plan.py` lists the tiles of a true circle around each city, plus 6 km around
the chosen airports and both 20 km finals of each located runway.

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
`skipped` by the byte limit. An area is complete when `skipped` is 0. Add
`--cached` before the first download to see the size without fetching payloads.

`planet53` of `compact22` ends at z14 Hilbert address 226996306. The rest, roughly
north of 42° N and east of 0.5° E, has pages only where a supplement or `survey52`
adds them.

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
