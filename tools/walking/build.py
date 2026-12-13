"""Regenerate the ODbL Singapore walking snapshot. See MAP-DATA.md."""
import json
import math
import os
from collections import defaultdict
from pathlib import Path
from subprocess import run

import mapbox_vector_tile
from shapely import box, get_parts, unary_union, STRtree
from shapely.geometry import LineString

SOURCE = "https://tiles.openfreemap.org/planet/20261122_124456_pt"
CACHE = Path(os.environ.get("TILE_CACHE", ".tile-cache"))
CACHE.mkdir(exist_ok=True)
OUTPUT = Path(__file__).resolve().parents[2] / "src" / "walking-graph.json"
# Zoom 14 vector tiles, 4096 grid units per tile.
SIZE = 2**14 * 4096
REGIONS = [
    (103.806, 1.242, 103.875, 1.319),  # Sentosa, Botanic Gardens & city
    (103.784, 1.397, 103.802, 1.412),  # Mandai
    (103.977, 1.348, 103.996, 1.370),  # Changi
]


def project(lon, lat):
    y = math.asinh(math.tan(math.radians(lat))) / math.pi
    return (lon + 180) * SIZE / 360, (1 - y) * SIZE / 2


def pack(x, y):
    lon = 360 * x / SIZE - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / SIZE))))
    return round((lon - 103.78) * 100000) * 20000 + round((lat - 1.24) * 100000)


def weight(props):
    # Scores affect the route search only. Distances use unweighted geometry.
    cls, foot = props["class"], props.get("foot")
    if foot in ("no", "private", "use_sidepath") or props.get("access") in ("no", "private"):
        return None
    if props.get("ramp") or props.get("toll"):
        return None
    if cls == "path":
        if props.get("subclass") == "cycleway" and foot not in ("yes", "designated"):
            return None
        return 10
    if cls == "service":
        if props.get("brunnel") == "tunnel" or props.get("service") in ("driveway", "parking_aisle"):
            return None
        return 16
    if cls in ("minor", "tertiary", "primary", "secondary"):
        if props.get("brunnel") == "tunnel" and foot != "yes":
            return None
        return 12 if cls == "minor" or foot == "yes" else 15


def collect(region):
    west, south, east, north = region
    x0, y0 = project(west, north)
    x1, y1 = project(east, south)
    for x in range(int(x0 // 4096), int(x1 // 4096) + 1):
        for y in range(int(y0 // 4096), int(y1 // 4096) + 1):
            target = CACHE / f"14-{x}-{y}.pbf"
            if not target.exists():
                data = run(["curl", "-fsSL", f"{SOURCE}/14/{x}/{y}.pbf"], capture_output=True, check=True)
                target.write_bytes(data.stdout)
            data = mapbox_vector_tile.decode(target.read_bytes(), default_options={"y_coord_down": True})
            boundary = box(max(x0, x*4096), max(y0, y*4096),
                           min(x1, (x+1)*4096), min(y1, (y+1)*4096))
            for feature in data.get("transportation", {}).get("features", []):
                g, p = feature["geometry"], feature["properties"]
                cost = weight(p)
                if not cost or "LineString" not in g["type"]:
                    continue
                parts = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
                level = int(p.get("layer", 0))
                for part in parts:
                    line = LineString([(x*4096+i, y*4096+j) for i, j in part])
                    for segment in get_parts(line.intersection(boundary)):
                        if segment.length:
                            yield level, cost, segment


def build():
    lines = defaultdict(list)
    for region in REGIONS:
        for level, cost, line in collect(region):
            lines[level].append((cost, line))
    paths = []
    for collection in lines.values():
        # Split at same-level crossings before simplifying. Keep the original
        # path priority by matching each piece to its source line.
        index = STRtree([line for cost, line in collection])
        layers = defaultdict(list)
        for part in get_parts(unary_union([line for cost, line in collection])):
            midpoint = part.interpolate(.5, normalized=True)
            layers[collection[index.nearest(midpoint)][0]].append(part)
        for weight_, parts in layers.items():
            for segment in parts:
                codes = [weight_]
                for i, j in segment.simplify(2.5).coords:
                    code = pack(i, j)
                    if code != codes[-1]:
                        codes.append(code)
                if len(codes) >= 3:
                    paths.append(codes)
    # Keep the connected street network in each region, not isolated
    # fragments such as an internal platform, an aisle or a private loop.
    neighbours = defaultdict(list)
    for _, *vertices in paths:
        for a, b in zip(vertices, vertices[1:]):
            neighbours[a].append(b)
            neighbours[b].append(a)
    keep = set()
    while neighbours:
        stack = [next(iter(neighbours))]
        component = set()
        while stack:
            at = stack.pop()
            if at in component:
                continue
            component.add(at)
            stack.extend(neighbours.pop(at))
        if len(component) >= 500:
            keep.update(component)
    paths = [path for path in paths if path[1] in keep]
    OUTPUT.write_text(json.dumps(paths, separators=(",", ":")) + "\n")
    print(f"{len(paths)} paths in {OUTPUT}")


if __name__ == "__main__":
    build()
