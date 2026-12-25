import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { Activity, Trip } from '../types'
import {
  creditFor,
  findCityPhoto,
  findStopPhoto,
  knownCityPhoto,
  knownStopPhoto,
  photoPage,
  photoUrl,
  searchPhotos,
  type Photo,
} from './photos'

type Width = 500 | 1280 | 1920
type Found = Photo | null | undefined

/** Steps down to a smaller copy when the original isn't that large. */
export function Shot({
  photo,
  width = 500,
  alt = '',
  className,
  onReady,
}: {
  photo: Found
  width?: Width
  alt?: string
  className?: string
  onReady?: () => void
}) {
  const [size, setSize] = useState<Width | 0>(width)
  useEffect(() => setSize(width), [photo?.path, width])
  if (!photo || !size) return null
  return (
    <img
      className={className}
      src={photoUrl(photo.path, size)}
      alt={alt}
      draggable={false}
      decoding="async"
      onLoad={onReady}
      onError={() => setSize(size === 1920 ? 1280 : size === 1280 ? 500 : 0)}
    />
  )
}

export function useCityPhoto(destination: string, image?: string): Found {
  const [, refresh] = useState(0)
  const known = destination ? knownCityPhoto(destination, image) : null
  useEffect(() => {
    if (known !== undefined) return
    let current = true
    findCityPhoto(destination)
      .then(() => current && refresh((n) => n + 1))
      .catch(() => {
        // The page still works on a plain background.
      })
    return () => {
      current = false
    }
  }, [destination, known === undefined])
  return known
}

/** Answers with the best photo so far for any of these stops. */
export function useStopPhotos(stops: Activity[], trip: Trip) {
  const [, refresh] = useState(0)
  const city = useCityPhoto(trip.destination, trip.image)
  const wanted = stops.filter((s) => knownStopPhoto(s, trip.destination) === undefined)
  useEffect(() => {
    let current = true
    for (const s of wanted)
      findStopPhoto(s, trip.destination)
        .then(() => current && refresh((n) => n + 1))
        .catch(() => {
          // The city's photo stands in.
        })
    return () => {
      current = false
    }
  }, [wanted.map((s) => s.id + s.title + s.lat).join('|'), trip.destination])
  return (s: Pick<Activity, 'title' | 'lat' | 'lng' | 'image'>) =>
    knownStopPhoto(s, trip.destination) ?? city
}

/** A full-size photo that melts into the next one. */
export function Backdrop({ photo, alt }: { photo: Found; alt: string }) {
  const [layers, setLayers] = useState<{ photo: Photo; alt: string; ready: boolean }[]>([])
  const path = photo?.path
  useEffect(() => {
    if (!photo) return
    setLayers((now) =>
      now.at(-1)?.photo.path === path
        ? now
        : [...now.filter((l) => l.ready && l.photo.path !== path).slice(-1), { photo, alt, ready: false }],
    )
  }, [path])
  const top = layers.at(-1)
  useEffect(() => {
    if (!top?.ready || layers.length < 2) return
    const timer = setTimeout(() => setLayers((now) => now.slice(-1)), 1000)
    return () => clearTimeout(timer)
  }, [top?.photo.path, top?.ready])
  return (
    <div className="backdrop">
      {layers.map((l) => (
        <Shot
          key={l.photo.path}
          photo={l.photo}
          width={1920}
          alt={l === top ? alt : ''}
          className={l.ready ? 'ready' : ''}
          onReady={() =>
            setLayers((now) =>
              now.map((x) => (x.photo.path === l.photo.path ? { ...x, ready: true } : x)),
            )
          }
        />
      ))}
    </div>
  )
}

export function Credit({ photo }: { photo: Found }) {
  const [credit, setCredit] = useState<Photo>()
  const path = photo?.path
  useEffect(() => {
    setCredit(undefined)
    if (!path) return
    let current = true
    creditFor(path)
      .then((c) => current && setCredit(c))
      .catch(() => {
        // The link still leads to the photographer.
      })
    return () => {
      current = false
    }
  }, [path])
  if (!photo) return null
  return (
    <p className="credit">
      {photo.near && `Nearby: ${photo.near}. `}
      <a href={photoPage(photo.path)} target="_blank" rel="noreferrer">
        Photo{credit?.by && `: ${credit.by}`}
        {credit?.licence && `, ${credit.licence}`}
      </a>
    </p>
  )
}

/** Swaps the photo of a stop or a trip for another one. */
export function PhotoPicker({
  words,
  chosen,
  choose,
}: {
  words: string
  /** The path of a photo picked by hand, if there is one. */
  chosen: string
  /** An empty path goes back to the automatic photo. */
  choose: (path: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState(words)
  const [found, setFound] = useState<Photo[]>()
  const [failed, setFailed] = useState(false)
  const latest = useRef(0)
  function search(text: string) {
    const mine = ++latest.current
    setFailed(false)
    setFound(undefined)
    searchPhotos(text)
      .then((list) => mine === latest.current && setFound(list))
      .catch(() => mine === latest.current && setFailed(true))
  }
  if (!open)
    return (
      <button
        type="button"
        className="link"
        onClick={() => {
          setOpen(true)
          setQ(words)
          search(words)
        }}
      >
        Change photo
      </button>
    )
  return (
    <div className="picker" role="group" aria-label="Choose a photo">
      <div className="where">
        <Search />
        <input
          value={q}
          maxLength={200}
          aria-label="Search for a photo"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (q.trim()) search(q.trim())
          }}
        />
      </div>
      {failed ? (
        <p role="status">Photos aren’t available right now. Try again in a minute.</p>
      ) : !found ? (
        <p role="status">Searching…</p>
      ) : !found.length ? (
        <p role="status">No photos found. Try fewer words, or the name of the area.</p>
      ) : (
        <ul>
          {found.map((p, i) => (
            <li key={p.path}>
              <button
                type="button"
                aria-label={`Photo ${i + 1}${p.by ? ' by ' + p.by : ''}`}
                aria-pressed={p.path === chosen}
                onClick={() => choose(p.path)}
              >
                <Shot photo={p} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="foot">
        {chosen && (
          <button type="button" onClick={() => choose('')}>
            Use the automatic photo
          </button>
        )}
        <button type="button" onClick={() => setOpen(false)}>
          Done
        </button>
      </div>
    </div>
  )
}
