import type { Place } from './types'

function normalise(text: string) {
  return text.toLowerCase().normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

type Landmark = [
  title: string, lat: number, lng: number, duration: number, kind: Place['kind'], notes: string,
]

function destination(location: string, ...items: Landmark[]): Place[] {
  return items.map(([title, lat, lng, duration, kind, notes]) => ({
    id: 'poi-' + normalise(title).replaceAll(' ', '-'),
    title, location, lat, lng, duration, kind, notes, image: '',
  }))
}

// Approximate visitor pins. Durations are adjustable planning suggestions.
export const places: Place[] = [
  ...destination('Sydney, Australia',
    ['Sydney Opera House', -33.8568, 151.2153, 90, 'Sight', 'Walk around the sails from Circular Quay and check guided tour times before visiting.'],
    ['Sydney Harbour Bridge', -33.8519, 151.2108, 60, 'Activity', 'Take the pedestrian walkway from The Rocks and catch a ferry back from Milsons Point.'],
    ['Bondi Beach', -33.8915, 151.2767, 120, 'Activity', 'Walk towards Tamarama for headland views. Swim between the flags at a patrolled beach.'],
    ['Royal Botanic Garden Sydney', -33.8642, 151.2166, 90, 'Sight', 'Pack a picnic and follow the harbour path to Mrs Macquarie’s Chair.'],
    ['Taronga Zoo Sydney', -33.8433, 151.2411, 210, 'Activity', 'Check ferry times and allow time to get from the wharf to the entrance.'],
    ['The Rocks Markets', -33.8588, 151.2088, 75, 'Food', 'Check the market calendar and leave time to wander the sandstone laneways.'],
    ['Manly Wharf', -33.8008, 151.2842, 45, 'Transport', 'Take the ferry from Circular Quay, then follow the Corso to the surf beach.'],
  ),
  ...destination('Melbourne, Australia',
    ['Federation Square', -37.818, 144.9691, 45, 'Sight', 'Meet opposite Flinders Street Station and take the steps down to the Yarra.'],
    ['Queen Victoria Market', -37.8076, 144.9568, 90, 'Food', 'Check trading days before heading to the deli hall for picnic supplies.'],
    ['National Gallery of Victoria', -37.8226, 144.9691, 120, 'Sight', 'Start at the water wall on St Kilda Road and look up at the Great Hall ceiling.'],
    ['Royal Botanic Gardens Melbourne', -37.8304, 144.9796, 90, 'Activity', 'Follow the paths around the lake and take a shaded break on the lawns.'],
    ['Melbourne Cricket Ground', -37.82, 144.9834, 90, 'Activity', 'Walk across the footbridge from the city and check tours against match days.'],
    ['Hosier Lane', -37.8166, 144.9691, 25, 'Sight', 'Walk the cobbled lane from Flinders Street to see the changing murals.'],
  ),
  ...destination('Canberra, Australia',
    ['Australian Parliament House', -35.3082, 149.1244, 105, 'Sight', 'Allow time for entry screening and look back across the lake from the forecourt.'],
    ['Australian War Memorial', -35.2805, 149.1485, 150, 'Sight', 'Check entry arrangements and reserve time for quiet reflection in the courtyard.'],
    ['National Gallery of Australia', -35.3005, 149.136, 120, 'Sight', 'Pair a gallery visit with a walk through the lakeside sculpture garden.'],
    ['Questacon', -35.2983, 149.1313, 150, 'Activity', 'Pick a science demonstration before working through the hands-on galleries.'],
    ['National Museum of Australia', -35.2932, 149.1212, 120, 'Sight', 'Start with the First Australians galleries and finish by the lake.'],
    ['Mount Ainslie Lookout', -35.2699, 149.1589, 40, 'Sight', 'Look down Anzac Parade towards Parliament House. Bring a layer for sunset.'],
  ),
  ...destination('Brisbane, Australia',
    ['South Bank Parklands', -27.4777, 153.0228, 105, 'Activity', 'Walk under the flowering arbour and bring a towel for Streets Beach.'],
    ['Gallery of Modern Art', -27.4706, 153.017, 105, 'Sight', 'Combine a gallery visit with a stroll beside the Brisbane River.'],
    ['Lone Pine Koala Sanctuary', -27.5335, 152.9687, 180, 'Activity', 'Check animal talk times and plan transport back to the city.'],
    ['Mount Coot-tha Lookout', -27.4845, 152.9592, 45, 'Sight', 'Aim for clear weather to see the city and the bay from the summit.'],
    ['Howard Smith Wharves', -27.4633, 153.0357, 90, 'Food', 'Choose a riverside table beneath the Story Bridge and walk back along the river.'],
  ),
  ...destination('Perth, Australia',
    ['Kings Park and Botanic Garden', -31.9618, 115.8439, 105, 'Sight', 'Begin at the State War Memorial for a broad view across the Swan River.'],
    ['Elizabeth Quay', -31.9586, 115.8563, 60, 'Sight', 'Cross the footbridge and follow the waterfront towards the Bell Tower.'],
    ['Cottesloe Beach', -31.9946, 115.7515, 90, 'Activity', 'Take a picnic to the terraced lawns for an Indian Ocean sunset.'],
    ['Fremantle Markets', -32.0564, 115.7484, 75, 'Food', 'Confirm market days and combine a snack stop with a walk along South Terrace.'],
    ['WA Museum Boola Bardip', -31.949, 115.8611, 120, 'Sight', 'Allow time for the Western Australian collections and nearby cultural precinct.'],
  ),
  ...destination('Gold Coast, Australia',
    ['Surfers Paradise Beach', -28.0024, 153.4318, 90, 'Activity', 'Start at the beachfront sign and walk along the esplanade before breakfast.'],
    ['Burleigh Head National Park', -28.093, 153.459, 90, 'Activity', 'Check walking track closures and take water for the headland walk.'],
    ['Currumbin Wildlife Sanctuary', -28.1355, 153.4884, 180, 'Activity', 'Check the programme for keeper talks and wear shoes for walking.'],
    ['SkyPoint Observation Deck', -28.0062, 153.4296, 60, 'Sight', 'Choose a clear day for views along the coast from the Q1 building.'],
  ),
  ...destination('Auckland, New Zealand',
    ['Sky Tower Auckland', -36.8485, 174.7622, 60, 'Sight', 'Choose a clear day to spot the volcanic cones and harbour islands.'],
    ['Auckland War Memorial Museum', -36.8603, 174.7779, 120, 'Sight', 'Walk through Auckland Domain and allow extra time for the Pacific collections.'],
    ['Mount Eden / Maungawhau', -36.877, 174.7645, 75, 'Activity', 'Follow the summit path and stay outside the sacred crater.'],
  ),
  ...destination('Wellington, New Zealand',
    ['Museum of New Zealand Te Papa Tongarewa', -41.2905, 174.7819, 150, 'Sight', 'Start with the natural history exhibits and finish with a waterfront walk.'],
    ['Wellington Cable Car', -41.2845, 174.7759, 45, 'Transport', 'Ride up from Lambton Quay and walk back through the Botanic Garden.'],
  ),
  ...destination('Christchurch, New Zealand',
    ['Christchurch Botanic Gardens', -43.53, 172.6208, 90, 'Sight', 'Enter by the museum and follow the Avon River through the grounds.'],
    ['Riverside Market', -43.5341, 172.6347, 60, 'Food', 'Choose a few dishes to share and walk along the river after lunch.'],
  ),
  ...destination('Queenstown, New Zealand',
    ['Skyline Queenstown', -45.0286, 168.6561, 120, 'Activity', 'Ride the gondola from Brecon Street and check the weather before booking the luge.'],
    ['Queenstown Gardens', -45.0363, 168.6596, 60, 'Sight', 'Follow the peninsula trail for views over Lake Wakatipu.'],
  ),
  ...destination('Rotorua, New Zealand',
    ['Te Puia', -38.1637, 176.2512, 150, 'Activity', 'Check tour departures for the geothermal valley and carving workshops.'],
  ),
  ...destination('Ubud, Bali, Indonesia',
    ['Sacred Monkey Forest Sanctuary', -8.5183, 115.2588, 90, 'Activity', 'Secure loose belongings, put food away and keep your distance from the monkeys.'],
    ['Campuhan Ridge Walk', -8.5029, 115.2546, 90, 'Activity', 'Start near the temple in the cool of the morning and bring water.'],
    ['Tegallalang Rice Terraces', -8.4312, 115.2792, 75, 'Sight', 'Wear shoes with grip and check which paths are open to visitors.'],
  ),
  ...destination('Uluwatu, Bali, Indonesia',
    ['Uluwatu Temple', -8.8291, 115.0849, 105, 'Sight', 'Bring a sarong and keep glasses and hats secure on the clifftop paths.'],
  ),
  ...destination('Tabanan, Bali, Indonesia',
    ['Tanah Lot Temple', -8.6212, 115.0868, 90, 'Sight', 'Check tide times and follow local guidance on access to the rocks.'],
  ),
  ...destination('Jimbaran, Bali, Indonesia',
    ['Jimbaran Bay', -8.7807, 115.166, 105, 'Food', 'Pick a beachside seafood grill and agree the price by weight before ordering.'],
  ),
  ...destination('Tokyo, Japan',
    ['Sensō-ji Temple', 35.7148, 139.7967, 75, 'Sight', 'Approach through Kaminarimon Gate and browse Nakamise Street on the way back.'],
    ['Shibuya Crossing', 35.6595, 139.7005, 30, 'Sight', 'Meet at the Hachikō statue and cross towards the shops on Centre Gai.'],
    ['Meiji Shrine', 35.6764, 139.6993, 75, 'Sight', 'Follow the shaded gravel path from Harajuku Station and respect prayer areas.'],
    ['Tsukiji Outer Market', 35.6654, 139.7707, 90, 'Food', 'Check market holidays and go early for a seafood breakfast.'],
    ['Tokyo Skytree', 35.7101, 139.8107, 90, 'Sight', 'Check visibility and choose a timed entry before travelling to Oshiage.'],
  ),
  ...destination('Kyoto, Japan',
    ['Fushimi Inari Taisha', 34.9671, 135.7727, 120, 'Activity', 'Start early under the torii gates. Allow longer for the full summit circuit.'],
    ['Kiyomizu-dera', 34.9949, 135.785, 90, 'Sight', 'Walk up through the old streets of Higashiyama and allow for the steep approach.'],
    ['Arashiyama Bamboo Grove', 35.017, 135.6713, 60, 'Sight', 'Follow the public path through the bamboo and return via the river.'],
    ['Nishiki Market', 35.005, 135.7648, 60, 'Food', 'Try local pickles and eat beside each stall before continuing along the arcade.'],
  ),
  ...destination('Osaka, Japan',
    ['Osaka Castle', 34.6873, 135.5262, 120, 'Sight', 'Leave time for the walk across the park and moat bridges to the main tower.'],
    ['Dotonbori', 34.6687, 135.5013, 90, 'Food', 'Try takoyaki near Ebisubashi Bridge as the canal signs light up.'],
  ),
  ...destination('Nara, Japan',
    ['Tōdai-ji Temple', 34.689, 135.8398, 90, 'Sight', 'Walk through Nara Park to the Great Buddha Hall and give the deer space.'],
  ),
  ...destination('Singapore',
    ['National Gallery Singapore', 1.2903, 103.8519, 120, 'Sight', 'Explore the former courthouse and City Hall, then look over the Padang.'],
    ['Fort Canning Park', 1.2944, 103.8465, 75, 'Activity', 'Walk the heritage trails early and take water for the steps.'],
    ['ArtScience Museum', 1.2863, 103.8593, 90, 'Sight', 'Check the exhibition calendar and reserve a timed slot for popular displays.'],
    ['Lau Pa Sat', 1.2806, 103.8504, 60, 'Food', 'Try satay in the evening and agree a meeting point under the clock tower.'],
    ['Tiong Bahru Market', 1.285, 103.832, 60, 'Food', 'Start with breakfast upstairs, then explore the estate’s art deco streets.'],
    ['East Coast Park', 1.3008, 103.9123, 120, 'Activity', 'Hire bicycles near Marine Cove and follow the coastal park connector.'],
    ['Henderson Waves', 1.2764, 103.8174, 45, 'Sight', 'Cross the timber pedestrian bridge between Mount Faber and Telok Blangah Hill.'],
    ['National Museum of Singapore', 1.2966, 103.8485, 105, 'Sight', 'Check gallery openings before combining a museum visit with Fort Canning.'],
    ['Joo Chiat Peranakan Houses', 1.3118, 103.9026, 35, 'Sight', 'View the colourful homes from the public pavement on Koon Seng Road.'],
    ['Changi Point Ferry Terminal', 1.3911, 103.9876, 45, 'Transport', 'Check the bumboat arrangements and carry cash for a crossing to Pulau Ubin.'],
  ),
  ...destination('Paris, France',
    ['Eiffel Tower', 48.8584, 2.2945, 120, 'Sight', 'Check lift tickets in advance and allow time for security at the base.'],
    ['Louvre Museum', 48.8606, 2.3376, 180, 'Sight', 'Pick two or three galleries before booking a timed visit.'],
    ['Musée d’Orsay', 48.86, 2.3266, 120, 'Sight', 'Start with the Impressionist collection and look out through the station clock.'],
    ['Montmartre and Sacré-Cœur', 48.8867, 2.3431, 105, 'Activity', 'Take the funicular up the hill and walk back through the lanes of Montmartre.'],
    ['Notre-Dame de Paris', 48.853, 2.3499, 75, 'Sight', 'Check cathedral entry arrangements and walk around the island for riverside views.'],
    ['Marché des Enfants Rouges', 48.8628, 2.3623, 60, 'Food', 'Check stall opening days and head to the covered market before the lunch rush.'],
  ),
  ...destination('London, United Kingdom',
    ['Tower of London', 51.5081, -0.0759, 180, 'Sight', 'Check Yeoman Warder tour times and allow for queues at the Crown Jewels.'],
    ['Tower Bridge', 51.5055, -0.0754, 60, 'Sight', 'Check scheduled bridge lifts and watch from the riverside near City Hall.'],
    ['British Museum', 51.5194, -0.127, 150, 'Sight', 'Use the Great Court as a meeting point and choose a few galleries in advance.'],
    ['Borough Market', 51.5055, -0.091, 75, 'Food', 'Check opening days and pick up lunch before walking along the South Bank.'],
    ['London Eye', 51.5033, -0.1196, 60, 'Activity', 'Book an entry slot and allow extra time for boarding beside the Thames.'],
    ['Big Ben', 51.5007, -0.1246, 30, 'Sight', 'Cross Westminster Bridge for a view of the clock tower and Houses of Parliament.'],
  ),
  ...destination('Rome, Italy',
    ['Colosseum', 41.8902, 12.4922, 105, 'Sight', 'Reserve a timed entrance and check what identification to bring.'],
    ['Roman Forum', 41.8925, 12.4853, 120, 'Sight', 'Bring water and wear shoes suited to uneven stone paths.'],
    ['Trevi Fountain', 41.9009, 12.4833, 30, 'Sight', 'Visit early in the day and check arrangements for access to the fountain basin.'],
    ['Pantheon', 41.8986, 12.4769, 45, 'Sight', 'Check visiting hours around services and bring a layer to cover shoulders.'],
    ['Campo de’ Fiori', 41.8956, 12.4722, 60, 'Food', 'Check the morning market schedule and pick up fruit for a walk to the Tiber.'],
  ),
  ...destination('New York, United States',
    ['Statue of Liberty', 40.6892, -74.0445, 240, 'Sight', 'Book the ferry in advance and allow time for security and the return crossing.'],
    ['Central Park', 40.774, -73.9709, 120, 'Activity', 'Begin at Bethesda Terrace and follow the lakeside path towards Bow Bridge.'],
    ['Metropolitan Museum of Art', 40.7794, -73.9632, 180, 'Sight', 'Choose a few galleries before visiting the Fifth Avenue building.'],
    ['Brooklyn Bridge', 40.7061, -73.9969, 60, 'Activity', 'Walk from Brooklyn towards Manhattan for skyline views along the pedestrian path.'],
    ['Empire State Building', 40.7484, -73.9857, 90, 'Sight', 'Check visibility and allow time for lifts and security before sunset.'],
    ['Chelsea Market', 40.7424, -74.0061, 75, 'Food', 'Pick up lunch at the market and take the nearby stairs up to the High Line.'],
  ),
  ...destination('Barcelona, Spain',
    ['Sagrada Família', 41.4036, 2.1744, 105, 'Sight', 'Reserve a timed visit and check tower access if you plan to go up.'],
    ['Park Güell', 41.4145, 2.1527, 105, 'Activity', 'Allow extra time for the uphill approach and check which entrance to use.'],
    ['La Boqueria', 41.3817, 2.1716, 60, 'Food', 'Try a counter breakfast and explore the produce stalls away from La Rambla.'],
  ),
  ...destination('Bangkok, Thailand',
    ['Grand Palace Bangkok', 13.75, 100.4913, 120, 'Sight', 'Check the official opening schedule and wear clothing that covers legs and shoulders.'],
    ['Wat Arun', 13.7437, 100.4889, 75, 'Sight', 'Take a river ferry and allow time to admire the porcelain details on the towers.'],
    ['Chatuchak Weekend Market', 13.7995, 100.5503, 120, 'Activity', 'Check market days, bring water and note the gate number for your return.'],
  ),
]

// Natural Earth 1:10m populated places, sorted by population. The companion
// file restores display names and labels, plus pins for duplicate city names
// that share a single key in cities.json. A few metro pins are moved to the CBD.
// Historic places and scientific or weather stations are excluded.
type CityRow = [string, string] | [string, string, number, number]

async function loadIndex() {
  const [cities, labels] = await Promise.all([
    import('./cities.json', { with: { type: 'json' } }),
    import('./placeCities.json', { with: { type: 'json' } }),
  ])
  const points: Record<string, number[]> = cities.default
  return (labels.default as CityRow[]).map(([title, location, lat, lng]) => {
    const [y, x] = points[title.toLowerCase()]
    const name = normalise(title)
    const region = normalise(location)
    const alias = region.endsWith('united states') ? ' usa us'
      : region.endsWith('united kingdom') ? ' uk'
      : region.endsWith('new zealand') ? ' nz'
      : region.endsWith('australia') ? ' au' : ''
    return {
      title, location, lat: lat ?? y, lng: lng ?? x,
      name, terms: (name + ' ' + region + alias).split(' '),
    }
  })
}

let index: ReturnType<typeof loadIndex> | undefined

export async function searchCities(query: string): Promise<Place[]> {
  const q = normalise(query)
  if (q.length < 2) return []
  index ??= loadIndex().catch(error => {
    index = undefined
    throw error
  })
  const cities = await index
  const words = q.split(' ')
  const results = [[], [], [], []] as Place[][]
  for (const city of cities) {
    if (!words.every(word => city.terms.some(term => term.startsWith(word)))) continue
    const rank = city.name === q ? 0 : city.name.startsWith(q) ? 1
      : city.name.startsWith(words[0]) ? 2 : 3
    if (results[rank].length >= 15) continue
    const { title, location, lat, lng } = city
    results[rank].push({
      id: `city-${lat}-${lng}`, title, location, lat, lng,
      duration: 60, kind: 'Sight', image: '',
      notes: 'Approximate city centre. Choose a specific meeting point before travelling.',
    })
  }
  return results.flat().slice(0, 15)
}
