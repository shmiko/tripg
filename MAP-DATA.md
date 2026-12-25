# Singapore map data

The Singapore overview and city maps in `public/images/atlas*.png` and the walking graph in `src/walking-graph.json` use data from [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The map images are original renderings of the geographic data.

The walking graph is a derivative database distributed under the [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Its source is the OpenFreeMap planet snapshot `20261122_124456_pt`. When distributing the app or resulting maps, retain the visible credits and licence links. Provide recipients with the machine-readable graph under the same licence. Both ZIPs include the graph in `dist/assets/walking-graph-*.json`. Select **Journey → Walk → Download walking data** on a day with walking estimates. The full project ZIP also includes the original graph and generator.

The day and night poster maps in `public/images/poster` are further renderings of the same OpenFreeMap data, drawn by `tools/map/render.mjs`. The same credits and licence links apply. Street maps for other destinations are drawn live from the same service.

## What the estimates mean

The browser loads the graph on demand for central Singapore, Sentosa, Mandai and the Changi airport precinct. Once loaded, the planner calculates routes locally. No destination or GPS data is sent to a routing service. A fresh visit still needs the app and its assets.

The generator selects paths and streets from zoom 14 vector tiles, filters out explicit restrictions, splits same-level crossings and removes isolated fragments. The search favours walking paths over streets. It measures the resulting line in metres and rounds time up to the next minute at 4.8 km/h. Stop markers may be up to 135 m from the first or last mapped node. The estimated walk excludes those gaps. Long transfers, disconnected stops and places without nearby coverage return no estimate.

These are planning estimates. The source tiles simplify geometry and omit some paths, crossings, barriers and access restrictions. A line crossing another at the same level may have no real connection. Estimates ignore wait times, gates, accessibility, stairs, opening hours and temporary works. Check directions and on-site signs before setting out.

## Rebuilding the graph

The app needs no Python or remote tile access at runtime. Regeneration requires Python 3.12, curl, and an available source snapshot or cached copies of its vector tiles.

```sh
python3 -m venv /tmp/calmapit-walking
/tmp/calmapit-walking/bin/python -m pip install mapbox-vector-tile==2.3.0 shapely==2.2.0
TILE_CACHE=/tmp/calmapit-tiles /tmp/calmapit-walking/bin/python tools/walking/build.py
node --test test/walking.test.mjs
npm run build
```

OpenFreeMap rotates snapshot URLs. If the original snapshot expires, use cached tiles for the same version or update the snapshot ID in the generator and review all route changes. Each graph row begins with a cost multiplier in tenths, followed by node IDs encoding longitude and latitude offsets in units of 0.00001 degrees. Consecutive IDs define bidirectional edges.
