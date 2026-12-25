import type { ReactNode } from 'react'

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

const hills = (
  <path d="M-130 132q34-15 70-2 30-14 62 1 34-15 70 0 30-9 62 3 66-7 134 0 28-14 62-3 34-14 70 1 30-13 64 0 34-12 66-1V150H-130Z" />
)
const blocks = (
  <path d="M-130 150V114h14v-10h13v16h14V98h12v20h16v-14h14v18h14V104h13v20h14V108h12v14h16v-18h13v22h226v-24h13v-14h13v20h14v-12h14v18h13V98h14v20h15v-14h13v16h12v-12h14v18h13v-22h14v46Z" />
)
const windows = (d: string) => <path className="lights" d={d} />
const palms = (x: number, y: number, k: number) => (
  <path
    key={x}
    transform={`translate(${x} ${y}) scale(${k})`}
    d="M-2 0C-1-14 1-25 6-34-3-41-13-40-19-31-19-43-5-48 4-40 1-50-7-55-14-53-5-62 6-55 8-42 11-54 20-58 28-52 18-51 12-46 11-39 20-46 32-42 33-31 25-37 17-37 10-34 5-24 4-12 4 0Z"
  />
)

// Every skyline spans 0 to 400 with filler either side for narrow screens.
export const silhouettes: Record<string, ReactNode> = {
  singapore: (
    <>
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
    </>
  ),
  'paris': (
    <>
      <g className="far">{blocks}</g>
      <g className="mid">
        <path d="M197 40h6l1 26c3 26 13 52 28 72h-17c-4-12-9-18-15-18s-11 6-15 18h-17c15-20 25-46 28-72Z" />
        <path d="M199 22h2l1 18h-4ZM190 66h20v5h-20ZM180 98h40v6h-40Z" />
        <path d="M296 138V96q0-24 24-24t24 24v42h-9v-6h-30v6ZM318 60h4v14h-4Z" />
        {windows('M198 50h5m-7 12h9m-11 16h13m-15 12h18m-22 20h26M308 104h26m-26 12h26')}
      </g>
      <g className="near">{hills}</g>
    </>
  ),
  'london': (
    <>
      <g className="far">{blocks}
        <circle cx="322" cy="92" r="32" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M322 60v64M290 92h64M300 70l44 44M344 70l-44 44" stroke="currentColor" strokeWidth=".8" />
        <path d="M320 92 306 140h5l12-44 12 44h5L325 92Z" />
      </g>
      <g className="mid">
        <path d="M186 140V72h-3v-7h3l2-9 12-22 12 22 2 9h3v7h-3v68ZM199 26h2v12h-2Z" />
        <path d="M60 140V106h9V94l5-8 5 8v12h20V94l5-8 5 8v12h20V94l5-8 5 8v12h48v34Z" />
        <circle cx="200" cy="80" r="8" className="dial" />
        {windows('M192 98h16m-16 10h16m-16 10h16M70 118h110m-110 10h110')}
      </g>
      <g className="near">{hills}</g>
    </>
  ),
  'sydney': (
    <>
      <g className="far">{blocks}</g>
      <g className="mid">
        <path d="M14 122h172v5H14Z" />
        <path d="M22 124Q100 26 178 124h-7Q100 44 29 124Z" />
        <path d="M44 122V98h2v24Zm18 0V84h2v38Zm18 0V76h2v46Zm19 0V73h2v49Zm19 0V76h2v46Zm18 0V84h2v38Zm18 0V98h2v24Z" />
        <path d="M12 140v-34h13v34Zm163 0v-34h13v34Z" />
        <path d="M218 134h132v8H218ZM222 134q2-42 40-56-4 34-18 56ZM248 134q6-50 48-68-4 42-24 68ZM284 134q6-38 38-52-2 32-16 52ZM312 134q6-26 30-36-1 22-10 36Z" />
        {windows('M20 124h160')}
      </g>
      <g className="near">{hills}{palms(204,138,.5)}</g>
    </>
  ),
  'japan': (
    <>
      <g className="far"><path d="M196 150 268 74q10-10 18-5 6-4 14 5l82 76Z" />{blocks}</g>
      <g className="mid">
        <path d="M92 138v-16h48v16ZM98 114V104h36v10ZM103 97V88h26v9ZM107 81v-8h18v8Z" />
        <path d="M80 122q14-2 18-9h36q4 7 18 9l-4 3H84ZM87 104q12-2 16-8h26q4 6 16 8l-4 3H91ZM93 87q11-2 14-7h18q3 5 14 7l-4 3H97ZM98 73q10-3 14-9l4-20 4 20q4 6 14 9l-4 3h-28Z" />
        <path d="M206 88q36 7 72 0v8q-36 5-72 0ZM212 104h60v6h-60ZM218 96h7l-3 44h-8ZM259 96h7l4 44h-8Z" />
        {windows('M102 129h28m-26-20h24m-20-16h16')}
      </g>
      <g className="near">{hills}</g>
    </>
  ),
  'tokyo': (
    <>
      <g className="far"><path d="M236 150 300 78q9-9 17-4 7-4 14 4l70 72Z" />{blocks}</g>
      <g className="mid">
        <path d="M197 46h6l2 24c3 26 10 48 22 70h-13q-6-22-14-22t-14 22h-13c12-22 19-44 22-70ZM199 20h2l1 26h-4ZM188 74h24v7h-24ZM183 100h34v5h-34Z" />
        <path d="M96 140V78h26v62ZM128 140V94h24v46ZM250 140V86h22v54ZM60 140V100h28v40Z" />
        {windows('M101 88h16m-16 10h16m-16 10h16m-16 10h16M133 104h14m-14 10h14m-14 10h14M255 96h12m-12 10h12m-12 10h12M198 60h5m-6 32h7m-8 20h9')}
      </g>
      <g className="near">{hills}</g>
    </>
  ),
  'new-york': (
    <>
      <g className="far">{blocks}<path d="M20 150V92h18v-10h14v20h12V74h16v76ZM300 150V80h16v14h14V70h18v80Z" /></g>
      <g className="mid">
        <path d="M184 140V84h6V66h5V54h3l2-26 2 26h3v12h5v18h6v56Z" />
        <path d="M124 140V86h20v54ZM150 140V74l12-8 12 8v66ZM222 140V92h18v48ZM246 140V80h5V68q8-6 9-26 1 20 9 26v12h5v60ZM280 140V96h20v44ZM94 140v-38h24v38Z" />
        {windows('M191 92h18m-18 10h18m-18 10h18m-18 10h18M129 96h10m-10 10h10m-10 10h10M155 84h14m-14 10h14m-14 10h14m-14 10h14M250 92h20m-20 10h20m-20 10h20M99 112h14m-14 10h14')}
      </g>
      <g className="near">{hills}</g>
    </>
  ),
  'rome': (
    <>
      <g className="far">{blocks}<path d="M286 150v-32h12v-14q0-24 26-28v-10h4v10q26 4 26 28v14h12v32Z" /></g>
      <g className="mid">
        <path d="M96 140V72q30-12 66-9l30 16 54 6v55Z" />
        <path className="holes" d="M106 94v-7q4-6 8 0v7Zm20 0v-8q4-6 9 0v8Zm22 0v-8q4-6 9 0v8Zm22 0v-7q4-6 8 0v7Zm-64 20v-8q4-6 8 0v8Zm20 0v-9q4-6 9 0v9Zm22 0v-9q4-6 9 0v9Zm22 0v-9q4-6 9 0v9Zm22 0v-8q4-6 8 0v8Zm20 0v-8q4-5 8 0v8ZM106 138v-10q4-7 8 0v10Zm20 0v-10q4-7 9 0v10Zm22 0v-10q4-7 9 0v10Zm22 0v-10q4-7 9 0v10Zm22 0v-10q4-7 8 0v10Zm20 0v-9q4-7 8 0v9Z" />
        <path d="M34 140V96h-3q-14-3-12-14 4-9 18-10 14 1 18 10 2 11-12 14h-3v44ZM68 140v-34h-3q-10-3-8-11 4-7 13-8 10 1 13 8 2 8-8 11h-3v34Z" />
      </g>
      <g className="near">{hills}</g>
    </>
  ),
  'barcelona': (
    <>
      <g className="far">{blocks}</g>
      <g className="mid">
        <path d="M150 140V84q3-24 8-36 5 12 8 36 3-32 9-46 6 14 9 46 4-42 14-62 10 20 14 62 3-32 9-46 6 14 9 46 3-24 8-36 5 12 8 36v56Z" />
        <path d="M157 40h2v10h-2ZM174 30h2v10h-2ZM197 14h2v12h-2ZM220 30h2v10h-2ZM237 40h2v10h-2Z" />
        <path d="M264 140v-30q34-22 72 0v30ZM60 140v-26q30-16 62 0v26Z" />
        {windows('M156 78h5m-5 10h5m-5 10h5M173 70h5m-5 12h5m-5 12h5M194 60h8m-8 12h8m-8 12h8M219 70h5m-5 12h5m-5 12h5M236 78h5m-5 10h5m-5 10h5')}
      </g>
      <g className="near">{hills}</g>
    </>
  ),
  'bangkok': (
    <>
      <g className="far">{blocks}</g>
      <g className="mid">
        <path d="M168 140v-14h8v-12h7v-12h5q2-38 12-68 10 30 12 68h5v12h7v12h8v14ZM199 22h2v16h-2Z" />
        <path d="M118 140v-12h7v-10h5q1-24 8-42 7 18 8 42h5v10h7v12ZM240 140v-12h7v-10h5q1-24 8-42 7 18 8 42h5v10h7v12Z" />
        <path d="M288 140v-20h-6q16-8 26-28 10 20 26 28h-6v20ZM64 140v-18h-6q14-8 23-24 9 16 23 24h-6v18Z" />
        {windows('M190 108h20m-24 12h28M132 122h12m108 0h12')}
      </g>
      <g className="near">{hills}{palms(40,137,.7)}{palms(372,137,.75)}</g>
    </>
  ),
  'bali': (
    <>
      <g className="far"><path d="M-130 150 70 92q30-34 46-30 14-2 32 28l150 34 232 26Z" /></g>
      <g className="mid">
        <path d="M188 140V56l-6 10-5 4v10l-7 4v10l-7 4v12l-8 4v26ZM212 140V56l6 10 5 4v10l7 4v10l7 4v12l8 4v26Z" />
        <path d="M286 140v-14h36v14ZM280 124q14-2 17-10h14q3 8 17 10l-3 4h-42ZM285 112q11-2 13-8h12q2 6 13 8l-3 3h-32ZM290 101q8-2 14-14 6 12 14 14l-3 3h-22Z" />
      </g>
      <g className="near">{hills}{palms(50,136,.9)}{palms(98,138,.7)}{palms(356,137,.95)}{palms(-60,137,.7)}{palms(470,137,.8)}</g>
    </>
  ),
  'mountains': (
    <>
      <g className="far"><path d="M-130 150 -60 84-30 104 24 52 64 92 104 66 150 112 214 48 262 96 306 62 362 110 410 72 470 112 530 90V150Z" /></g>
      <g className="mid"><path d="M-130 150-40 112 20 128 92 92 150 126 226 86 300 128 372 98 440 126 530 108V150Z" /><path className="holes" d="M206 56l8-8 9 9-6 6-4-5-3 5ZM17 59l7-7 8 8-5 4-3-4-4 5Z" /></g>
      <g className="near">{hills}</g>
    </>
  ),
  'town': (
    <>
      <g className="far">{blocks}</g>
      <g className="mid">
        <path d="M120 140V92h18v48ZM144 140V76h22v64ZM172 140v-36h16v36ZM194 140V66l11-8 11 8v74ZM222 140V88h20v52ZM248 140v-38h24v38Z" />
        {windows('M124 102h10m-10 10h10m-10 10h10M149 86h12m-12 10h12m-12 10h12m-12 10h12M199 76h12m-12 10h12m-12 10h12m-12 10h12M227 98h10m-10 10h10m-10 10h10')}
      </g>
      <g className="near">{hills}</g>
    </>
  ),
}

const shared: Record<string, string> = {
  kyoto: 'japan', osaka: 'japan', nara: 'japan',
  ubud: 'bali', uluwatu: 'bali', tabanan: 'bali', jimbaran: 'bali',
  queenstown: 'mountains', rotorua: 'mountains', wellington: 'mountains', christchurch: 'mountains',
}
export function landmark(slug = 'town') {
  const name = shared[slug] ?? slug
  return name in silhouettes ? name : 'town'
}
