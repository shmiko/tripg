import type { ReactNode } from 'react'
import type { Place } from '../types'

// Flat poster scenes in three tones of the block colour: a light, b mid, c deep.
const palm = (x: number, y: number, s = 1, flip = 1) => (
  <g transform={`translate(${x} ${y}) scale(${s * flip} ${s})`} className="c">
    <path d="M-3 0C-1-20 2-34 9-47L12-46C7-32 4-18 4 0Z" />
    <path d="M10-47C0-58-12-57-19-47-9-50 0-50 10-46ZM10-47C8-60-1-68-11-66-2-61 5-55 10-46ZM10-47C14-60 24-65 33-60 24-58 16-53 10-46ZM10-47C22-54 34-50 38-39 30-45 20-47 10-46ZM10-47C5-42-3-38-6-28 3-33 8-39 10-46Z" />
  </g>
)
const waves = (
  <>
    <path className="b" d="M0 78q13-7 27 0t27 0 27 0 27 0 27 0 27 0V100H0Z" />
    <path className="c" d="M0 88q13-7 27 0t27 0 27 0 27 0 27 0 27 0V100H0Z" />
  </>
)
const superTree = (x: number, h: number, w: number) => (
  <g key={x}>
    <path
      className="c"
      d={`M${x - 4} 100C${x - 3} ${120 - h} ${x - 6} ${112 - h} ${x - w} ${100 - h}H${x + w}C${x + 6} ${112 - h} ${x + 3} ${120 - h} ${x + 4} 100Z`}
    />
    <ellipse className="a" cx={x} cy={100 - h} rx={w + 3} ry="5" />
  </g>
)
const sun = (x: number, y: number, r = 17) => (
  <circle className="s" cx={x} cy={y} r={r} />
)
const wheel = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6)

