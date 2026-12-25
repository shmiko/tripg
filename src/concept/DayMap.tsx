import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { atlas } from '../atlas'
import type { Point } from '../routes'
import type { Activity } from '../types'
import type { Segment } from './dayline'

const credit =
  '<a href="https://openfreemap.org/">OpenFreeMap</a>, <a href="https://openmaptiles.org/">OpenMapTiles</a>, <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>'

// 0 is full daylight and 1 is night. Times suit Singapore, which barely varies.
export function dusk(t: number) {
  const ramp = (a: number, b: number) =>
    Math.max(0, Math.min(1, (t - a) / (b - a)))
  return Math.max(1 - ramp(390, 440), ramp(1122, 1192))
}
/** The low golden light in the hours before sunset. */
export function gold(t: number) {
  return Math.max(0, Math.min(1, (t - 1000) / 110, (1185 - t) / 40))
}

type Props = {
  days: Segment[][]
  active: number
  whole: boolean
  narrow: boolean
  t: number
  here: Point | null
  selected: string
  choose: (a: Activity) => void
}
export function DayMap(p: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map>(null)
  const sun = useRef<L.Marker>(null)
  const choose = useRef(p.choose)
  choose.current = p.choose
  const pins = useRef(new Map<string, HTMLElement>())
  const fit = useRef(() => {})

  useEffect(() => {
    const m = L.map(box.current!, {
      attributionControl: false,
      zoomControl: false,
      zoomSnap: 0.1,
      maxZoom: 17,
    })
    map.current = m
    L.control.attribution({ prefix: false, position: 'bottomright' }).addTo(m)
    const world = L.latLngBounds(atlas[0].bounds)
    m.options.maxBoundsViscosity = 1
    m.setMaxBounds(world)
    m.createPane('gold').style.zIndex = '250'
    L.rectangle(world.pad(0.3), {
      pane: 'gold',
      stroke: false,
      fillColor: '#ffb277',
      fillOpacity: 1,
      interactive: false,
    }).addTo(m)
    // The night edition sits above the day map and fades in after sunset.
    m.createPane('night').style.zIndex = '300'
    atlas.forEach(({ bounds }, i) => {
      const sheet = './images/poster/' + (i ? 'city' : 'wide')
      const layers = [
        L.imageOverlay(sheet + '-day.webp', bounds, {
          pane: 'tilePane',
          zIndex: i + 1,
          attribution: i ? '' : credit,
        }).addTo(m),
        L.imageOverlay(sheet + '-night.webp', bounds, {
          pane: 'night',
          zIndex: i + 1,
        }).addTo(m),
      ]
      // City lettering is too small to read from further out.
      if (i)
        m.on('zoomend', () =>
          layers.forEach((l) => l.setOpacity(m.getZoom() >= 13 ? 1 : 0)),
        )
    })
    m.setView([1.29, 103.85], 13)
    sun.current = L.marker([1.29, 103.85], {
      icon: L.divIcon({ className: 'sun-pin', iconSize: [30, 30] }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 2000,
    }).addTo(m)
    const watch = new ResizeObserver(() => {
      m.invalidateSize({ animate: false })
      fit.current()
    })
    watch.observe(box.current!)
    return () => {
      watch.disconnect()
      m.remove()
    }
  }, [])

  const shown = p.whole ? p.days.flat() : p.days[p.active]
  const signature = shown
    .map((s) => (s.type === 'stop' ? s.stop.id + s.stop.lat + s.stop.lng : ''))
    .join('')
  useEffect(() => {
    const m = map.current!
    const layer = L.layerGroup().addTo(m)
    const points: Point[] = []
    const labels: { at: Point; el: HTMLElement; width: number }[] = []
    pins.current.clear()
    for (const s of shown) {
      if (s.type !== 'stop' || s.stop.lat === null || s.stop.lng === null)
        continue
      const at: Point = [s.stop.lat, s.stop.lng]
      points.push(at)
      const html = document.createElement('span')
      const name = document.createElement('b')
      name.textContent = s.stop.title
      html.append(name)
      const marker = L.marker(at, {
        icon: L.divIcon({
          html,
          className: 'place-pin kind-' + s.stop.kind,
          iconSize: [18, 18],
        }),
        alt: s.stop.title,
      })
        .on('click', () => choose.current(s.stop))
        .addTo(layer)
      const el = marker.getElement()!
      el.setAttribute('aria-label', s.stop.title)
      pins.current.set(s.stop.id, el)
      labels.push({ at, el, width: s.stop.title.length * 7.6 + 30 })
    }
    const arrange = () => {
      const edge = m.getSize().x
      const taken = labels.map(({ at }) => {
        const { x, y } = m.latLngToContainerPoint(at)
        return [x - 9, y - 9, x + 9, y + 9]
      })
      labels.forEach(({ at, el, width }) => {
        const { x, y } = m.latLngToContainerPoint(at)
        const right = [x + 11, y - 12, x + 11 + width, y + 12]
        const left = [x - 11 - width, y - 12, x - 11, y + 12]
        const clear = (r: number[]) =>
          r[0] > 4 &&
          r[2] < edge - 4 &&
          taken.every(
            (o) => r[2] < o[0] || r[0] > o[2] || r[3] < o[1] || r[1] > o[3],
          )
        const side = clear(right) ? right : clear(left) ? left : null
        el.classList.toggle('left', side === left)
        el.classList.toggle('quiet', !side)
        if (side) taken.push(side)
      })
    }
    fit.current = () => {
      const size = m.getSize()
      if (!size.x || !size.y || !points.length) return
      // Never show past the edge of the printed map.
      const world = L.latLngBounds(atlas[0].bounds)
      m.setMinZoom(m.getBoundsZoom(world, true))
      m.fitBounds(L.latLngBounds(points), {
        animate: false,
        maxZoom: 15.6,
        paddingTopLeft: p.narrow ? [40, p.whole ? 140 : 186] : [Math.min(440, size.x * 0.31), 60],
        paddingBottomRight: p.narrow ? [40, p.whole ? 40 : 52] : [150, 76],
      })
      m.panInsideBounds(world, { animate: false })
      arrange()
    }
    fit.current()
    m.on('zoomend moveend', arrange)
    return () => {
      m.off('zoomend moveend', arrange)
      layer.remove()
    }
  }, [signature, p.whole, p.narrow])

  useEffect(() => {
    const layer = L.layerGroup().addTo(map.current!)
    p.days.forEach((day, i) => {
      if (!p.whole && i !== p.active) return
      const strong = i === p.active
      for (const s of day) {
        if (s.type !== 'travel' || s.travel.points.length < 2) continue
        if (strong)
          L.polyline(s.travel.points, {
            className: 'route-edge',
            weight: 10,
            interactive: false,
          }).addTo(layer)
        L.polyline(s.travel.points, {
          className: s.short ? 'route short' : 'route',
          weight: strong ? 4.5 : 2,
          opacity: strong ? 1 : 0.35,
          dashArray: s.travel.mode === 'walk' ? undefined : '2 9',
          interactive: false,
        }).addTo(layer)
      }
    })
    return () => {
      layer.remove()
    }
  }, [p.days, p.active, p.whole])

  useEffect(() => {
    const el = sun.current?.getElement()
    if (el) el.style.visibility = p.here ? '' : 'hidden'
    if (p.here) sun.current?.setLatLng(p.here)
  }, [p.here?.[0], p.here?.[1]])
  useEffect(() => {
    pins.current.forEach((el, id) =>
      el.classList.toggle('chosen', id === p.selected),
    )
  }, [p.selected, signature, p.whole])

  return (
    <div
      ref={box}
      className="map"
      aria-label="Map of the day"
    />
  )
}
