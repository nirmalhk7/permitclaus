# Permit Claus neighborhood data

Source files retrieved December 13, 2026. Elevations are decimeters on a 0.0001° grid sampled from the USGS 3DEP bare-earth service. Building files contain the OpenStreetMap polygons used for supported roofs and measured building parts. The full derived OpenStreetMap extract used in the view is available here as the `osm-*.json` files indexed by `index.json`.

© OpenStreetMap contributors. Building extracts are distributed under the Open Database License. [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright)

## Refresh

Use Python 3 and GDAL 3.10 or newer. Run from the repository root. The downloads below are live snapshots and can differ from the bundled revision.

```sh
curl -fLsS --get \
  --data-urlencode 'bbox=-122.545,37.675,-122.335,37.875' \
  --data-urlencode 'bboxSR=4326' --data-urlencode 'imageSR=4326' \
  --data-urlencode 'size=2100,2000' --data-urlencode 'format=tiff' \
  --data-urlencode 'pixelType=F32' --data-urlencode 'f=image' \
  -o /tmp/permit-claus-usgs.tif \
  https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage
curl -fLsS -o /tmp/permit-claus-sanfrancisco.osm.pbf \
  https://download.bbbike.org/osm/bbbike/SanFrancisco/SanFrancisco.osm.pbf
python3 scripts/import-neighborhood.py /tmp/permit-claus-usgs.tif \
  /tmp/permit-claus-sanfrancisco.osm.pbf --snapshot "$(date +%F)"
```

SHA-256 for the bundled revision

| Input | SHA-256 |
| --- | --- |
| USGS GeoTIFF | `79976e234fdc111a7040b9ef194dc26711c78007ece0467d04653d070a174ce5` |
| OSM PBF | `1f8bceb78b5d9c0ef7c1ce9053f0b87a886675cd47041b2a83cb22974e3aedfd` |

## Citywide profiles

Retrieved December 13, 2026. The profiles combine the BBBike extract above with Kyle Kristian Kabasares, [A 2-Meter Resolution Height Above Ground Map of San Francisco from USGS 3DEP Airborne LiDAR Data](https://doi.org/10.5281/zenodo.15443630), version 1, 2025, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The importer reprojects and samples the raster, fits approximate roofs and height bands, and packages derived data by geographic cell. The derived database in profiles/ is available under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). © OpenStreetMap contributors.

Use Python 3.13 with numpy, shapely and rasterio. The surface file MD5 is 086ec200d885e3f3ede5c4b63c6c28f6.

```sh
curl -fLsS -o /tmp/claus-surface.tif 'https://zenodo.org/records/15443630/files/CHM_SF_2m.tif?download=1'
ogr2ogr -f GeoJSONSeq /tmp/claus-city.jsonl /tmp/permit-claus-sanfrancisco.osm.pbf multipolygons -spat -122.54 37.68 -122.34 37.87 -where 'building IS NOT NULL' -select osm_id,osm_way_id,building,other_tags -lco COORDINATE_PRECISION=7
python3.13 scripts/city-profiles.py /tmp/claus-city.jsonl /tmp/claus-surface.tif
```

Heights are in meters above local ground. Mapped heights, floors and materials are used where available. Tree cover, rooftop equipment, differing survey dates and alignment can affect the estimates. Window patterns are illustrative.