const art: Record<string, ReactNode> = {
  plane: (
    <>
      {sun(122, 34, 20)}
      <path className="b" d="M0 82q22-16 44-6 18-14 40 0 20-12 40 2 18-10 36 0V100H0Z" />
      <g transform="translate(92 48) rotate(-14)">
        <path className="c" d="M-2-5-22-30h8L20-5Z" />
        <path className="a" d="M-50-22h9L-28-7H36q17 1 20 7-3 7-20 7h-66q-12-1-16-8Z" />
        <path className="a" d="M-6 4-32 34h10L22 5Z" />
        <path className="c" d="M38-3h7q5 1 6 3H38Z" />
      </g>
    </>
  ),
  hotel: (
    <>
      {sun(48, 40)}
      <path className="b" d="M66 100V34l34-12 34 12v66Z" />
      <path className="c" d="M92 100V80q8-10 16 0v20Z" />
      <path className="a" d="M76 44h10v10H76Zm19-4h10v12H95Zm19 4h10v10h-10ZM76 62h10v10H76Zm19 0h10v10H95Zm19 0h10v10h-10Z" />
      {palm(56, 100, 0.95)}
      {palm(142, 100, 0.8, -1)}
    </>
  ),
  beach: (
    <>
      {sun(82, 56, 23)}
      {waves}
      {palm(126, 96, 1.35, -1)}
      <path className="a" d="M30 74 46 40v34Zm20 0V46l14 28ZM26 77h42l-7 7H33Z" />
    </>
  ),
  pagoda: (
    <>
      {sun(46, 38, 20)}
      <path className="b" d="M62 100V80h72v20ZM70 76V60h56v16ZM78 56V42h40v14Z" />
      <path className="c" d="M50 82q12-2 16-10h64q4 8 16 10l-4 4H54ZM60 61q10-2 13-8h50q3 6 13 8l-4 4H64ZM68 42q12-3 18-13l12-9 12 9q6 10 18 13l-4 4H72Z" />
      <path className="a" d="M92 100V88h12v12ZM76 88h8v7h-8Zm36 0h8v7h-8ZM94 67h8v8h-8Z" />
    </>
  ),
  bowl: (
    <>
      <path className="b" d="M78 40q-9-9 0-18t0-17M100 38q-9-9 0-18t0-15M122 40q-9-9 0-18t0-17" style={{ fill: 'none', stroke: 'var(--b)', strokeWidth: 5, strokeLinecap: 'round' }} />
      <path className="a" d="M50 56h100q0 30-28 38H78Q50 86 50 56Z" />
      <path className="c" d="M50 56h100l-1 9H51Z" />
      <path className="s" d="M66 56q6-12 17-7 8-8 18 0 11-6 18 1 9-3 14 6Z" />
      <path className="c" d="M112 52 152 16l4 4-36 34Z" />
    </>
  ),
  wheel: (
    <>
      <circle cx="100" cy="46" r="36" style={{ fill: 'none', stroke: 'var(--a)', strokeWidth: 4 }} />
      {wheel.map((a) => (
        <g key={a}>
          <path d={`M100 46L${100 + Math.cos(a) * 36} ${46 + Math.sin(a) * 36}`} style={{ stroke: 'var(--b)', strokeWidth: 1.5 }} />
          <circle className="s" cx={100 + Math.cos(a) * 36} cy={46 + Math.sin(a) * 36} r="4" />
        </g>
      ))}
      <path className="c" d="M97 44 78 100h7l15-46 15 46h7L103 44Z" />
      <path className="c" d="M40 100q18-14 36-4 24-10 48 0 18-8 36 4Z" />
    </>
  ),
  supertrees: (
    <>
      {sun(74, 46, 21)}
      {superTree(50, 46, 15)}
      {superTree(138, 58, 18)}
      {superTree(98, 78, 25)}
      <path className="b" d="M20 100q14-16 30-6 16-14 34-2 18-12 34 0 18-12 42 8Z" />
    </>
  ),
  sands: (
    <>
      {sun(140, 26, 16)}
      <path className="b" d="M44 92 51 34h16l5 58ZM80 92 86 34h16l5 58ZM115 92l6-58h16l6 58Z" />
      <path className="a" d="M36 34q-4-10 14-10h84q14 0 22 4-10 8-24 8H46q-7 0-10-2Z" />
      <path className="c" d="M0 92q60-10 160 0v8H0Z" />
    </>
  ),
  shophouses: (
    <>
      {[34, 76, 118].map((x, i) => (
        <g key={x}>
          <path className={'bab'[i]} d={`M${x} 100V${34 + (i % 2) * 6}l19-12 19 12V100Z`} />
          <path className="c" d={`M${x - 2} ${38 + (i % 2) * 6}l21-14 21 14v5H${x - 2}ZM${x + 13} 100V80h12v20Z`} />
          <path className="s" d={`M${x + 6} 72V56q4-6 8 0v16Zm18 0V56q4-6 8 0v16Z`} />
        </g>
      ))}
    </>
  ),
  mosque: (
    <>
      {sun(52, 34, 16)}
      <path className="a" d="M72 58q0-12 14-22 8-6 12-16 4 10 12 16 14 10 14 22Z" />
      <path className="b" d="M56 100V58h84v42Z" />
      <path className="c" d="M88 100V78q10-14 20 0v22ZM64 92V76q5-7 10 0v16Zm58 0V76q5-7 10 0v16ZM46 100V44l5-10 5 10v56Zm94 0V44l5-10 5 10v56Z" />
    </>
  ),
  forest: (
    <>
      <circle className="a" cx="112" cy="30" r="19" />
      <path className="b" d="M0 100V70q14-22 30-6 16-24 36-4 16-20 34 0 18-18 32 2 16-12 28 6v32Z" />
      <path className="c" d="M20 100q10-24 28-12 20-18 38 0 24-18 40 2 20-12 34 10Z" />
      <path className="c" d="M124 66q-3-17 9-22l3-9 5 8 6-1-1 9 8 5-3 6h-8l4 34h-7l-4-20-7 22h-7Z" />
    </>
  ),
  fountain: (
    <>
      {sun(48, 38)}
      <path className="b" d="M20 84V50h12v-8h12v18h10V34l10-6v56Z" />
      <path d="M118 42C92 24 74 42 66 82M118 46C98 34 86 50 80 82" style={{ fill: 'none', stroke: 'var(--a)', strokeWidth: 5, strokeLinecap: 'round' }} />
      <path className="a" d="M118 62V38q2-15 17-16 15 1 15 18 0 12-8 20l6 28h-34Z" />
      <path className="c" d="M126 24q12-4 20 6 7 12 0 26l-6 6q4-14-2-24-5-8-12-14ZM116 70h28l2 7h-31Zm-1 12h32l1 6h-34Z" />
      {waves}
    </>
  ),
  coaster: (
    <>
      {sun(118, 28, 16)}
      <path d="M0 84C24 84 26 30 50 30S72 88 92 88 106 48 124 48s18 34 40 34" style={{ fill: 'none', stroke: 'var(--a)', strokeWidth: 6 }} />
      <path d="M32 58V100M50 32V100M68 62V100M108 66V100M124 50V100M140 66V100" style={{ stroke: 'var(--c)', strokeWidth: 4 }} />
      <path className="s" d="m58 28 13 8-5 9-13-8Zm15 14 10 13-8 6-10-13Z" />
    </>
  ),
  orchid: (
    <>
      <path d="M100 100C104 78 100 66 94 52" style={{ fill: 'none', stroke: 'var(--c)', strokeWidth: 5 }} />
      <g transform="translate(94 46)">
        {[0, 72, 144, 216, 288].map((r) => (
          <path key={r} className={r % 144 ? 'b' : 'a'} transform={`rotate(${r})`} d="M0 0C-19-12-15-34 0-42 15-34 19-12 0 0Z" />
        ))}
        <path className="s" d="M-10-3q10-12 20 0 2 13-10 20-12-7-10-20Z" />
      </g>
      <path className="c" d="M100 96q18-28 46-22-8 24-46 22Z" />
    </>
  ),
  towers: (
    <>
      {sun(46, 36)}
      <path className="b" d="M62 100V42h22v58Zm50 0V30l22-10v80Z" />
      <path className="a" d="M80 100V22q14-12 28 0v78Z" />
      <path className="c" d="M84 34h20v4H84Zm0 11h20v4H84Zm0 11h20v4H84Zm0 11h20v4H84Zm0 11h20v4H84ZM30 100q12-22 26-6 12-10 24 6Zm92 0q12-20 24-4 10-6 14 4Z" />
    </>
  ),
  boat: (
    <>
      {sun(112, 38, 21)}
      <path className="b" d="M18 78V52h14V40h14v20h10V46h14v32Z" />
      <path className="a" d="M56 72h82l-13 17H69Z" />
      <path className="c" d="M72 70V54q22-9 44 0v16h-5V58H77v12Z" />
      {waves}
    </>
  ),
  vortex: (
    <>
      <path className="b" d="M20 100Q24 34 90 30q66 4 70 70Z" />
      <path d="M90 32 44 100M90 32 68 100M90 32l22 68M90 32l46 68M38 60q52-20 104 0M26 82q64-24 128 0" style={{ fill: 'none', stroke: 'var(--c)', strokeWidth: 2 }} />
      <path className="a" d="M76 32q14 7 28 0-5 34 2 68H74q7-34 2-68Z" />
      <path className="c" d="M20 100q10-22 26-10 12-12 24 10Zm90 0q12-22 26-10 14-10 24 10Z" />
    </>
  ),
  star: (
    <>
      <path className="b" d="M0 100V78q40-18 80-4t80-6v32Z" />
      {sun(104, 44, 25)}
      <path className="a" d="m104 26 5 13 14 1-11 9 4 13-12-7-12 7 4-13-11-9 14-1Z" />
    </>
  ),
}

