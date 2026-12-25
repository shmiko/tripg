// Street maps for places without a printed sheet, drawn in the browser from
// OpenFreeMap vector tiles. Loaded only when needed, as it is a large library.
import L from 'leaflet'
import {
  setWorkerUrl,
  type ExpressionSpecification,
  type LayerSpecification,
  type StyleSpecification,
} from 'maplibre-gl'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'

setWorkerUrl(new URL(workerUrl, location.href).href)

const p = {
  land: '#f3f4f1', park: '#dfe8db', wood: '#d5e1d1', sand: '#efeadb', built: '#eeefec',
  building: '#e3e5e1', minor: '#ffffff', middle: '#ffffff', major: '#ffffff',
  casing: '#d9dcd7', rail: '#cfd3ce', text: '#4a5650', sea: '#c4d6da',
  seaText: '#5a737b', seaHalo: '#d6e3e6',
}

const source = 'streets'
const is = (...classes: string[]): ExpressionSpecification => [
  'match', ['get', 'class'], classes, true, false,
]
/** Widths grow from a whole country to a single street. */
const grow = (far: number, city: number, street: number): ExpressionSpecification => [
  'interpolate', ['exponential', 1.4], ['zoom'], 5, far, 11, city, 16, street,
]

function style(): StyleSpecification {
  const fill = (
    id: string,
    layer: string,
    colour: string,
    filter?: ExpressionSpecification,
    opacity = 1,
  ): LayerSpecification => ({
    id, type: 'fill', source, 'source-layer': layer,
    ...(filter && { filter }),
    paint: { 'fill-color': colour, 'fill-opacity': opacity },
  })
  const road = (
    id: string,
    classes: string[],
    colour: string,
    width: ExpressionSpecification,
    extra: object = {},
    minzoom = 0,
  ): LayerSpecification => ({
    id, type: 'line', source, 'source-layer': 'transportation', minzoom,
    filter: is(...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': colour, 'line-width': width, ...extra },
  })
  const label = (
    id: string,
    layer: string,
    classes: string[],
    size: ExpressionSpecification | number,
    zooms: [number, number],
    sea = false,
  ): LayerSpecification => ({
    id, type: 'symbol', source, 'source-layer': layer,
    minzoom: zooms[0], maxzoom: zooms[1],
    filter: is(...classes),
    layout: {
      'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
      // Drawn from the page's own font, so no glyphs are downloaded.
      'text-font': ['Instrument Sans Variable'],
      'text-size': size,
      'text-max-width': 7,
      'text-padding': 18,
    },
    paint: {
      'text-color': sea ? p.seaText : p.text,
      'text-halo-color': sea ? p.seaHalo : p.land,
      'text-halo-width': 1.6,
      'text-opacity': 0.85,
    },
  })
  const major = ['motorway', 'trunk', 'primary']
  const middle = ['secondary', 'tertiary']
  return {
    version: 8,
    sources: {
      [source]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': p.land } },
      fill('built', 'landuse', p.built, is('residential', 'commercial', 'industrial', 'retail')),
      fill('cover', 'landcover', p.park, is('grass', 'wetland', 'farmland'), 0.6),
      fill('park', 'park', p.park, undefined, 0.55),
      fill('wood', 'landcover', p.wood, is('wood'), 0.85),
      fill('sand', 'landcover', p.sand, is('sand')),
      fill('water', 'water', p.sea),
      {
        id: 'river', type: 'line', source, 'source-layer': 'waterway',
        filter: is('river', 'canal'),
        paint: { 'line-color': p.sea, 'line-width': grow(0.5, 1.5, 5) },
      },
      {
        id: 'runway', type: 'line', source, 'source-layer': 'aeroway',
        filter: is('runway'),
        paint: { 'line-color': p.minor, 'line-width': grow(0, 4, 40) },
      },
      { ...fill('building', 'building', p.building), minzoom: 13.5 } as LayerSpecification,
      road('path', ['path'], p.minor, grow(0, 0.5, 1.6), { 'line-dasharray': [1, 2] }, 14),
      road('rail', ['rail', 'transit'], p.rail, grow(0.2, 0.7, 1.6), { 'line-opacity': 0.7 }, 9),
      road('minor', ['minor', 'service'], p.minor, grow(0, 0.6, 5), {}, 11),
      road('middle-edge', middle, p.casing, grow(0, 2, 10), {}, 10),
      road('major-edge', major, p.casing, grow(0.6, 3.4, 13), {}, 6),
      road('middle', middle, p.middle, grow(0, 1.2, 8), {}, 9),
      road('major', major, p.major, grow(0.4, 2, 10)),
      label('sea', 'water_name', ['bay', 'strait', 'sea', 'ocean', 'lake'], 15, [2, 15], true),
      label('hood', 'place', ['suburb', 'quarter', 'neighbourhood', 'island'], 14, [12, 22]),
      label('town', 'place', ['town', 'village'], 14, [9, 15]),
      label('city', 'place', ['city'], ['interpolate', ['linear'], ['zoom'], 4, 13, 11, 20], [4, 13]),
      label('country', 'place', ['country'], 15, [1, 6]),
    ],
  }
}

/** The street map. Calls failed() if it can't be drawn. */
export function streets(failed: () => void) {
  let ready = false
  const layer = maplibreGL({ style: style(), pane: 'tilePane', attributionControl: false } as Parameters<typeof maplibreGL>[0])
  layer.on('add', () => {
    const gl = layer.getMaplibreMap()
    gl.on('load', () => (ready = true))
    // One missing tile is no reason to give up a map that already works.
    gl.on('error', () => {
      if (!ready) failed()
    })
  })
  return layer as L.Layer
}
