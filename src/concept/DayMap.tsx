import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Point } from '../routes'
import type { Activity } from '../types'
import type { Segment } from './dayline'
import type { Sheet } from './destinations'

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
  sheets: Sheet[]
  /** Draw streets for anywhere, in place of the printed sheets. */
  live: boolean
  /** The streets can't be drawn here, so the sheets have to do. */
  failed: () => void
  centre?: Point
  days: Segment[][]
  active: number
  whole: boolean
  narrow: boolean
  t: number
  here: Point | null
  selected: string
  choose: (a: Activity) => void
  /** When set, the next click on the map answers with its position. */
  pick?: (p: Point) => void
}
/** Within a day trip of the destination. */
export function near(centre: Point | undefined, at: Point) {
  return !centre || L.latLng(centre).distanceTo(at) < 300000
}
export function DayMap(p: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map>(null)
  const sun = useRef<L.Marker>(null)
  const choose = useRef(p.choose)
  choose.current = p.choose
  const pins = useRef(new Map<string, HTMLElement>())
  const fit = useRef(() => {})
  const bounds = ([w, s, e, n]: Sheet['box']) =>
    L.latLngBounds([s, w], [n, e])
  const world = bounds(p.live ? [-180, -72, 180, 80] : p.sheets[0].box)
  // City sheets are 1800 pixels wide. Going much closer than that blurs them.
  const [west, , east] = p.sheets[0].box
  const closest = p.live
    ? 15.6
    : p.sheets[0].url.endsWith('world')
    ? 4.2
    : p.sheets.length > 1
      ? 15.6
      : Math.min(15.6, Math.log2((360 * 1800) / 256 / (east - west)) + 1)

  const night = dusk(p.t) > 0 && !p.whole
  const lit = useRef(false)
  const [ready, setReady] = useState<typeof import('./liveMap')>()
  useEffect(() => {
    if (!p.live) return
    let current = true
    // Lettering is drawn onto the map, so its font has to arrive first.
    Promise.all([import('./liveMap'), document.fonts.load("16px 'Jost Variable'")])
      .then(([streets]) => {
        if (!current) return
        streets.streets('day', 'tilePane', p.failed).addTo(map.current!)
        setReady(streets)
      })
      .catch(() => current && p.failed())
    return () => {
      current = false
    }
  }, [])
  // The night edition costs as much to draw as the day, so wait for dusk.
  useEffect(() => {
    if (!ready || !night || lit.current) return
    lit.current = true
    ready.streets('night', 'night', () => {}).addTo(map.current!)
  }, [ready, night])

  useEffect(() => {
    const m = L.map(box.current!, {
      attributionControl: false,
      zoomControl: false,
      zoomSnap: 0.1,
      maxZoom: closest + 1.4,
    })
    map.current = m
    L.control.attribution({ prefix: false, position: 'bottomright' }).addTo(m)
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
    if (p.live) m.attributionControl.addAttribution(credit)
    else p.sheets.forEach(({ url, box }, i) => {
      const layers = [
        L.imageOverlay(url + '-day.webp', bounds(box), {
          pane: 'tilePane',
          zIndex: i + 1,
          attribution: i ? '' : credit,
        }).addTo(m),
        L.imageOverlay(url + '-night.webp', bounds(box), {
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
    m.setView(p.centre ?? world.getCenter(), 3)
    sun.current = L.marker(world.getCenter(), {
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
    .flatMap((s) =>
      s.type === 'stop'
        ? [s.stop.id, s.stop.lat, s.stop.lng, s.stop.title, s.stop.kind]
        : [],
    )
    .join('|')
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
      // A stop can sit outside this map after the destination changes.
      // One far away would shrink the rest to a dot.
      if (world.contains(at) && near(p.centre, at)) points.push(at)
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
      if (!size.x || !size.y) return
      // Never show past the edge of the printed map.
      m.setMinZoom(m.getBoundsZoom(world, true))
      if (!points.length) {
        m.setView(
          p.centre ?? world.getCenter(),
          !p.centre
            ? m.getMinZoom()
            : p.live
              ? 12.6
              : closest < 6
                ? closest
                : m.getMinZoom(),
          { animate: false },
        )
        return
      }
      m.fitBounds(L.latLngBounds(points), {
        animate: false,
        maxZoom: closest,
        paddingTopLeft: p.narrow ? [40, p.whole ? 140 : 186] : [Math.min(440, size.x * 0.31), 60],
        paddingBottomRight: p.narrow ? [40, p.whole ? 76 : 92] : [150, 76],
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
  }, [signature, p.whole, p.narrow, p.centre?.[0]])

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
    const { pick } = p
    if (!pick) return
    const m = map.current!
    const click = (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng.wrap()
      pick([+lat.toFixed(5), +lng.toFixed(5)])
    }
    m.on('click', click)
    return () => {
      m.off('click', click)
    }
  }, [p.pick])
  useEffect(() => {
    pins.current.forEach((el, id) =>
      el.classList.toggle('chosen', id === p.selected),
    )
    // Its panel opens on the right. Slide the stop out from underneath.
    const m = map.current!
    const stop = shown.find((s) => s.type === 'stop' && s.stop.id === p.selected)
    if (p.narrow || stop?.type !== 'stop' || stop.stop.lat === null || stop.stop.lng === null)
      return
    const at: Point = [stop.stop.lat, stop.stop.lng]
    const edge = m.getSize().x - 400
    const { x } = m.latLngToContainerPoint(at)
    if (world.contains(at) && near(p.centre, at) && x > edge)
      m.panBy([Math.round(x - edge + 40), 0])
  }, [p.selected, signature, p.whole])

  return (
    <div
      ref={box}
      className={p.live ? 'map live' : 'map'}
      aria-label="Map of the day"
    />
  )
}
