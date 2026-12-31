# WORLD airport directory

The World airport reader uses the two [OurAirports](https://ourairports.com/data/) CSVs
(public domain, OurAirports contributors) for the global index. A versioned
[Türkiye overlay](TURKIYE.md) supplies reviewed strips, elevations and search names for
74 of those records. The İstanbul and San Francisco packages keep their own surveys.
These snapshots are for the game. They cannot establish current restrictions or permission to fly.

## Build and check

From the repository root, with `.cache/world-input/airports.csv` and `.cache/world-input/runways.csv` in place, run

```sh
python3 -B tools/geo/world/build.py
node tools/geo/world/verify.mjs
```

The builder uses the Python standard library and never downloads anything. It writes only to
`.cache/world-airports/`. The manifest carries the input file sizes and SHA-256 hashes, attribution,
schema, counters and revision. The revision covers the sorted output paths and their content hashes.
The builder switches `manifest.json` after writing its files. Existing readers can finish using their
original revision. Previous revisions stay in the cache. Keep both the raw and generated data out of git.

The verifier checks the input hashes and the entire revision, accounts for every input row, walks
every search reference and compares seven nearby queries with full scans. For an existing read-only
directory use `node tools/geo/world/verify.mjs /path/to/csv-directory`. The separate
`node tools/geo/world/verify-aip.mjs` checks the records returned by the reader.

### Raw OurAirports conversion on 27 December 2026

| Measure | Count |
| --- | ---: |
| Airport rows | 86,611 |
| Closed by type / additional closure tags | 13,798 / 14 |
| Duplicate tags / duplicate identities or sites | 119 / 2 |
| Marked invalid / under construction | 3 / 5 |
| Indexed fields / missing elevation | 72,670 / 11,992 |
| Country or territory codes / populated 4° tiles | 246 / 1,422 |
| Runway rows | 49,959 |
| Closed / belonging to excluded fields | 1,088 / 4,141 |
| Pads or balloon facilities / water / duplicate | 7,975 / 835 / 1 |
| Two reported ends / one projected end / unknown geometry | 16,997 / 3 / 18,919 |
| Fields with at least one located land runway | 13,328 |

Two builds produced revision `f97cfec47c17f59994b6d01bd597bfda99e2de1461895af9f2face54b0847067`.
The manifest was 27,160 bytes. The largest tile was 361,672 bytes. Exact code lookups use one of 36
initial-character files. The separate 3,400,228-byte name list loads on the first name query or automatic
code miss. The menu's search also loads the cities' names (`src/maps/world-airports/cities.js`), beside
the code's file. The reader shares in-flight requests and retains up to 16 recent files plus the manifest.

## Use in an opt-in consumer

```js
const { createWorldAirports, runwaySuitability, runwayStart } = await import('/src/maps/world-airports/index.js');
const db = createWorldAirports();
const [istanbul] = await db.search('IST', { by: 'code' });
const sabiha = await db.search('gokcen', { by: 'name', country: 'TR' });
const near = await db.nearby({ lat: 41.27, lon: 28.75, radiusKm: 40, limit: 8 });
const field = await db.get('LTFM');
const { status, runway, warnings } = runwaySuitability(field, 'airliner');
const start = runwayStart(field, 'airliner', 'a');
```

- `createWorldAirports({ baseURL, loadJSON })` defaults to `/.cache/world-airports/` and browser fetch.
  Construction does no I/O. A custom loader receives a URL string and returns parsed JSON.
  `await db.manifest()` exposes the sparse tile counts, country-to-tile lists, stats and provenance.
  Treat returned records as read-only. Create another reader to pick up a new revision.
- `get` takes the stable OurAirports ident and returns an airport or `null`. `search` returns up to 10
  records by default. It prefers exact IATA and ICAO codes to local ident collisions. Modes are
  `auto`, `id`, `code` (including idents) and `name`. Name matching folds accents, dotted and dotless I,
  case and punctuation, ranking exact names, prefixes, word starts and other substrings in that order.
  `auto` and `name` also know some 550 cities by their Turkish and English names, before the airports'
  own names in each rank, the main airport first. A code that is a city's whole name (GOA, KOS, LIMA, ORAN,
  BAF, NIS, SAM, VAN …) gives the city first, then the code's owner. Use `code` for a code alone.
- `nearby` defaults to 50 km and 20 results. The radius range is 0–500 km. Results carry `distanceM`
  from the airport reference point on a mean sphere. Both queries accept a two-letter `country`
  and positive integer `limit`. Query when the search or region changes, outside the frame loop.

## Geometry and warnings

Each field has `{ id, sourceId, type, name, country, icao, iata, lat, lon, elevationM, runways, provenance }`.
The CSV primary key is `sourceId`. Each located strip has `{ id, a, b, aIdent, bIdent, lengthM, widthM,
surface, geometry, lengthSource }`. Points are `{ lat, lon }` in degrees, with +180° represented as −180°.
Heights and dimensions are metres. Missing values stay `null`. An empty runway list is valid.

