// Real photographs for places, from Wikipedia and Wikimedia Commons.
import cities from './cityPhotos.json'
import type { Point } from '../routes'

/** `path` is the file's place on Wikimedia, such as "a/ab/Name.jpg". */
export type Photo = { path: string; by?: string; licence?: string; near?: string }

type Page = {
  title: string
  index?: number
  thumbnail?: { source: string }
  original?: { width: number; height: number }
  coordinates?: { lat: number; lon: number }[]
}
type Wanted = { title: string; lat: number | null; lng: number | null }

const base = 'https://upload.wikimedia.org/wikipedia/commons/thumb/'
/** Wikimedia only makes a few widths. These are three of them. */
export const photoUrl = (path: string, width: 500 | 1280 | 1920) =>
  `${base}${path}/${width}px-${path.split('/').pop()}`
export const photoPage = (path: string) =>
  'https://commons.wikimedia.org/wiki/File:' + path.split('/').pop()

/** A photo somebody chose is kept with the stop or trip. */
export const pack = (path: string) => 'commons:' + path
export const unpack = (image?: string) =>
  image?.startsWith('commons:') ? image.slice(8) : ''

function pathOf(thumb?: string) {
  const m = /\/commons\/(?:thumb\/)?(\w\/\w\w\/[^/?]+\.jpe?g)/i.exec(thumb ?? '')
  return m ? m[1] : ''
}
const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const metres = (a: Point, b: Point) => {
  const rad = Math.PI / 180
  return (
    6371000 *
    Math.hypot(
      (b[1] - a[1]) * rad * Math.cos(a[0] * rad),
      (b[0] - a[0]) * rad,
    )
  )
}
// Words that say what a place is rather than which one it is.
const common = new Set(
  'the and of at in to de la le les du museum park garden gardens market temple shrine beach hotel resort restaurant cafe coffee bar food centre center court street road square station airport mall tower palace castle church cathedral bridge lunch dinner breakfast arrive check visit walk tour national royal city old new house'.split(' '),
)
const dull =
  /station|\bMRT\b|hospital|school|college|embassy|consulate|incident|attack|bombing|murder|crash|\bfire\b|riot|company|limited|election|constituency|police|prison|expressway|list of/i
const notPlace = /logo|map|flag|icon|seal|coat_of_arms|diagram|plan_of|montage|collage|portrait/i

function usable(page: Page, narrowest = 0.95) {
  const path = pathOf(page.thumbnail?.source)
  const { width = 0, height = 1 } = page.original ?? {}
  return path && !notPlace.test(path) && width >= 1000 && width / height > narrowest
    ? path
    : ''
}
function distance(page: Page, at: Wanted) {
  const c = page.coordinates?.[0]
  return c && at.lat !== null && at.lng !== null
    ? metres([at.lat, at.lng], [c.lat, c.lon])
    : null
}

/** The article that is about this very place, if there is one. */
export function matchPhoto(pages: Page[], stop: Wanted, city: string): Photo | null {
  const town = new Set(plain(city).split(' '))
  const own = plain(stop.title)
  const words = own
    .split(' ')
    .filter((w) => w.length > 2 && !common.has(w) && !town.has(w))
  let best: { score: number; path: string } | undefined
  for (const page of pages) {
    // A tall picture crops badly, but the right place beats its neighbour.
    const path = usable(page, 0.55)
    if (!path) continue
    const title = plain(page.title)
    // Without coordinates only the exact name will do.
    const away = distance(page, stop)
    const exact = title === own
    if (away === null ? !exact : away > 2500) continue
    const shared = words.filter((w) => title.includes(w)).length
    if (!exact && !shared) continue
    if (dull.test(page.title) && !dull.test(stop.title)) continue
    // Of several matches, the closest name wins over the nearest pin.
    const score =
      (exact ? 10 : 0) +
      (shared / Math.max(1, words.length)) * 5 -
      Math.max(0, title.split(' ').length - own.split(' ').length) * 0.4 -
      (away ?? 0) / 2500
    if (!best || score > best.score) best = { score, path }
  }
  return best ? { path: best.path } : null
}

