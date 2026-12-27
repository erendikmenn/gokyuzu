# WORLD airport orthophotos

Run from the repository root with Python, Rasterio and NumPy. Tests also use
pyproj for WGS84 distances. Only an explicit bake contacts the provider.
The game uses separately packaged WebP tiles, leaving these PNGs outside the build.

```sh
python3 -B tools/geo/world/orthophoto.py ksfo
python3 -B tools/geo/world/orthophoto.py lszh
python3 -B -m unittest discover -s tools/geo/world -p test_orthophoto.py
```

Use the outer edges below in EPSG:4326. Each image is a north-up 2048 × 2048
RGB PNG in `.cache/ortho/`, about 4 km square (1.953 m/pixel at the centre).
The first pixel is half a pixel east and south of the northwest corner.
The PNG Description records the bounds. There is no world file. These are
fixed windows around the requested centres and can clip runway ends.
For top-left texture coordinates use `u = (lon - west) / (east - west)`
and `v = (north - lat) / (north - south)`. Keep linear latitude across rows.

| File | Centre (lat, lon) | West | South | East | North |
| --- | --- | ---: | ---: | ---: | ---: |
| ksfo.png | 37.619, -122.375 | -122.397653924 | 37.600980214 | -122.352346076 | 37.637019731 |
| lszh.png | 47.458, 8.549 | 8.522476081 | 47.440011088 | 8.575523919 | 47.475988856 |

## KSFO · San Francisco International, San Mateo County, California, USA

[USGS NAIP ImageServer](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer)
provides the current USDA NAIP natural-colour mosaic. Request a bilinear
PNG24 export with aspect adjustment disabled. Check the returned CRS, pixel
dimensions and extent before reading the image. No basemap layers are mixed in.

USGS identifies [conterminous US NAIP](https://www.usgs.gov/national-map-supporting-themes)
as public domain. [The National Map terms](https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map)
place no restrictions on reuse, including changes, redistribution and commercial
use. USGS requests this acknowledgment, also included in the PNG with USDA NAIP
credit. “Map services and data available from U.S. Geological Survey, National
Geospatial Program.”

## LSZH · Zürich Airport, Kloten, Switzerland

[SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10)
via [federal WMS](https://wms.geo.admin.ch/?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.1.1),
layer `ch.swisstopo.swissimage-product`. WMS 1.1.1 returns the requested
longitude-first geographic grid. The service supplies the current mosaic,
so the acquisition year and pixels can change.

[swisstopo OGD terms, section 2](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices)
permit processing, redistribution, publication and commercial use with
mandatory attribution. Display **Federal Office of Topography swisstopo**
or **©swisstopo** with uses of this image and retain the credit on distribution.
The PNG also embeds the full credit. See the [attribution FAQ](https://www.swisstopo.admin.ch/en/faq-free-geodata).

## Sample checks · 27 December 2026

The [USGS NAIP index](https://index.nationalmap.gov/arcgis/rest/services/USGSNAIPImageryIndex/MapServer/0/query?geometry=-122.375,37.619&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json)
returned two overlapping records at the KSFO centre (21668 and 21673), both
dated 18 May 2022 at 0.60 m. The [SWISSIMAGE DOP10 index](https://api3.geo.admin.ch/rest/services/api/MapServer/identify?geometryType=esriGeometryPoint&geometry=2683727.563,1256949.488&layers=all:ch.swisstopo.images-swissimage-dop10.metadata&mapExtent=2681727,1254949,2685727,1258949&imageDisplay=2048,2048,96&tolerance=0&lang=en&sr=2056&returnGeometry=false)
reported 2025 at 0.10 m for the LSZH centre (2683_1256). These are
centre-point catalogue records. Neither export pins the vintage of every pixel.

The offline tests also open each available PNG and check dimensions, channels,
coverage, bounds and credits. Both samples decoded in headless Chrome at full
size with zero RGB differences against Rasterio.

For an alignment check, reproject the PNG onto the reference grid and correlate
the green channels over integer shifts up to three pixels per axis. Both peaks
were at (0, 0) in the reference grid. This checks relative placement only.

| Site | Independent request | Unshifted correlation |
| --- | --- | ---: |
| KSFO | [USGS Imagery Only](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) centre tile, EPSG:3857, level 16, row 25366, column 10490, 256 × 256 | 0.692 |
| LSZH | SWISSIMAGE WMS, EPSG:2056, 2681927.5634, 1255149.4851, 2685527.5634, 1258749.4851, 1024 × 1024 | 0.991 |

## Experimental route assets

The route and runway renderers stream the selected WebP, one survey at a time.
Bake the two airports and the Bernese Alps separately. For each site run
the following from the repo root, replacing SITE with ksfo, lszh or aletsch.

```sh
python3 -B tools/geo/world/orthophoto.py SITE
rio convert .cache/ortho/SITE.png assets/lagoon/SITE.webp --driver WEBP --co quality=93
```

The Bernese Alps sample uses SWISSIMAGE © swisstopo, the same source as LSZH.
Rock relief uses two generic CC0 textures from Poly Haven, Rock Face and Rocky Terrain 03.
Their 1K JPG colour maps are optional. If missing, the shader uses only geographic imagery.

```sh
for name in rock_face rocky_terrain_03; do
  curl -fL "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${name}/${name}_diff_1k.jpg" -o "assets/lagoon/${name}.jpg"
done
```
