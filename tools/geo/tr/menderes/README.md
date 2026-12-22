# Menderes, Gümüldür and Özdere

The district uses the [regional map](../README.md) frame. Özdere Orta Mahalle
(Ortaköy), Çukuraltı and Cumhuriyet are distinct neighbourhoods. The waterfront
between the two harbours includes the wooded Kalemlik headland and its islets.

## Survey

Use the Python environment from the root `requirements.txt`, the original Türkiye
cache in `TR_CACHE` and the matching Geofabrik Turkey extract in `TR_PBF`. The
district has its own subdirectory under `TR_CACHE/menderes`. Its high-resolution
satellite windows overlap the İzmir source files, so the two sets stay separate.

```sh
python tools/geo/tr/menderes/survey.py
python tools/geo/tr/menderes/test_survey.py
```

The first command accepts `survey`, `raster` or `footprints` to repeat just one
step. Downloaded extracts and intermediate rasters stay local. This bake reads
the 6 December 2026 OSM snapshot and Overture's 18 November 2026 release. For a
new source release use a fresh cache. Differences in upstream geometry warrant
checking both harbour entrances, the small islands and the village centres.

## Sources and changes

- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) through
  [Geofabrik](https://download.geofabrik.de/europe/turkey.html). Clipped roads,
  buildings, coastline, beaches, land use and public sites.
- [Overture Maps Buildings](https://docs.overturemaps.org/attribution/#buildings)
  for footprints missing from the local survey. The clipped release contains
  OpenStreetMap and [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints).
  Map data and derivative databases follow the
  [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  See [the project's data terms](../../../../data/README.md).
- [ESA WorldCover 2021 annual Sentinel-2 RGBNIR composite](https://registry.opendata.aws/esa-worldcover-vito-composites/),
  v200, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Contains
  modified Copernicus Sentinel data (2021) processed by the ESA WorldCover
  consortium. The physical imagery resolution is 10 m. Finer features are
  locally drawn cartography and geometry.
- [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/),
  reprojected to the game grid. The [regional notices](../README.md#sources)
  and [asset terms](../../../../ASSETS-LICENSE.md) apply.

## Visual references

The municipality's photographs of [Özdere](https://menderes.bel.tr/ozdere/) and
[Gümüldür](https://menderes.bel.tr/gumuldur/) show the palm-lined promenade,
beach furniture, terracotta roofs, balconies and solar water heaters.
[The district guide](https://www.menderes.gov.tr/ozdere-sahil) and
[İzmir's tourism directorate](https://izmir.ktb.gov.tr/TR-77212/piknik-alanlari.html)
identify the beaches and Kalemlik forest camp. Reference photographs are viewed
for visual cues only. No photographs from these pages are shipped with the game.

## Rebuild the district

`pyramid.py`, `pins.py`, `shoals.py` and `install.py` with their tests write the terrain tree and the depth map
of the first, regional map (commit `b90817d`): run them in a checkout of that commit. The build of the whole country
(`../tiles.py`, `../sea.py`) carries what they made over as it was published.

With the survey and the original Türkiye assets in place, use the same
Python environment for every stage. Each command starts a new process
because the builders have map-specific settings. Run from the repository
root with `TR_CACHE` set to the regional cache as above.

```sh
set -e
district=tools/geo/tr/menderes
for step in relief houses earthworks pyramid pins albedo city_tiles shoals gardens twilight
do
  python "$district/$step.py"
done
for check in "$district"/test_*.py
do
  python "$check"
done
```

Rebuilding a street layout can change building placement, trees, shadows,
lights and colours. Rebuild the entire sequence when changing source geometry.
For geometry details inside existing buildings, rebuilding `city_tiles.py`
and rerunning `test_city.py` is enough provided the footprint, contacts and
ground lighting are unchanged.

## Terrain

```sh
python tools/geo/tr/menderes/relief.py
```

Start from the regional terrain index and the aligned regional height arrays.
Keep the stages sequential. The Menderes terrain uses a 4 m vertex grid beside
the coast and the original İzmir samples as far as the tile edge south of the
airport. The terrain, wet mask, projected shore and building placements all
reference the same local coordinates. Gümüldür's breakwaters are separate
mapped features. The Özdere harbour basin stays open inside its mapped outer
boundary. The [İzmir planning report](https://www.izmir.bel.tr/YuklenenDosyalar/NazimImarPlani/4687676_30343.pdf#page=20)
and [Özdere harbour location](https://www.herseymarin.com/balikci-barinaklari/ozdere-balikci-barinagi)
are useful visual checks. Heights and marine shading are for the game only.

## Footprints

```sh
python tools/geo/tr/menderes/houses.py
python tools/geo/tr/menderes/earthworks.py
python tools/geo/tr/menderes/pyramid.py
python tools/geo/tr/menderes/test_relief.py
python tools/geo/tr/menderes/test_houses.py
```

Keep the existing regional building records under `assets/tr/city/_cache/city/tiles`
from the original city bake. They protect the northern edge of Menderes where
new homes share cells with older airport-area blocks. The local bake rejects
conflicting, low-confidence or wet footprints. Untagged heights, roof shapes
and colours are inferred. This is scenery for a flight game, with one
approximate additional hall at the Cumhuriyet school courtyard.

Run the grading pass after the house records and before building the terrain
tree. It starts each time from the same ungraded height array. Shallow pads
soften the steepest slopes immediately below buildings, courts and pools.
The water mask and original airport elevation grid remain unchanged.

The façades and silhouettes use public views of the
[Orta](https://camiler.org/izmir/menderes/ozdere-orta-mahallesi-cami),
[Çukuraltı](https://camiler.org/izmir/menderes/ozdere-cukuralti-cami),
[Cumhuriyet](https://camiler.org/izmir/menderes/ozdere-cumhuriyet-cami),
[Ahmet Yesevi](https://camiler.org/izmir/menderes/ozdere-ahmet-yesevi-cami)
and [Gümüldür Merkez](https://camiler.org/izmir/menderes/gumuldur-merkez-cami)
mosques as visual references. In particular, three halls have single minarets
and pitched red roofs.

The [municipal market register](https://www.izmir.bel.tr/tr/AcrdIcerik/3206/29)
places Orta Mahalle's Wednesday market on 29 Ekim Caddesi. The
[Ministry of Trade listing](https://www.hal.gov.tr/Sayfalar/Pazar-Yerleri.aspx?sid=35)
also identifies 1182 Sokak. The two rows of stalls, citrus trees, local vans,
parked cars and produce crates illustrate a market day all week. Their
placements are estimated. Traffic and lamps on selected OSM roads are static.

## Deferred placement

After `houses.py`, run `python tools/geo/tr/menderes/pins.py` and repeat
`test_relief.py`. Each new 2 km cell holds the measured terrain under its
buildings and shore, plus the path to the common ancestors. Mobile and desktop
prefetch these cells within 5.5 km. A visible city tile can request its own
group earlier through the existing placement queue. Airport groups stay intact.
The one short-range edge pack covers previously uncovered leaves next to
LTBJ. These share a single chain of ancestors and use a 2.4 km radius. The
placement test checks every corner against the streamed triangle elevations.

## Surface colour

Run `python tools/geo/tr/menderes/albedo.py --jobs 4` after the house and
terrain passes. `test_albedo.py` checks every selected image and the water
coverage in both harbour mouths. Imagery at 2 m, 1 m and locally 0.5 m per
texel combines Sentinel colour with the OSM street hierarchy, the new town
outlines, orchard rows inferred from vegetation reflectance, and projected
beach polygons. Finer parent images are downsampled from complete sibling
sets. A building can therefore fade into its own roof colour at altitude.

The OSM footways at [14 Evler](https://www.ozdere.com.tr/14-evler-sahili/),
Çukuraltı, Sevgi Caddesi and Gümüldür guide the paving. Sand extends along
the shoreline where only the waterline was mapped. The opening onto 1106
Sokak, [park location](https://www.haritamap.com/yer/genclik-parki-menderes),
[recreation area](https://menderes.bel.tr/wp-content/uploads/2024/07/Menderes-Belediyesi-2019-Idare-Faaliyet-Raporu.pdf#page=106)
and seafront photograph inform the reconstructed Gençlik Parkı layout.
Garden borders and pitch markings are drawn locally at bake time.

## City meshes and obstacles

```sh
python tools/geo/tr/menderes/city_tiles.py
python tools/geo/tr/menderes/test_city.py
```

The near mesh adds projecting balconies, shades, roof-mounted solar collectors
and water tanks. Mid-distance homes keep their individual pitched roofs.
The distant layer merges blocks at 2 km cell boundaries. The existing regional
atlas, meshopt attributes and collision loader handle all levels. The closest
level retains a 1 km batch in one 500 m subcell, as in İstanbul.

## Sheltered water

Run `python tools/geo/tr/menderes/shoals.py` after the relief pass and verify
the result with `test_shoals.py`. A 32 m coastal field occupies part of the
same depth atlas south of the playable rectangle, with the usual tablet and
phone mip images. Blue is the strength of reflected light from shallow sand.
WebGL and WebGPU use the same projected inset and a single depth lookup. The
water mask itself stays in the original terrain format, including under piers.
This is an artistic estimate from coastline distance and nearby relief.

## Planting

Run `python tools/geo/tr/menderes/gardens.py` and `test_gardens.py`. Forestry
follows near-infrared reflectance, steep and dry ground receives sparser
cover, and low-lying orchards follow the rotated planting rows. Synthetic
planting avoids buildings, roads, pools and beaches. Each 2 km tree cell has
two mobile variants, selected by the same rotation-byte sort in 250 m bins
as the normal tree packs.

## Fishing harbours

The Gümüldür and Özdere quay walls, local fish stalls, lights and moored craft
are part of the existing city cells. Both ports are built by `city_tiles.py`.
The OSM breakwater outlines and the water polygon guide the masonry. One
illustrative arrangement of fishing boats is generated inside each basin.
The [local fishing report](https://www.denizhaber.com/ozdere-balikci-barinaginda-yuzler-guluyor/53248)
provides visual context for Özdere. Vessel arrangements, town lettering,
street furniture and stall details are original scenic interpretations.

## Holiday courtyards

Several large OSM rectangles enclose an entire site. Treating them as a
single roof can hide a swimming pool and even an entire hotel courtyard.
`estates.py` breaks five such outlines into sixteen estimated wings and
low shelters inside the mapped boundaries. Reference views include
[Royal Beach Club](https://www.royalbeachclubhotel.com/tr/fotograf-galeri/genel-fotograflar),
[Notion Kesre](https://www.notionkesrebeach.com.tr/gallery.html?lang=en_EN),
[Cactus Paradise](https://www.tatilsitesi.com/club-cactus-paradise),
[Grand Efe](https://www.ozdere.org/grand-efe.php) and
[Yalı Castle](https://www.gumulduraquapark.com/galeri).
The [tourism directorate](https://izmir.ktb.gov.tr/TR-77462/menderes.html)
also lists the coast's holiday properties. Estimated layouts and small
garden pool outlines are original scenery and may differ from the sites.

Rows of beach furniture follow the stored coastal line. Each dry support is
tested against the wet mask, roads, footprints and walkways. The mid-distance
mesh keeps only the parasol tops and simplified palm crowns.

The [municipal café](https://menderes.bel.tr/ozdere-genclik-park-kafe/),
stepped half-circle, play structures, flowerbeds and palm rows share the
same park frame. OSM pitch 507338583 has its own goals and floodlights.
The café, main play structure and tiers are in the collision grid.

Nine OSM jetties follow the original deck outlines. A short landing bridges
gaps of a few metres to the beach. The jetty surface is an obstacle while
the underlying water classification remains unchanged.

Grand Efe uses two continuous balcony banks around its pool, a red gable
on each wing and a beach terrace. Notion Kesre has two curved strips of blue
glass. Garden lighting, balcony fascias, planting, solar collectors and
outdoor furnishings are baked into the owning city cells.

At Gümüldür, OSM water park 461860303 anchors an original model of Yalı
Castle. The entrance turrets, bright parallel runs, wound slides and pool
shapes follow the visual references above. The towers also cast shadows
and have matching flight obstacles.

## Coastal lighting

Run `python tools/geo/tr/menderes/twilight.py` and `test_twilight.py` before
assembling the bundle. The rotated 1792 × 512 coastal field uses a vacant
margin of the WebGL night map. The streets, piers, parks and swimming pools
read from the same atlas at 16 m on desktop and 32 m on phones. The original
three city quadrants and playable regional texels retain their previous
values. The day pass and the existing WebGPU ground path are unchanged.

## Installation

After a successful build, assemble a fresh bundle. It contains finished tiles, patch
metadata in `changes.json` and a standard SHA-256 manifest. Use a fresh
directory for the bundle and point the installer at the intended regional
asset copy. For example, from the repository root run

```sh
python tools/geo/tr/menderes/install.py --assemble --bundle "$BUNDLE" --target "$ROOT/assets/tr"
(cd "$BUNDLE" && shasum -a 256 -c SHA256SUMS)
python tools/geo/tr/menderes/install.py --dry-run --bundle "$BUNDLE" --target "$ROOT/assets/tr"
python tools/geo/tr/menderes/install.py --bundle "$BUNDLE" --target "$ROOT/assets/tr"
python tools/geo/tr/menderes/install.py --check --bundle "$BUNDLE" --target "$ROOT/assets/tr"
node tools/assets/packs.mjs --root "$ROOT" --maps tr --check
```

Assembly reads the current destination's shared terrain ancestors. The original
checkout's `assets/tr` should match the city and terrain used to generate the
district files. Applying the overlay validates all hashes, retains independent
city, imagery and airport changes, and recomputes tree and pin signatures. L7
and L8 files at the same address intentionally take the more detailed coastal
colour image. A changed height sibling is preserved, while conflicting edits
to one height tile, city mesh or tree cell stop installation before any writes.
Do not re-run the original full-map packer on the merged asset copy.

Town placements use a separate `cityOnly` marker. They load at startup only
within 800 m, or when a city tile really needs its ground. Airport prefetch
boxes continue to request all pre-existing airport elevation groups.

For an existing bundle, start with the checksum step. Compare the digest of
`SHA256SUMS` with the one from assembly before applying. The asset directory
must also include the existing İstanbul tiles and the related `packs.json`
as used by the full regional map.

Run the integration tests in the checkout containing the installed bundle.

```sh
node tests/tr-menderes.test.mjs
node tests/tr-placement.test.mjs
node tests/tr-imagery.test.mjs
node tests/tr-terrain.test.mjs
node tests/tr-city.test.mjs
node tests/tr-airports.test.mjs
node tests/tr-night.test.mjs
GK_CONTACTS=glb node tests/tr-flight.mjs
```

The Menderes test follows the airport edge, seven towns and both open harbour
basins. The route tests use the actual fixed-wing model and ground queries.
For visual inspection use the local coordinates in metres below. The second
axis increases southwards.

| Site | x | z |
| --- | ---: | ---: |
| Gümüldür fishing quay | -166376 | 330136 |
| Gümüldür Merkez | -164316 | 329426 |
| Yalı Castle | -165741 | 330506 |
| Özdere Orta Mahalle (Ortaköy) | -160969 | 332205 |
| Market near 1182 Sokak | -160944 | 332335 |
| Kalemlik | -159014 | 335421 |
| Çukuraltı | -157483 | 335228 |
| Özdere fishing quay | -156724 | 336516 |
| Ahmetbeyli | -149515 | 335132 |
