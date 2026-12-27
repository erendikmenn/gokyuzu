# WORLD airport orthophotos

Run from the repository root with Python, Rasterio and NumPy. Only an explicit
bake contacts the provider. The game does not load these files automatically.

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
