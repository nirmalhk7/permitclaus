"""Bundle 3DEP elevations and OSM building detail for the local 3D view.

Run with Python 3 and GDAL (gdalwarp, gdal_translate, ogr2ogr). Inputs are
the USGS 3DEP bare-earth WGS84 GeoTIFF and a San Francisco OSM PBF extract.
The source URLs and exact import command are recorded in the data README.
"""
import argparse
from array import array
from collections import defaultdict
import gzip
import json
from math import floor, isfinite
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

SCALE = 10000
BLOCK_SIZE = 200
NODATA = -32768
WEST, SOUTH, EAST, NORTH = -1225450, 376750, -1223350, 378750


def run(*args):
    subprocess.run(args, check=True)


def write_json(path, value):
    path.write_text(json.dumps(value, separators=(",", ":")) + "\n")


def terrain_blocks(source, scratch, output):
    # The exported pixels are centered on exact grid intersections.
    grid = scratch / "grid.tif"
    raw = scratch / "grid.bin"
    bounds = (
        (WEST - 0.5) / SCALE, (SOUTH - 0.5) / SCALE,
        (EAST + 0.5) / SCALE, (NORTH + 0.5) / SCALE,
    )
    width, height = EAST - WEST + 1, NORTH - SOUTH + 1
    run("gdalwarp", "-q", "-t_srs", "EPSG:4326", "-te", *map(str, bounds),
        "-ts", str(width), str(height), "-r", "bilinear", "-dstnodata", "-9999",
        "-ot", "Float32", str(source), str(grid))
    run("gdal_translate", "-q", "-of", "ENVI", str(grid), str(raw))
    values = array("f")
    with raw.open("rb") as stream:
        values.fromfile(stream, width * height)
    # GDAL ENVI writes native-endian samples. Browser assets are always little-endian.
    keys = []
    for bx in range(WEST // BLOCK_SIZE, EAST // BLOCK_SIZE + 1):
        for by in range(SOUTH // BLOCK_SIZE, NORTH // BLOCK_SIZE + 1):
            payload = array("h", [NODATA]) * (BLOCK_SIZE ** 2)
            left, bottom = bx * BLOCK_SIZE, by * BLOCK_SIZE
            count = 0
            for y in range(max(bottom, SOUTH), min(bottom + BLOCK_SIZE, NORTH + 1)):
                raster_row = (NORTH - y) * width
                block_row = (y - bottom) * BLOCK_SIZE
                for x in range(max(left, WEST), min(left + BLOCK_SIZE, EAST + 1)):
                    elevation = values[raster_row + x - WEST]
                    if isfinite(elevation) and elevation != -9999:
                        payload[block_row + x - left] = round(elevation * 10)
                        count += 1
            if not count:
                continue
            if sys.byteorder != "little":
                payload.byteswap()
            key = f"{bx}_{by}"
            (output / f"terrain-{key}.bin.gz").write_bytes(gzip.compress(payload.tobytes(), mtime=0))
            keys.append(key)
    return keys


def meters(text):
    match = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*(m|ft)?\s*", text or "")
    if not match:
        return None
    number, unit = match.groups()
    return round(float(number) * (0.3048 if unit == "ft" else 1), 2)


def osm_blocks(source, scratch, output):
    # Request full OSM tags for polygon features, including multipolygon relations.
    conf = scratch / "osmconf.ini"
    conf.write_text("[general]\nattribute_name_laundering=no\nclosed_ways_are_polygons=building,building:part\n"
                    "[multipolygons]\nosm_id=yes\n"
                    "attributes=building,building:part,height,min_height,roof:shape,roof:height,roof:direction,roof:orientation\n"
                    "other_tags=no\n")
    extracted = scratch / "buildings.geojsonl"
    run("ogr2ogr", "-q", "-f", "GeoJSONSeq", str(extracted), str(source),
        "multipolygons", "-oo", f"CONFIG_FILE={conf}",
        "-where", '\"building:part\" IS NOT NULL OR (\"building\" IS NOT NULL AND \"roof:height\" IS NOT NULL)',
        "-spat", *[str(coord / SCALE) for coord in (WEST, SOUTH, EAST, NORTH)],
        "-lco", "COORDINATE_PRECISION=7")
    blocks = defaultdict(list)
    with extracted.open() as features:
        for line in features:
            osm = json.loads(line)
            tags, geometry = osm["properties"], osm["geometry"]
            polygons = geometry["coordinates"]
            if geometry["type"] == "Polygon":
                polygons = [polygons]
            if len(polygons) != 1 or len(polygons[0]) != 1:
                continue
            ring = polygons[0][0][:-1]
            if len(ring) < 3:
                continue
            part = tags.get("building:part") not in (None, "no")
            if tags.get("building") == "no" or tags.get("building:part") == "no":
                continue
            height = meters(tags.get("height"))
            min_height = meters(tags.get("min_height")) or 0
            roof_height = meters(tags.get("roof:height"))
            roof_shape = tags.get("roof:shape")
            roof = (len(ring) == 4 and roof_shape in ("gabled", "hipped") and roof_height
                    and tags.get("roof:direction") is None and tags.get("roof:orientation") != "across")
            if ((part and height is None) or (not part and not roof)
                    or (height is not None and not min_height < height <= 400)):
                continue
            identifier = "r" + tags["osm_id"] if tags.get("osm_id") else "w" + tags["osm_way_id"]
            entry = {"id": identifier, "ring": ring}
            if height is not None:
                entry["height"] = height
            if part:
                entry["part"] = True
            if min_height:
                entry["minHeight"] = min_height
            if roof:
                entry["roof"] = {"shape": roof_shape, "height": roof_height}
            west, south = map(min, zip(*ring))
            east, north = map(max, zip(*ring))
            for x in range(floor(west * SCALE / BLOCK_SIZE), floor(east * SCALE / BLOCK_SIZE) + 1):
                for y in range(floor(south * SCALE / BLOCK_SIZE), floor(north * SCALE / BLOCK_SIZE) + 1):
                    blocks[f"{x}_{y}"].append(entry)
    for key, entries in sorted(blocks.items()):
        write_json(output / f"osm-{key}.json", sorted(entries, key=lambda entry: entry["id"]))
    return sorted(blocks)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("elevation", type=Path)
    parser.add_argument("osm", type=Path)
    parser.add_argument("--snapshot", required=True, help="Date the source files were retrieved, YYYY-MM-DD")
    args = parser.parse_args()
    output = Path(__file__).resolve().parent.parent / "public" / "neighborhood-data"
    with TemporaryDirectory() as workspace:
        scratch = Path(workspace)
        generated = scratch / "generated"
        generated.mkdir()
        terrain = terrain_blocks(args.elevation, scratch, generated)
        buildings = osm_blocks(args.osm, scratch, generated)
        if not terrain or not buildings:
            raise SystemExit("Both sources must contain records for San Francisco.")
        write_json(generated / "index.json", {
            "retrieved": args.snapshot, "terrain": terrain, "buildings": buildings,
        })
        output.mkdir(parents=True, exist_ok=True)
        for pattern in ("terrain-*.bin.gz", "osm-*.json"):
            for old_file in output.glob(pattern):
                if not (generated / old_file.name).exists():
                    old_file.unlink()
        for file in generated.iterdir():
            (output / file.name).write_bytes(file.read_bytes())
        print(f"Bundled {len(terrain)} USGS terrain blocks and {len(buildings)} OSM building blocks.")


if __name__ == "__main__":
    main()
