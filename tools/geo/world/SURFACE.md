# Experimental visual surface

This view uses kinematic travel above a moving visual mesh. It does not replace regional physics, collision heights, touchdown logic or water detection. A runway trial draws imagery beneath the actual strip at its recorded elevation. It never substitutes a DSM sample for a runway height.

From the repository root, use a separate geo environment with rasterio, numpy and scipy. For a fresh visual dataset run the following.

```sh
mkdir -p .cache/global
curl -fL https://naturalearth.s3.amazonaws.com/50m_raster/NE1_50M_SR_W.zip -o .cache/global/ne.zip
python tools/geo/world/surface.py --overview
python tools/geo/world/surface.py
```

The service binds to 127.0.0.1 on port 5860. It can also serve a locally packaged preview at its root with `--preview <path>`. Only that specific HTML file, the overview and validated tile paths are served. No API key or public endpoint is needed. Never publish the private aircraft artwork.

For the normal source checkout, first build the aircraft GLBs and the two optional survey WebPs as described in the corresponding build scripts. Start `node tools/serve.mjs 5833 --loopback --isolate` in a separate terminal. The opt-in controls are available at:

- [World route](http://127.0.0.1:5833/src/maps/world/index.html?map=world&experimental=1&worldSurface=local&view=terrain&route=lagoon&widebody=1) with the local service. Add `catalog=1&runway=1` if the airport catalog has been generated as described in README.md.
- [Regional Türkiye](http://127.0.0.1:5833/?map=tr&terrainExp=atlas&worldSurface=local&look=cinema&telemetry=0) during daytime on desktop WebGL. For same-origin hosting of the tiles use `worldSurface=1` instead of `local`.

## Streaming

The colour source is read in integer windows of one degree, one quarter and one twentieth of a degree. The nearest level uses the 10 m source and is sampled into 512 px images. At cruise altitude coarser levels cover a longer horizon. Nine slots per level are reused as longitude wraps. A slot is sampled only if its coordinates match. At most three colour requests and three elevation requests can be pending. An unreadable or absent source leaves the coarser layer visible. Additional roads, parks and other manually processed surface detail are available only in the two coastal survey areas. No new buildings or terrain collision surfaces are generated.

The in-memory GPU allocations for the route include 27 MiB for colour levels, approximately 24.7 MiB for nine half-float height layers, a 4096 × 2048 overview and at most one 2048 px local survey. Single-tile survey uploads span eight frames. This is a desktop experiment. The server trims its v1 tile folder towards 768 MiB. The source ZIP, overview and generated survey assets live separately.

Verify with `node tests/world-surface-stream.test.mjs`, `node tests/lagoon.test.mjs`, `python tools/geo/world/test_surface.py` and `node tools/qa/terrain-alpine.mjs --world --wasm --shots`. Run `node tools/perf/world-crossings.mjs` against a packaged preview on port 5860. The meter checks the real WebGL buffer size and distinguishes late colour tiles from long frames. It does not measure a complete long-haul flight.

## Data credits

- Modified Copernicus Sentinel-2 data (2021) from [ESA WorldCover RGBNIR](https://registry.opendata.aws/esa-worldcover-vito-composites/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled, tone mapped and processed for land and water.
- Produced using [Copernicus WorldDEM-90](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) shaded relief with water, public domain.
- Local survey surface details © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
