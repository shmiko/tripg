import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import {
  LocateFixed,
  Minus,
  Plus,
  Maximize,
  Minimize,
  MapPinPlus,
  MapPinned,
} from 'lucide-react'
import type { Leg } from './routes'
import type { Activity } from './types'
import { atlas } from './atlas'
import 'leaflet/dist/leaflet.css'

type Props = {
  stops: Activity[]
  legs: Leg[]
  selected: string
  choose: (id: string) => void
  add: (lat: number, lng: number) => void
  expanded: boolean
  expand: () => void
  singapore: boolean
  destination: string
}
const credit =
  '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>'
export function TripMap({
  stops,
  legs,
  selected,
  choose,
  add,
  expanded,
  expand,
  singapore,
  destination,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const reset = useRef(() => {})
  const markers = useRef(new Map<string, L.Marker>())
  const [placing, setPlacing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [streets, setStreets] = useState(false)
  const [centre, setCentre] = useState<L.LatLngTuple>()
  const online = streets && !failed
  const selectRef = useRef(choose)
  selectRef.current = choose
  const plotted = stops.filter((a) => a.lat !== null)
  const local =
    atlas.length > 0 &&
    (plotted.length
      ? plotted.every((a) =>
          L.latLngBounds(atlas[0].bounds).contains([a.lat!, a.lng!]),
        )
      : singapore)
  useEffect(() => {
    if (local) return
    let active = true
    import('./cities.json', { with: { type: 'json' } }).then(
      ({ default: places }) => {
        const key = destination.split(',')[0].trim().toLowerCase()
        if (active)
          setCentre(
            Object.hasOwn(places, key)
              ? (places[key as keyof typeof places] as L.LatLngTuple)
              : undefined,
          )
      },
    )
    return () => {
      active = false
    }
  }, [destination, local])
  useEffect(() => {
    const map = L.map(container.current!, {
      attributionControl: false,
      zoomControl: false,
      zoomSnap: 0.1,
      zoomDelta: 1,
      minZoom: 2,
      maxZoom: local ? 17 : online ? 19 : 8,
      worldCopyJump: false,
    })
    mapRef.current = map
    L.control.attribution({ prefix: false }).addTo(map)
    if (local) {
      const bounds = L.latLngBounds(atlas[0].bounds)
      map.setMaxBounds(bounds.pad(0.08))
      atlas.forEach(({ url, bounds }, idx) => {
        const image = L.imageOverlay(url, bounds, {
          pane: 'tilePane',
          attribution: idx === 0 ? credit : '',
          zIndex: idx + 1,
        }).addTo(map)
        if (idx)
          map.on('zoomend', () => image.setOpacity(map.getZoom() >= 13 ? 1 : 0))
      })
    } else if (!online) {
      L.imageOverlay(
        './images/world.svg',
        [
          [-85.0511, -180],
          [85.0511, 180],
        ],
        { pane: 'tilePane', attribution: 'Natural Earth' },
      ).addTo(map)
      map.setMaxBounds([
        [-85, -180],
        [85, 180],
      ])
      if (centre) {
        const name = document.createElement('strong')
        name.textContent = destination
        L.circleMarker(centre, { radius: 5, color: '#315e49', fillOpacity: 1 })
          .addTo(map)
          .bindTooltip(name, { permanent: true, direction: 'top' })
      }
    } else {
      const tiles = L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
        {
          maxZoom: 19,
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/attributions">CARTO</a>',
        },
      )
      tiles.on('tileerror', () => setFailed(true)).addTo(map)
    }
    const resize = new ResizeObserver(() => {
      map.invalidateSize()
      reset.current()
    })
    resize.observe(container.current!)
    return () => {
      resize.disconnect()
      map.remove()
      mapRef.current = null
    }
  }, [local, online, centre])

  useEffect(() => {
    const map = mapRef.current!
    const layer = L.layerGroup().addTo(map)
    const points: L.LatLngTuple[] = []
    markers.current.clear()
    const named: L.Marker[] = []
    stops.forEach((a, i) => {
      if (a.lat === null || a.lng === null) return
      const pos: L.LatLngTuple = [a.lat, a.lng]
      points.push(pos)
      const label = document.createElement('span')
      label.className = 'pin-label'
      label.textContent = a.title
      const badge = document.createElement('b')
      const digit = document.createElement('span')
      digit.className = 'digit'
      digit.textContent = String(i + 1)
      badge.append(digit)
      const pin = document.createElement('div')
      pin.className = 'pin'
      pin.append(badge, label)
      const marker = L.marker(pos, {
        icon: L.divIcon({
          html: pin,
          className: 'map-pin',
          iconSize: [36, 42],
          iconAnchor: [18, 42],
        }),
        title: a.title,
      })
        .on('click', () => selectRef.current(a.id))
        .addTo(layer)
      marker
        .getElement()
        ?.setAttribute('aria-label', 'Stop ' + (i + 1) + ', ' + a.title)
      markers.current.set(a.id, marker)
      named.push(marker)
    })
    const layout = () => {
      const size = map.getSize()
      const taken: { x: number; y: number }[] = []
      named.forEach((m) => {
        const pt = map.latLngToContainerPoint(m.getLatLng())
        const el = m.getElement()!
        const flip = pt.x > size.x * 0.53
        el.classList.toggle('flip', flip)
        const x = pt.x + (flip ? -80 : 80)
        const overlap = taken.some(
          (p) => Math.abs(x - p.x) < 155 && Math.abs(pt.y - p.y) < 48,
        )
        el.classList.toggle(
          'crowded',
          overlap || Math.max(pt.x, size.x - pt.x) < 176,
        )
        taken.push({ x, y: pt.y })
      })
    }
    reset.current = () => {
      if (!map.getSize().x || !map.getSize().y) return
      if (local) map.setMinZoom(map.getBoundsZoom(atlas[0].bounds))
      if (points.length) {
        const pad = Math.min(105, map.getSize().x * 0.19)
        map.fitBounds(L.latLngBounds(points), {
          animate: false,
          paddingTopLeft: [pad, Math.min(115, map.getSize().y * 0.29)],
          paddingBottomRight: [pad, Math.min(87, map.getSize().y * 0.21)],
          maxZoom: local ? 15.9 : online ? 16 : 6,
        })
      } else if (local) map.fitBounds(atlas[0].bounds, { animate: false })
      else if (centre) map.setView(centre, online ? 12 : 5, { animate: false })
      else map.setView([20, 0], 2, { animate: false })
      layout()
    }
    reset.current()
    map.on('moveend', layout)
    return () => {
      map.off('moveend', layout)
      layer.remove()
    }
  }, [stops, local, online, centre])
  // Route updates should never reset the user's zoom or the selected pin.
  useEffect(() => {
    const layer = L.layerGroup().addTo(mapRef.current!)
    for (const leg of legs) {
      if (leg.points.length < 2) continue
      const walk = leg.minutes !== null
      L.polyline(leg.points, {
        weight: 8,
        color: '#fffdf4',
        opacity: 0.96,
        interactive: false,
      }).addTo(layer)
      L.polyline(leg.points, {
        weight: 4.5,
        color: '#ba6325',
        dashArray: walk ? undefined : '8 7',
        interactive: false,
      }).addTo(layer)
    }
    return () => {
      layer.remove()
    }
  }, [legs, local, online, centre])
  useEffect(() => {
    markers.current.forEach((m, id) => {
      m.getElement()?.classList.toggle('chosen', id === selected)
      m.setZIndexOffset(id === selected ? 1000 : 0)
      if (id === selected)
        mapRef.current?.panInside(m.getLatLng(), { padding: [45, 62] })
    })
  }, [selected, stops, local, online, centre])
  useEffect(() => {
    const map = mapRef.current!
    if (!placing) return
    function pick(e: L.LeafletMouseEvent) {
      setPlacing(false)
      add(+e.latlng.lat.toFixed(6), +e.latlng.wrap().lng.toFixed(6))
    }
    map.on('click', pick)
    return () => {
      map.off('click', pick)
    }
  }, [placing, local, online, centre, add])
  return (
    <div className={'mapbox ' + (placing ? 'placing' : '')}>
      <div ref={container} className="leaflet" aria-label="Daily route map" />
      <div className="map-tools">
        <button
          title={expanded ? 'Exit full screen' : 'Expand map'}
          onClick={expand}
        >
          {expanded ? <Minimize /> : <Maximize />}
        </button>
        <button
          title="Add a stop by dropping a pin"
          aria-pressed={placing}
          onClick={() => setPlacing(!placing)}
        >
          <MapPinPlus />
        </button>
      </div>
      <div className="map-tools zoom">
        <button title="Zoom in" onClick={() => mapRef.current?.zoomIn()}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => mapRef.current?.zoomOut()}>
          <Minus />
        </button>
        <button title="Fit day to map" onClick={() => reset.current()}>
          <LocateFixed />
        </button>
      </div>
      {placing ? (
        <button className="map-hint" onClick={() => setPlacing(false)}>
          Tap the map to add a stop · Cancel
        </button>
      ) : !local && !online ? (
        <button
          className="map-hint"
          title="Load detailed tiles from CARTO for this area"
          onClick={() => {
            setFailed(false)
            setStreets(true)
          }}
        >
          {failed
            ? 'Street map unavailable · Retry'
            : 'Load street map · CARTO'}
        </button>
      ) : !plotted.length ? (
        <div className="map-hint">
          <MapPinned size={16} /> Add coordinates or drop a pin
        </div>
      ) : null}
    </div>
  )
}
