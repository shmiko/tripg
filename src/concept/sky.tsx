import { AXIS } from './dayline'
import { landmark, silhouettes } from './skylines'

type RGB = [number, number, number]
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
const css = (c: RGB) => `rgb(${c.map(Math.round).join(' ')})`
const mix = (a: RGB, b: RGB, k: number) =>
  a.map((v, i) => v + (b[i] - v) * k) as RGB

// Minute of the day, colour overhead, colour at the horizon.
const moments: [number, RGB, RGB][] = (
  [
    [420, '#8f93cc', '#ffcaa6'],
    [465, '#97cdea', '#ffe5c6'],
    [560, '#78c6ea', '#d8f3f3'],
    [960, '#74c1e6', '#dff4ec'],
    [1060, '#93c3df', '#ffe4a8'],
    [1115, '#f3b094', '#ffd47f'],
    [1148, '#e08e94', '#ffb46c'],
    [1166, '#594a95', '#f28d70'],
    [1200, '#262c69', '#68509b'],
    [1260, '#131a48', '#303a7c'],
    [1380, '#0f153d', '#28316e'],
  ] as const
).map(([t, a, b]) => [t, rgb(a), rgb(b)])

export function sky(t: number) {
  const i = moments.findIndex((m) => m[0] >= t)
  if (i <= 0) {
    const m = i < 0 ? moments[moments.length - 1] : moments[0]
    return { top: css(m[1]), low: css(m[2]) }
  }
  const [t0, a0, b0] = moments[i - 1]
  const [t1, a1, b1] = moments[i]
  const k = (t - t0) / (t1 - t0)
  return { top: css(mix(a0, a1, k)), low: css(mix(b0, b1, k)) }
}
// The strip runs left to right, so it needs its own softer steps.
export const strip = (
  [
    [420, '#c3a3cc'],
    [450, '#ffc8ae'],
    [495, '#ffe9d0'],
    [545, '#cdedf4'],
    [720, '#8fd3ef'],
    [920, '#b4e4ef'],
    [1005, '#f3efd2'],
    [1065, '#ffdc93'],
    [1115, '#ffb274'],
    [1145, '#ef828a'],
    [1170, '#8c5aa1'],
    [1210, '#3b3b82'],
    [1260, '#1d2459'],
    [1380, '#131949'],
  ] as const
)
  .map(([t, c]) => `${c} ${((t - AXIS[0]) / (AXIS[1] - AXIS[0])) * 100}%`)
  .join(', ')

export const SUNSET = 1157
/** Height of the sun, or of the moon after sunset, from 0 to 1. */
export function height(t: number) {
  return t < SUNSET
    ? Math.sin((Math.PI * (t - 395)) / (SUNSET - 395))
    : Math.sin((Math.PI * (t - SUNSET + 12)) / 520)
}

function Orb({ x, y, night }: { x: number; y: number; night: boolean }) {
  return (
    <>
      <circle className="orb-glow" cx={x} cy={y} r="34" />
      {night ? (
        <path
          className="orb"
          transform={`translate(${x} ${y}) rotate(-24)`}
          d="M5-17A17.7 17.7 0 1 0 5 17 14.5 14.5 0 0 1 5-17Z"
        />
      ) : (
        <circle className="orb" cx={x} cy={y} r="18" />
      )}
    </>
  )
}

/** The whole view for a poster: the words get the sky, the city the rest. */
export function PosterSky({ city, t }: { city?: string; t: number }) {
  return (
    <>
      <svg
        className="skyline orbit"
        style={{ top: `${4 + (1 - height(t)) * 40}%` }}
        viewBox="-34 -34 68 68"
        aria-hidden="true"
      >
        <Orb x={0} y={0} night={t >= SUNSET} />
      </svg>
      <svg
        className="skyline"
        viewBox="-130 0 660 150"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        {silhouettes[landmark(city)]}
        <path className="bay" d="M-130 142h660v8h-660Z" />
      </svg>
    </>
  )
}

/** A cut-paper skyline. Windows come on at dusk. */
export function Skyline({
  city,
  t,
  narrow,
  short = false,
  rise,
}: {
  city?: string
  t: number
  narrow: boolean
  /** On a low window the city shrinks to leave room for the words. */
  short?: boolean
  rise: number
}) {
  const night = t >= SUNSET
  const share = night
    ? (t - SUNSET) / 330
    : (t - AXIS[0]) / (SUNSET - AXIS[0])
  // Beside the words on a wide card, and beneath them on a phone.
  const x = narrow ? -90 + share * 560 : (short ? 374 : 322) + share * 34
  const y = 134 - height(t) * (narrow ? 78 : short ? rise * 1.18 : rise)
  return (
    <svg
      className="skyline"
      viewBox={narrow || short ? '-130 0 660 150' : '0 0 400 150'}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <Orb x={x} y={y} night={night} />
      {silhouettes[landmark(city)]}
      <path className="bay" d="M-130 142h660v8h-660Z" />
    </svg>
  )
}
