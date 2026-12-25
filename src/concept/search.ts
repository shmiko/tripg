import type { Point } from '../routes'
import type { Place } from '../types'

type Feature = {
  geometry: { coordinates: number[] }
  properties: Record<string, string | number | undefined>
}

const food =
  /^(restaurant|cafe|bar|pub|fast_food|food_court|ice_cream|biergarten|marketplace)$/
const stay =
  /^(hotel|hostel|guest_house|apartment|motel|chalet|camp_site|resort)$/
const transport =
  /^(bus_station|ferry_terminal|taxi|car_rental|bicycle_rental|parking)$/
const activity = /^(theme_park|zoo|aquarium|theatre|cinema|nightclub|casino|spa)$/

// The same length of visit the guide would suggest.
function describe(group: string, value: string): Pick<Place, 'kind' | 'duration'> {
  if (food.test(value) || group === 'shop' && value === 'bakery')
    return { kind: 'Food', duration: 75 }
  if (stay.test(value)) return { kind: 'Stay', duration: 30 }
  if (transport.test(value) || /^(railway|aeroway|public_transport)$/.test(group))
    return { kind: 'Transport', duration: 30 }
  if (activity.test(value) || /^(shop|leisure|sport)$/.test(group))
    return { kind: 'Activity', duration: 90 }
  return { kind: 'Sight', duration: 60 }
}

// Named things nobody plans a visit to, which crowd out the ones they do.
const clutter =
  /^(highway|landuse|boundary|power|emergency)=|=(yes|parking|platform|board|train_station_entrance|subway_entrance|stop|house|residential)$/

function kilometres([a, b]: Point, [c, d]: Point) {
  const rad = Math.PI / 180
  const x = (d - b) * rad * Math.cos(((a + c) / 2) * rad)
  return Math.hypot(x, (c - a) * rad) * 6371
}

/** Turns search results into places, leaving out clutter and repeats. */
export function toPlaces(features: Feature[], centre?: Point): Place[] {
  const list: Place[] = []
  for (const { geometry, properties: p } of features) {
    const [lng, lat] = geometry.coordinates
    const title = String(p.name ?? '').trim().slice(0, 200)
    const group = String(p.osm_key)
    const value = String(p.osm_value)
    if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) continue
    if (clutter.test(group + '=' + value)) continue
    // A day trip is fine. The same name on another continent is not.
    if (centre && kilometres(centre, [lat, lng]) > 200) continue
    const repeat = list.some(
      (x) =>
        x.title.toLowerCase() === title.toLowerCase() &&
        kilometres([x.lat!, x.lng!], [lat, lng]) < 0.3,
    )
    if (repeat) continue
    const area = [p.street, p.district, p.city, centre ? '' : p.country]
    list.push({
      id: `osm-${p.osm_type}${p.osm_id}`,
      title,
      location: [...new Set(area.filter(Boolean))].join(', ').slice(0, 300),
      ...describe(group, value),
      lat: +lat.toFixed(5),
      lng: +lng.toFixed(5),
      notes: '',
      image: '',
    })
  }
  return list.slice(0, 5)
}

/** Looks a place up in OpenStreetMap, nearest to the trip first. */
export async function searchPlaces(
  query: string,
  centre: Point | undefined,
  signal: AbortSignal,
) {
  const fields = new URLSearchParams({ q: query, limit: '15', lang: 'en' })
  if (centre) {
    fields.set('lat', centre[0].toFixed(2))
    fields.set('lon', centre[1].toFixed(2))
  }
  const res = await fetch('https://photon.komoot.io/api/?' + fields, {
    signal,
    credentials: 'omit',
  })
  if (!res.ok) throw new Error('Search failed')
  return toPlaces((await res.json()).features, centre)
}
