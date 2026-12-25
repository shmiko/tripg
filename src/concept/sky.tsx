import { AXIS } from './dayline'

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

const tree = (x: number, y: number, s: number) => (
  <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-3 0C-2-22-5-30-17-43L-14-45C-6-38-3-34 0-26 3-34 6-38 14-45L17-43C5-30 2-22 3 0Z" />
    <path d="M-25-45Q0-35 25-45Q0-53-25-45Z" />
    <path
      d="M-2-28-20-46M0-28-10-48M0-28V-50M0-28 10-48M2-28 20-46"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    />
  </g>
)
const spokes = Array.from({ length: 14 }, (_, i) => (i * Math.PI) / 7)

/** Marina Bay as cut paper. The windows and tree lights come on at dusk. */
export function Skyline({
  t,
  narrow,
  rise,
}: {
  t: number
  narrow: boolean
  rise: number
}) {
  const night = t >= SUNSET
  const share = night
    ? (t - SUNSET) / 330
    : (t - AXIS[0]) / (SUNSET - AXIS[0])
  // Beside the words on a wide card, and beneath them on a phone.
  const x = narrow ? -90 + share * 560 : 322 + share * 34
  const y = 134 - height(t) * (narrow ? 78 : rise)
  return (
    <svg
      className="skyline"
      viewBox={narrow ? '-130 0 660 150' : '0 0 400 150'}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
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
      <g className="far">
        <path d="M-130 150V112h16v-12h12v18h14V96h11v22h16v-12h14v16h12v-18h13v44ZM417 150v-44h14V94h12v20h15v-10h13v18h14v-14h12v12h33v30Z" />
        <path d="M0 150V96h14V84h12v-8h13v20h9V70l12-6v28h8V80h15v18h10V88h12v62ZM300 150v-50h12v-9h14v14h10V86h13v18h9V93h14v12h11v-8h17v53Z" />
        <circle
          cx="352"
          cy="84"
          r="36"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        />
        {spokes.map((a) => (
          <path
            key={a}
            d={`M352 84L${352 + Math.cos(a) * 36} ${84 + Math.sin(a) * 36}`}
            stroke="currentColor"
            strokeWidth=".8"
          />
        ))}
        <path d="M350 84 338 140h4L352 90l10 50h4L354 84Z" />
      </g>
      <g className="mid">
        <path d="M128 140 136 59h17l5 81ZM172 140 179 59h17l5 81ZM215 140 222 59h17l6 81Z" />
        <path d="M121 59C116 50 126 47 140 47H243C258 47 268 48 274 51 264 58 252 60 240 60H130C126 60 123 60 121 59Z" />
        <path d="M134 47q3-6 6 0m8 0q3-7 7 0m22 0q4-7 8 0m18 0q3-6 6 0" />
        <path
          className="lights"
          d="M139 68h11m-11 8h11m-12 8h13m-13 8h13m-13 8h14m-15 8h15m-15 8h15M182 68h11m-11 8h11m-12 8h13m-13 8h13m-13 8h14m-15 8h15m-15 8h15M225 68h11m-11 8h11m-12 8h13m-13 8h13m-13 8h14m-15 8h15m-15 8h15"
        />
      </g>
      <g className="near">
        <path d="M0 132q20-14 38-4 14-12 30 0 15-9 30 4 60-6 150 0 20-12 38-2 16-12 34 0 20-10 38 0 20-10 42 2V150H0Z" />
        <path d="M-130 134q30-14 60-2 34-14 70 0V150H-130ZM398 134q34-14 66 0 34-12 66 0V150H398Z" />
        {tree(-62, 135, 0.7)}
        {tree(474, 135, 0.8)}
        {tree(36, 134, 1.05)}
        {tree(82, 136, 0.78)}
        {tree(292, 136, 0.86)}
        <path
          className="lights tips"
          d="M10 87h.1m12-4h.1m13 0h.1m13 0h.1m13 4h.1M62 101h.1m19-4h.1m20 4h.1M271 97h.1m21-4h.1m20 4h.1"
        />
      </g>
      <path className="bay" d="M-130 142h660v8h-660Z" />
    </svg>
  )
}