* The join requires matching airport reference and ident and an explicit open flag. Airport ids,
  source keys and exact same-type, same-name, same-position sites are deduplicated. Repeated runway
  ids, end pairs or geometry prefer the best located record. Pads, balloon and water facilities remain
  searchable as fields but do not supply land strips.
* In the raw directory `precise` means both coordinates came from the CSV and passed plausibility checks. Each end must be
  within 10 km of the field, separation must be 10–8,000 m, and disagreement with reported length
  can be at most the larger of 75 m and 20%. These checks cannot certify survey accuracy.
  Missing lengths can be measured between reported ends and tagged `lengthSource: 'endpoints'`.
* `estimated` requires one complete end, its true heading and a reported length. The other end must be
  entirely absent. A supplied reverse heading must agree within 5°. `estimatedEnd` says which end was
  projected. Neither runway numbers nor airport centres supply missing geometry.
* Other land strips are in the optional `unlocated` array with `geometry: 'unknown'`, a reason and no
  endpoints. Keep these out of ground, rendering and navigation. Never substitute zeros for missing
  elevation or width.
* `runwaySuitability` accepts a category, spec or registry entry. It checks the shorter of reported and
  mapped lengths against the Türkiye game thresholds (airliner 2,300 m, fighter 1,800 m). Width below
  wingspan is a conservative game warning. Without a spec, the widest aircraft in that class sets the
  width check. Other warnings cover uncertain surface, dimensions, elevation and geometry.
* A fixed-wing `runwayStart` requires `ok` and a usable takeoff direction. The other statuses are `short`, `warning`, `unknown` and
  `not-required` for helicopters. The start is 55 m inside the selected end (`a` or `b`) with true
  `headingDeg`, airport elevation and ids. The caller still needs local projection, ground height and
  obstacle checks. The Türkiye overlay keeps physical ends and displaced landing marks separate.
  Wind, slope, aircraft loading, landing performance and clearances are outside these checks.

## Tests

Synthetic tests need no snapshot.

```sh
python3 -B -m unittest discover -s tools/geo/world -v
node tests/world-airports.test.mjs
node tests/world-airport-runways.test.mjs
```

After building the directory, these short take-offs use the imported ends over flat ground.
The WASM command assumes the pinned Rust toolchain and target are already installed.

```sh
node tests/world-airports-fdm.mjs
rustup run 1.94.0 cargo build --offline --frozen --manifest-path rust/Cargo.toml --target-dir .cache/world-fdm -j 2 --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math
GK_FDM=wasm GK_FDM_WASM=.cache/world-fdm/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm node tests/world-airports-fdm.mjs
```

For the browser check, run `node tools/serve.mjs 5815 --loopback` and then
`node tests/world-airports-chrome.mjs` in another terminal. Stop the server with Ctrl+C afterwards.
The check uses a fresh muted headless Chrome profile, blocks external requests, checks the regular
menu first and explicitly imports the airport reader for the second part.

## Surveyed stands beyond the regional packs

`data/world/stand-lines.json` is a small derivative database. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The source was the 2026-12-29 00:59:17 UTC Overpass extract of ways matching `aeroway=parking_position` with a `ref`. Each airport stores the local reference as a string, latitude, longitude, final straight heading in true degrees, simulated bridge contact, and the OSM way ID. The stop is the unshared terminal end of a measured parking line. The approach vector is derived from its straight section. The aircraft origin sits behind the nose wheel.

A contact flag means the model reaches the in-game facade. The simulated clearance and runway checks describe the game's geometry only. They do not certify a real parking assignment or aircraft type. Keep hand-checked AIP, native and resident plans separate. Regional reference vectors for LTFJ, LTBA and KOAK are optional offline input to the verification command. Never add those vectors over the native scenery.

Use a local World snapshot and a separate output folder. `--survey` reads compact ranges too. Include the resulting `taxi/` entries in the map index and store their immutable blobs. Verify against that combined snapshot.

```sh
node tools/geo/world/airfield-gates.mjs assets --check
node tools/geo/world/taxi-pages.mjs --survey "$OUT" "$SOURCE/map.json" "$SOURCE/local-files.json"
node tests/world-taxi-replay.mjs "$BUILT/map.json" "$BUILT/local-files.json" --native="$REGIONAL"
node tests/world-surveyed-stops.test.mjs
```

The offline acceptance run uses the aircraft in both JavaScript and WebAssembly. Set `GK_FDM_WASM` to the built flight model. A row for `--selected` has `code`, `candidate` (the first four columns), and `bridge.valid` (the contact flag). One line per candidate, in JSON. Use `--installed` after adding the compact slices to exercise the real stop and chart. Without it the runner can screen a candidate before it is added.

```sh
node tools/qa/stand-flight.mjs --map="$BUILT/map.json" --selected="$CANDIDATES" --ends=all --installed > "$RESULTS"
```

Check every row, including failures printed as JSON. Require the requested end, a successful stop without resets and no wheel samples outside the simulated surface. Match the full set of eligible ends, aircraft, engines and both directions. Inspect the live camera and ground controls separately.