/** Something else worth seeing within a short walk. */
export function nearbyPhoto(pages: Page[], stop: Wanted): Photo | null {
  const found = pages
    .filter((p) => usable(p) && !dull.test(p.title))
    .map((p) => ({ p, away: distance(p, stop) ?? Infinity }))
    .sort((a, b) => a.away - b.away)[0]
  return found && found.away < 900
    ? { path: usable(found.p), near: found.p.title }
    : null
}

const wikipedia = 'https://en.wikipedia.org/w/api.php?'
const commons = 'https://commons.wikimedia.org/w/api.php?'
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
async function ask(host: string, fields: Record<string, string>, tries = 3) {
  const query = new URLSearchParams({ origin: '*', action: 'query', format: 'json', formatversion: '2', ...fields })
  for (let left = tries - 1; ; left--) {
    const res = await fetch(host + query, { credentials: 'omit' })
    const data = res.ok ? await res.json() : null
    // A busy search replies with success and an error inside, which must not
    // be mistaken for a place without photos.
    if (data && !data.error) return data
    if (!left) throw new Error('Photo search failed')
    await pause(left > 1 ? 1500 : 5000)
  }
}
const details = {
  prop: 'pageimages|coordinates',
  piprop: 'thumbnail|original',
  pilicense: 'free',
  pithumbsize: '500',
}

// Two at a time, so a long day doesn't flood a free service.
let running = 0
const waiting: (() => void)[] = []
async function turn<T>(job: () => Promise<T>) {
  if (running >= 2) await new Promise<void>((go) => waiting.push(go))
  running++
  try {
    return await job()
  } finally {
    running--
    waiting.shift()?.()
  }
}

type Remembered = Record<string, { p: Photo | null; at: number }>
const shelf = 'calmapit-photos'
let memory: Remembered | undefined
function remembered() {
  if (memory) return memory
  try {
    memory = JSON.parse(localStorage.getItem(shelf) || '{}') as Remembered
  } catch {
    memory = {}
  }
  return memory
}
function remember(key: string, p: Photo | null) {
  const all = remembered()
  all[key] = { p, at: Date.now() }
  const keys = Object.keys(all)
  if (keys.length > 600) delete all[keys[0]]
  try {
    localStorage.setItem(shelf, JSON.stringify(all))
  } catch {
    // Photos are looked up again next time.
  }
}
const inflight = new Map<string, Promise<Photo | null>>()
/** An answer is kept for good. "Nothing found" is asked again after a week. */
function recall(key: string) {
  const hit = remembered()[key]
  return hit && (hit.p || Date.now() - hit.at < 7 * 86400000) ? hit : undefined
}
function lookUp(key: string, find: () => Promise<Photo | null>) {
  const known = inflight.get(key)
  if (known) return known
  const job = turn(find).then((p) => {
    remember(key, p)
    return p
  })
  inflight.set(key, job)
  job.catch(() => {}).finally(() => inflight.delete(key))
  return job
}

const town = (destination: string) => destination.split(',')[0].trim()
const stopKey = (s: Wanted, city: string) =>
  [plain(s.title), s.lat?.toFixed(3), s.lng?.toFixed(3), plain(city)].join('|')

export function knownStopPhoto(s: Wanted & { image?: string }, destination: string) {
  const chosen = unpack(s.image)
  if (chosen) return { path: chosen }
  return recall(stopKey(s, town(destination)))?.p
}
export async function findStopPhoto(s: Wanted, destination: string) {
  const city = town(destination)
  const key = stopKey(s, city)
  const hit = recall(key)
  if (hit) return hit.p
  return lookUp(key, async () => {
    const named = await ask(wikipedia, {
      ...details,
      generator: 'search',
      gsrsearch: `${s.title} ${city}`,
      gsrlimit: '6',
      colimit: '6',
    })
    const match = matchPhoto(named.query?.pages ?? [], s, city)
    if (match || s.lat === null) return match
    const around = await ask(wikipedia, {
      ...details,
      generator: 'geosearch',
      ggscoord: `${s.lat}|${s.lng}`,
      ggsradius: '900',
      ggslimit: '20',
      colimit: '20',
      pilimit: '20',
    })
    return nearbyPhoto(around.query?.pages ?? [], s)
  })
}

