import list from './destinations.json'

export type Destination = Omit<(typeof list)[number], 'centre' | 'box'> & {
  centre: [number, number]
  box: [number, number, number, number]
}
export const destinations = list as Destination[]

export const cityOf = (destination: string) => destination.split(',')[0].trim()
/** The guide entry for a trip, whether it says "Paris" or "Paris, France". */
export function findCity(destination: string) {
  const full = destination.trim().toLowerCase()
  return destinations.find((d) => {
    const name = d.name.toLowerCase()
    return name === full || cityOf(name) === full
  })
}
export type Sheet = { url: string; box: Destination['box'] }
export function sheetsFor(destination: string): Sheet[] {
  const at = './images/poster/'
  const city = findCity(destination)
  if (city?.slug === 'singapore')
    return [
      { url: at + 'wide', box: [103.52, 1.105, 104.15, 1.52] },
      { url: at + 'city', box: [103.796, 1.223, 103.896, 1.328] },
    ]
  if (city) return [{ url: at + city.slug, box: city.box }]
  return [{ url: at + 'world', box: [-180, -58, 180, 76] }]
}