const byImage: Record<string, string> = {
  airport: 'plane', hotel: 'hotel', hotelview: 'hotel', beach: 'beach', chinatown: 'pagoda',
  dinner: 'bowl', flyer: 'wheel', gardens: 'supertrees', marina: 'sands', little: 'shophouses',
  mandai: 'forest', merlion: 'fountain', universal: 'coaster', orchid: 'orchid',
  orchard: 'towers', skyline: 'boat', aquarium: 'beach', jewel: 'vortex',
}
const byKind: Record<string, string> = {
  Food: 'bowl', Stay: 'hotel', Transport: 'plane', Activity: 'star', Sight: 'towers',
}
const byName: [RegExp, string][] = [
  [/mosque/i, 'mosque'], [/orchid/i, 'orchid'], [/beach/i, 'beach'], [/zoo|safari|river wonders/i, 'forest'],
  [/temple|shrine/i, 'pagoda'], [/museum|gallery|orchard/i, 'towers'], [/houses?$|lane$|hill$/i, 'shophouses'],
]
export function Scene({ place }: { place: Place }) {
  const key =
    place.kind === 'Food'
      ? 'bowl'
      : (byName.find(([r]) => r.test(place.title))?.[1] ??
        byImage[place.image] ??
        byKind[place.kind] ??
        'star')
  return (
    <svg className="scene" viewBox="0 0 160 100" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      {art[key]}
    </svg>
  )
}
