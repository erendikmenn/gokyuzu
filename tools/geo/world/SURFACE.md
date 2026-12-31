# Local surface data

The [World game](../../../docs/arch/world.md) loads its map archive through the staged data reader.
The preparation service below can supply local imagery and height tiles for surface checks.
Regional Türkiye keeps its optional local overlay.

From the repository root, use a separate geo environment with rasterio, numpy and scipy. For a fresh visual dataset run the following.

```sh
mkdir -p .cache/global
curl -fL https://naturalearth.s3.amazonaws.com/50m_raster/NE1_50M_SR_W.zip -o .cache/global/ne.zip
python tools/geo/world/surface.py --overview
python tools/geo/world/surface.py
```

The service binds to 127.0.0.1 on port 5860. It serves the overview and validated tile paths.
No API key or public endpoint is needed. Never publish private aircraft artwork.

For the regional overlay start `node tools/serve.mjs 5833 --loopback --isolate` in a separate terminal.
Open [Regional Türkiye](http://127.0.0.1:5833/?map=tr&terrainExp=atlas&worldSurface=local&look=cinema&telemetry=0) during daytime on desktop WebGL. For same-origin hosting of the tiles use `worldSurface=1` instead of `local`.

## Streaming

The colour source is read in integer windows of one degree, one quarter and one twentieth
of a degree. The closest of these levels uses the 10 m source and is sampled into 512 px
images. Nine slots per level are reused as longitude wraps. A slot is sampled only if its
coordinates match. Missing tiles leave coarser data visible. The staging game also supports
survey imagery and distant atlas pages when present in the archive.

The server trims its v1 tile folder towards 768 MiB. The source ZIP, overview and generated
survey assets live separately. The game builds its terrain with the SF material and uses
the decoded elevation data for ground queries. Runway elevation takes precedence at the airport.

Check the data and game consumers with `node tests/world-surface-stream.test.mjs`,
`node tests/world-survey-stream.test.mjs`, `node tests/world-game-terrain.test.mjs`,
`node tests/lagoon.test.mjs` and `python tools/geo/world/test_surface.py`.

## Correcting glacial imagery gaps

Some annual RGBNIR composites contain no observations over bright ice. Use
an independent [2021 WorldCover classification](https://esa-worldcover.org/en/data-access)
to identify gaps. Prepare the following local inputs in the geo environment.

- `pages.json` maps the original S2 and height keys to their unmodified
  `[digest, offset, size]` byte ranges. Use the S2 keys selected for this pass.
  For each degree include its `h52/X-Y` or `v1/dem/X/Y.gz` row.
- `files.json` maps each digest to a local binary path.
- `crops/cover/s2_N_X_Y.npy` is the north-up 512 × 512 uint8 class grid from
  the v200 map. Sample nearest at each image pixel centre. At N pages per
  degree, longitude goes from X/N − 180 eastward and latitude from
  90 − Y/N southward, each by 1/N of a degree. Crops without ice can be omitted.
- Optional `crops/second/s2_N_X_Y.npy` holds 2020 RGBNIR reflectance in
  1/10000 units with shape 4 × 512 × 512, bilinear resampling, zeros for gaps.

```sh
python3 -B tools/geo/world/glacier_pack.py pages.json files.json crops ice
python3 -B tools/geo/world/survey_index.py base.json merged surveys --ice ice/corrections.json
python3 -B -m unittest discover -s tools/geo/world -p 'test_glacier*.py'
```

Use a fresh output directory and the original survey packs as the input to
the second command. The builder rejects stale byte ranges and repeated
overrides. It only replaces classified high ice and its bare margins.
`pixels.json` counts prior observations and topographic estimates separately.
Rock is a subset of these counts. Check lake shores, low coastal ice,
mixed-resolution joins and opposite flight headings before release.

## Water of lakes

The overview and the pages of one degree (200 m to 1 km between two
pixels) cannot put water on dry land of the survey more than 4 m above or
below the sea. At sea level they can. In a vector cell with sea only those
with a land mask can there. Pages of 4, 20 and 50 per degree with a land mask
always can: they show water which the survey lacks. Known limits: a lake that
is missing or intermittent in the survey and has a coarse picture only is
drawn as land, beyond the vector window (2 to 5 km, 1 to 2 km on phones) the
coarse picture decides, and where the lake's outline reaches onto the 90 m
relief its water climbs with it.

## Data credits

- Zanaga et al. (2022), [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221). © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled snow, ice and bare ground classes.
- Modified Copernicus Sentinel-2 data (2020 and 2021) from [ESA WorldCover RGBNIR](https://registry.opendata.aws/esa-worldcover-vito-composites/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled, tone mapped and processed for land and water.
- Produced using [Copernicus WorldDEM-90](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) shaded relief with water, public domain.
- Local survey surface details © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
