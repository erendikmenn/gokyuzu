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
