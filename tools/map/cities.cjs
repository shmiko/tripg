// Works out the map area for every destination in the place guide.
// Usage: node tools/map/cities.cjs
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const root = join(__dirname, '../..')
const { buildSync } = require('esbuild')
const out = buildSync({
  entryPoints: [join(root, 'src/places.ts')], bundle: true, write: false, format: 'cjs',
  external: ['./cities.json', './placeCities.json'], logLevel: 'error',
}).outputFiles[0].text
const mod = { exports: {} }
new Function('module', 'exports', 'require', out)(mod, mod.exports, require)
const zones = {
  Sydney: 'Australia/Sydney', Melbourne: 'Australia/Melbourne', Canberra: 'Australia/Sydney', Brisbane: 'Australia/Brisbane',
  Perth: 'Australia/Perth', 'Gold Coast': 'Australia/Brisbane', Auckland: 'Pacific/Auckland', Wellington: 'Pacific/Auckland',
  Christchurch: 'Pacific/Auckland', Queenstown: 'Pacific/Auckland', Rotorua: 'Pacific/Auckland', Ubud: 'Asia/Makassar',
  Uluwatu: 'Asia/Makassar', Tabanan: 'Asia/Makassar', Jimbaran: 'Asia/Makassar', Tokyo: 'Asia/Tokyo', Kyoto: 'Asia/Tokyo',
  Osaka: 'Asia/Tokyo', Nara: 'Asia/Tokyo', Singapore: 'Asia/Singapore', Paris: 'Europe/Paris', London: 'Europe/London',
  Rome: 'Europe/Rome', 'New York': 'America/New_York', Barcelona: 'Europe/Madrid', Bangkok: 'Asia/Bangkok',
}
const y = (lat) => (Math.asinh(Math.tan((lat * Math.PI) / 180)) * 180) / Math.PI
const lat = (v) => (Math.atan(Math.sinh((v * Math.PI) / 180)) * 180) / Math.PI
const round = (n) => +n.toFixed(5)
const groups = Map.groupBy(mod.exports.places, (p) => p.location)
const cities = [...groups].map(([name, list]) => {
  const city = name.split(',')[0]
  if (!zones[city]) throw new Error('Add a time zone for ' + city)
  const xs = list.map((p) => p.lng), ys = list.map((p) => y(p.lat))
  const mid = (v) => (Math.min(...v) + Math.max(...v)) / 2
  const size = (v) => Math.max(...v) - Math.min(...v)
  // A 3:2 sheet with room around the outermost places.
  const w = Math.max(0.1, size(xs) * 1.6, size(ys) * 1.6 * 1.5)
  return {
    name, slug: city.toLowerCase().replaceAll(' ', '-'), zone: zones[city],
    centre: [round(lat(mid(ys))), round(mid(xs))],
    box: [mid(xs) - w / 2, lat(mid(ys) - w / 3), mid(xs) + w / 2, lat(mid(ys) + w / 3)].map(round),
  }
})
writeFileSync(join(root, 'src/concept/destinations.json'), JSON.stringify(cities, null, 1) + '\n')
for (const c of cities) console.log(c.slug, (c.box[2] - c.box[0]).toFixed(3))
