import type { Activity, Place, Trip } from './types'

const day = 86_400_000
const images = new Set([
  '',
  'airport',
  'aquarium',
  'beach',
  'chinatown',
  'dinner',
  'flyer',
  'gardens',
  'hotel',
  'hotelview',
  'jewel',
  'little',
  'mandai',
  'marina',
  'merlion',
  'orchard',
  'skyline',
  'sunset',
  'universal',
])

/** A photo chosen from Wikimedia Commons, stored as its path there. */
const isPhoto = (image: string) =>
  /^commons:\w\/\w\w\/[^/\s"'<>\\]+\.jpe?g$/i.test(image)

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function record(
  value: unknown,
  label: string,
): asserts value is Record<string, unknown> {
  check(
    value && typeof value === 'object' && !Array.isArray(value),
    label + ' must be an object.',
  )
}

function text(
  value: unknown,
  max: number,
  label: string,
  required = false,
): string {
  check(
    typeof value === 'string' && (!required || value.trim()),
    label + ' is missing or invalid.',
  )
  check(value.length <= max, label + ' must be at most ' + max + ' characters.')
  return value
}

function integer(value: unknown, max: number, label: string): number {
  check(
    typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= max,
    label + ' must be a whole number between 1 and ' + max + '.',
  )
  return value
}

function date(value: unknown, label: string): string {
  check(
    typeof value === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    label + ' must be a valid date in YYYY-MM-DD format.',
  )
  return value
}

function items<T>(
  input: unknown,
  max: number,
  name: string,
  parse: (value: Record<string, unknown>, label: string, id: string) => T,
): T[] {
  check(
    Array.isArray(input) && input.length <= max,
    name + ' list must contain at most ' + max + ' items.',
  )
  const ids = new Set<string>()
  return Array.from(input, (value, index) => {
    const label = name + ' ' + (index + 1)
    record(value, label)
    const id = text(value.id, 128, label + ' ID', true)
    check(!ids.has(id), label + ' has a duplicate ID.')
    ids.add(id)
    return parse(value, label, id)
  })
}

function place(input: Record<string, unknown>, label: string, id: string): Place {
  const { lat, lng } = input
  check(
    (lat === null && lng === null) ||
      (typeof lat === 'number' &&
        Math.abs(lat) <= 90 &&
        typeof lng === 'number' &&
        Math.abs(lng) <= 180),
    label + ' needs valid latitude and longitude, or neither.',
  )
  const image = text(input.image, 500, label + ' image')
  check(images.has(image) || isPhoto(image), label + ' uses an unknown image.')
  return {
    id,
    lat,
    lng,
    image,
    title: text(input.title, 200, label + ' name', true),
    duration: integer(input.duration, 1440, label + ' duration in minutes'),
    location: text(input.location, 300, label + ' location'),
    notes: text(input.notes, 5000, label + ' notes'),
    kind: text(input.kind, 80, label + ' category'),
  }
}

/** Parse a saved trip as fresh records. Only recognised fields cross the import boundary. */
export function importTrip(input: unknown): Trip {
  record(input, 'The trip file')
  text(input.id, 128, 'Trip ID', true)
  const title = text(input.title, 200, 'Trip name', true)
  const destination = text(input.destination, 200, 'Destination', true)
  const travellers = integer(input.travellers, 99, 'Travellers')
  const start = date(input.start, 'Start date')
  const end = date(input.end, 'End date')
  check(
    end >= start && Date.parse(end) - Date.parse(start) < 90 * day,
    'The trip must span 1 to 90 days.',
  )
  check(
    !('archived' in input) || typeof input.archived === 'boolean',
    'Invalid archive status.',
  )

  const activities = items<Activity>(
    input.activities,
    1000,
    'Stop',
    (stop, label) => {
      const when = date(stop.date, label + ' date')
      check(when >= start && when <= end, label + ' is outside the trip dates.')
      const { time } = stop
      check(
        typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time),
        label + ' needs a valid time in HH:mm format.',
      )
      return { ...place(stop, label, crypto.randomUUID()), date: when, time }
    },
  )
  const trip: Trip = {
    id: crypto.randomUUID(),
    title,
    destination,
    travellers,
    start,
    end,
    activities,
    archived: false,
  }
  if ('image' in input) {
    const image = text(input.image, 500, 'Cover photo')
    check(!image || isPhoto(image), 'The cover photo is not recognised.')
    trip.image = image
  }
  if ('savedPlaces' in input) {
    // Catalogue IDs are stable across trips so the same place stays bookmarked.
    trip.savedPlaces = items(input.savedPlaces, 300, 'Saved place', place)
  }
  if ('checklist' in input) {
    trip.checklist = items(
      input.checklist,
      100,
      'Checklist item',
      (item, label) => {
        check(
          typeof item.done === 'boolean',
          label + ' has an invalid completion status.',
        )
        return {
          id: crypto.randomUUID(),
          title: text(item.title, 150, label + ' title', true),
          done: item.done,
        }
      },
    )
  }
  return trip
}

export function duplicateTrip(trip: Trip, title: string, start: string): Trip {
  const copy = importTrip(trip)
  copy.title = text(title, 200, 'Trip name', true).trim()
  copy.start = date(start, 'Start date')
  // Date-only ISO strings parse at UTC midnight, so timezone changes never shift the day index.
  const delta = Date.parse(copy.start) - Date.parse(trip.start)
  function shift(value: string): string {
    const result = new Date(Date.parse(value) + delta)
    check(
      result.getUTCFullYear() <= 9999,
      'Choose an earlier start date so the trip ends by 31 December 9999.',
    )
    return result.toISOString().slice(0, 10)
  }
  copy.end = shift(trip.end)
  for (const stop of copy.activities) stop.date = shift(stop.date)
  for (const item of copy.checklist ?? []) item.done = false
  return copy
}
