// Draws the day and night poster maps from OpenFreeMap vector tiles.
// Usage: node tools/map/render.mjs <folder with maplibre-gl and playwright-core> [sheet,sheet]
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
const deps = resolve(process.argv[2])
const need = createRequire(join(deps, 'index.js'))
const { chromium } = need('playwright-core')
const root = resolve(import.meta.dirname, '../..')
const out = join(root, 'public/images/poster')
mkdirSync(out, { recursive: true })
const sheets = {
  wide: { w: 2920, h: 1924, box: [103.52, 1.105, 104.15, 1.52], band: 6 },
  city: { w: 3650, h: 3833, box: [103.796, 1.223, 103.896, 1.328], band: 26 },
}
for (const c of JSON.parse(readFileSync(join(root, 'src/concept/destinations.json'), 'utf8')))
  if (c.slug !== 'singapore') sheets[c.slug] = { w: 1800, h: 1200, box: c.box, band: 9, detail: 0.5, quality: 0.78 }
// Backs any destination that has no sheet of its own.
sheets.world = { w: 2560, h: 1363, box: [-180, -58, 180, 76], band: 7, detail: 0, quality: 0.8 }
sheets.wide.detail = 0
sheets.city.detail = 1
const jost = join(root, 'node_modules/@fontsource-variable/jost/files/jost-latin-wght-normal.woff2')
const files = {
  '/style.js': [join(import.meta.dirname, 'style.js'), 'text/javascript'],
  '/jost.woff2': [jost, 'font/woff2'],
}
const page = `<!doctype html><style>@font-face{font-family:Jost;src:url(/jost.woff2);font-weight:100 900}body{margin:0;font:500 20px Jost}</style>map<div id=m></div><script src=/style.js></script><script type=module>import * as gl from '/gl/maplibre-gl.mjs';gl.setWorkerUrl(location.origin+'/gl/maplibre-gl-worker.mjs');window.maplibregl=gl</script>`
const server = createServer((q, r) => {
  const lib = /^\/gl\/([\w-]+\.mjs)$/.exec(q.url)
  const f = lib ? [join(deps, 'node_modules/maplibre-gl/dist', lib[1]), 'text/javascript'] : files[q.url]
  r.setHeader('content-type', f ? f[1] : 'text/html')
  r.end(f ? readFileSync(f[0]) : page)
}).listen(0, '127.0.0.1')
await new Promise((ok) => server.once('listening', ok))
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const only = process.argv[3]?.split(',')
const queue = Object.entries(sheets).filter(([n]) => !only || only.includes(n))
const draw = async ([name, sheet]) => {
    const tab = await browser.newPage()
    tab.on('console', (m) => m.type() === 'error' && console.log(name, m.text()))
    await tab.goto(`http://127.0.0.1:${server.address().port}/`)
    await tab.waitForFunction(() => window.maplibregl)
    await tab.evaluate(() => document.fonts.load('500 20px Jost'))
    const images = await tab.evaluate(async ({ w, h, box, band, detail, quality = 0.86 }) => {
      const el = document.getElementById('m')
      el.style.cssText = `width:${w}px;height:${h}px`
      const shoot = async (style) => {
        const map = new maplibregl.Map({
          container: el, style, interactive: false, attributionControl: false, fadeDuration: 0,
          pixelRatio: 1, maxCanvasSize: [8192, 8192], canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
          bounds: [[box[0], box[1]], [box[2], box[3]]], fitBoundsOptions: { padding: 0 },
        })
        await new Promise((ok, fail) => {
          map.once('idle', ok)
          map.on('error', (e) => fail(e.error))
          setTimeout(() => fail(new Error('Map did not finish within 40 seconds')), 40000)
        })
        const c = new OffscreenCanvas(w, h)
        c.getContext('2d').drawImage(map.getCanvas(), 0, 0, w, h)
        const b = map.getBounds()
        map.remove()
        return [c, b.toArray().flat()]
      }
      const [mask, bounds] = await shoot(styleFor(palettes.day, detail, true))
      // Blurring the land outwards gives distance from shore for the shallows.
      const soft = new OffscreenCanvas(w, h)
      const s = soft.getContext('2d')
      s.filter = `blur(${band}px)`
      s.drawImage(mask, 0, 0)
      const near = s.getImageData(0, 0, w, h).data
      const land = mask.getContext('2d').getImageData(0, 0, w, h).data
      const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
      const result = { bounds }
      for (const mood of ['day', 'night']) {
        const p = palettes[mood]
        const [c] = await shoot(styleFor(p, detail, false))
        const g = c.getContext('2d')
        const img = g.getImageData(0, 0, w, h)
        const d = img.data
        const sea = p.sea.map(rgb)
        const steps = [0.03, 0.14, 0.31]
        for (let i = 0; i < d.length; i += 4) {
          if (land[i] > 127) continue
          const off = Math.abs(d[i] - sea[3][0]) + Math.abs(d[i + 1] - sea[3][1]) + Math.abs(d[i + 2] - sea[3][2])
          if (off > 5) continue // Bridges, names and smooth shorelines stay as drawn.
          const v = near[i] / 255
          for (let ch = 0; ch < 3; ch++) d[i + ch] = sea[0][ch]
          for (let k = 0; k < 3; k++) {
            const a = Math.max(0, Math.min(1, (v - steps[k]) * (band * 1.6) + 0.5))
            for (let ch = 0; ch < 3; ch++) d[i + ch] += (sea[k + 1][ch] - d[i + ch]) * a
          }
        }
        g.putImageData(img, 0, 0)
        const blob = await c.convertToBlob({ type: 'image/webp', quality })
        result[mood] = await new Promise((ok) => {
          const r = new FileReader()
          r.onload = () => ok(r.result.split(',')[1])
          r.readAsDataURL(blob)
        })
      }
      return result
    }, sheet)
    await tab.close()
    console.log(name, images.bounds.map((n) => n.toFixed(4)).join(' '))
    for (const mood of ['day', 'night']) {
      const file = join(out, `${name}-${mood}.webp`)
      const data = Buffer.from(images[mood], 'base64')
      writeFileSync(file, data)
      console.log(name, mood, Math.round(data.length / 1024) + ' KB')
    }
}
await Promise.all([1, 2, 3].map(async () => {
  while (queue.length) await draw(queue.shift())
}))
await browser.close()
server.close()