const picked = cities as Record<string, Photo>
export function knownCityPhoto(destination: string, image?: string): Photo | null | undefined {
  const chosen = unpack(image)
  if (chosen) return { path: chosen }
  return picked[plain(town(destination))] ?? recall('city|' + plain(destination))?.p
}
export async function findCityPhoto(destination: string) {
  const known = knownCityPhoto(destination)
  if (known) return known
  return lookUp('city|' + plain(destination), async () => {
    const [first] = await searchCommons(town(destination), true, 2).catch(() =>
      searchOpenverse(town(destination)),
    )
    if (first) return first
    const { query } = await ask(wikipedia, { ...details, titles: town(destination), redirects: '1' })
    const path = usable(query?.pages?.[0] ?? {})
    return path ? { path } : null
  })
}

type File = {
  index: number
  imageinfo?: {
    width: number
    height: number
    thumburl: string
    extmetadata?: Record<string, { value: string } | undefined>
  }[]
}
const text = (html = '') =>
  (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
const credits = {
  prop: 'imageinfo',
  iiprop: 'url|size|extmetadata',
  iiextmetadatafilter: 'LicenseShortName|Artist',
  iiurlwidth: '500',
}
function toPhoto({ imageinfo }: File): Photo {
  const info = imageinfo![0]
  return {
    path: pathOf(info.thumburl),
    by: text(info.extmetadata?.Artist?.value),
    licence: text(info.extmetadata?.LicenseShortName?.value),
  }
}
type Shared = {
  url: string
  width: number
  height: number
  creator?: string
  license: string
  license_version?: string
}
/** The same photographs through another door, for when Commons is busy. */
async function searchOpenverse(words: string): Promise<Photo[]> {
  const res = await fetch(
    'https://api.openverse.org/v1/images/?' +
      new URLSearchParams({ q: words, source: 'wikimedia', size: 'large', aspect_ratio: 'wide', page_size: '20' }),
    { credentials: 'omit' },
  )
  if (!res.ok) throw new Error('Photo search failed')
  return ((await res.json()).results as Shared[])
    .filter((i) => i.width >= 1400 && i.width / i.height > 1.2)
    .map((i) => ({
      path: pathOf(i.url),
      by: (i.creator ?? '').slice(0, 80),
      licence: /^(cc0|pdm)$/.test(i.license)
        ? i.license === 'cc0' ? 'CC0' : 'Public domain'
        : `CC ${i.license.toUpperCase()} ${i.license_version ?? ''}`.trim(),
    }))
    .filter((p) => p.path && !notPlace.test(p.path))
    .slice(0, 12)
}
/** Photographs to choose from. */
export const searchPhotos = (words: string) =>
  searchCommons(words, false, 1).catch(() => searchOpenverse(words))

/** The best are ones Commons reviewers picked. */
async function searchCommons(words: string, best: boolean, tries: number): Promise<Photo[]> {
  const { query } = await ask(commons, {
    ...credits,
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch:
      words +
      ' filetype:bitmap' +
      (best ? ' incategory:"Quality images|Featured pictures on Wikimedia Commons"' : ''),
    gsrlimit: '24',
  }, tries)
  return ((query?.pages ?? []) as File[])
    .sort((a, b) => a.index - b.index)
    .filter(({ imageinfo: i }) => i && i[0].width >= 1400 && i[0].width / i[0].height > 1.2)
    .map(toPhoto)
    .filter((p) => p.path && !notPlace.test(p.path))
    .slice(0, 12)
}
/** Who took it, and the terms it is shared under. */
export async function creditFor(path: string): Promise<Photo> {
  const own = Object.values(picked).find((p) => p.path === path)
  if (own) return own
  const key = 'credit|' + path
  const hit = recall(key)?.p
  if (hit) return hit
  const found = await lookUp(key, async () => {
    const { query } = await ask(commons, {
      ...credits,
      titles: 'File:' + decodeURIComponent(path.split('/').pop()!),
    })
    return query?.pages?.[0]?.imageinfo ? toPhoto(query.pages[0]) : { path }
  })
  return found ?? { path }
}
