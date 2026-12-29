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

## Data credits

- Zanaga et al. (2022), [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221). © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled snow, ice and bare ground classes.
- Modified Copernicus Sentinel-2 data (2020 and 2021) from [ESA WorldCover RGBNIR](https://registry.opendata.aws/esa-worldcover-vito-composites/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled, tone mapped and processed for land and water.
- Produced using [Copernicus WorldDEM-90](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) shaded relief with water, public domain.
- Local survey surface details © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
