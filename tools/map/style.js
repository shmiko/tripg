// Colours and layers for the CALMAPIT poster maps.
window.palettes = {
  day: {
    land: '#f1f5ec', park: '#a5d6b3', wood: '#8ccaa3', sand: '#fbe3b0', built: '#e6ece4',
    building: '#d5dfd8', minor: '#ffffff', major: '#ffd08a', casing: '#e2e6da', rail: '#b9c6c4',
    text: '#24405a', halo: '#f1f5ec', seaText: '#ffffff', seaHalo: '#3c9dab',
    sea: ['#4fb0bb', '#6ec2c8', '#94d5d5', '#c3e9e3'], glow: 0,
  },
  night: {
    land: '#1d2557', park: '#1c4058', wood: '#1a4a5c', sand: '#3a3868', built: '#232b61',
    building: '#343c7c', minor: '#5158a0', major: '#ffc168', casing: '#1d2557', rail: '#4a5196',
    text: '#e4e6ff', halo: '#1d2557', seaText: '#8fb0e6', seaHalo: '#0d1640',
    sea: ['#0c143a', '#101c4a', '#15275c', '#1d3870'], glow: 1,
  },
}
window.styleFor = (p, detail, mask) => {
  const src = { source: 'o' }
  const cls = (...c) => ['match', ['get', 'class'], c, true, false]
  // Detail runs from 0 for the wide sheet to 1 for the closest one.
  const w = (a, b) => a + (b - a) * detail
  const sources = { o: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } }
  const water = {
    ...src, id: 'water', type: 'fill', 'source-layer': 'water',
    paint: { 'fill-color': mask ? '#000' : p.sea[3], 'fill-antialias': !mask },
  }
  const river = {
    ...src, id: 'river', type: 'line', 'source-layer': 'waterway',
    filter: cls('river', 'canal'),
    paint: { 'line-color': p.sea[3], 'line-width': w(1, 4) },
  }
  if (mask)
    return { version: 8, sources, layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#fff' } }, water ] }
  const road = (id, classes, colour, width, extra = {}) => ({
    ...src, id, type: 'line', 'source-layer': 'transportation', filter: cls(...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': colour, 'line-width': width, ...extra },
  })
  const major = ['motorway', 'trunk', 'primary']
  const middle = ['secondary', 'tertiary']
  const label = (id, layer, filter, size, extra = {}, layout = {}) => ({
    ...src, id, type: 'symbol', 'source-layer': layer, filter,
    layout: {
      'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
      'text-font': ['Jost'], 'text-size': size, 'text-max-width': 7, 'text-padding': 14, ...layout,
    },
    paint: { 'text-color': p.text, 'text-halo-color': p.halo, 'text-halo-width': 2, ...extra },
  })
  const seaText = { 'text-color': p.seaText, 'text-halo-color': p.seaHalo, 'text-halo-width': 0.6 }
  return {
    version: 8, sources,
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': p.land } },
      { ...src, id: 'built', type: 'fill', 'source-layer': 'landuse',
        filter: cls('residential', 'commercial', 'industrial', 'retail'), paint: { 'fill-color': p.built } },
      { ...src, id: 'cover', type: 'fill', 'source-layer': 'landcover', filter: cls('grass', 'wetland', 'farmland'),
        paint: { 'fill-color': p.park, 'fill-opacity': 0.75 } },
      { ...src, id: 'park', type: 'fill', 'source-layer': 'park', paint: { 'fill-color': p.park, 'fill-opacity': w(0.7, 0.55) } },
      { ...src, id: 'wood', type: 'fill', 'source-layer': 'landcover', filter: cls('wood'), paint: { 'fill-color': p.wood } },
      { ...src, id: 'sand', type: 'fill', 'source-layer': 'landcover', filter: cls('sand'), paint: { 'fill-color': p.sand } },
      // The hard-edged copy underneath hides seams between tiles.
      { ...water, id: 'water-base', paint: { 'fill-color': p.sea[3], 'fill-antialias': false } },
      water, river,
      { ...src, id: 'runway', type: 'line', 'source-layer': 'aeroway', filter: cls('runway'),
        paint: { 'line-color': p.minor, 'line-width': w(4, 18) } },
      ...(detail ? [
        { ...src, id: 'b-shade', type: 'fill', 'source-layer': 'building',
          paint: { 'fill-color': p.glow ? '#131a45' : '#bccbc6', 'fill-translate': [2, 3] } },
        { ...src, id: 'b', type: 'fill', 'source-layer': 'building', paint: { 'fill-color': p.building } },
        road('path', ['path'], p.minor, 1.2 * detail, { 'line-dasharray': [1, 2], 'line-opacity': 0.8 }),
      ] : []),
      road('rail', ['rail', 'transit'], p.rail, w(0.6, 1.4), { 'line-opacity': 0.7 }),
      ...(detail ? [road('minor', ['minor', 'service'], p.minor, 2.4 * detail, { 'line-opacity': p.glow ? 0.65 : 1 })] : []),
      ...(p.glow ? [
        road('mid-glow', middle, '#ff9d5c', w(3, 12), { 'line-blur': w(3, 12), 'line-opacity': 0.4 }),
        road('maj-glow', major, '#ff9440', w(8, 26), { 'line-blur': w(8, 26), 'line-opacity': 0.6 }),
      ] : [
        road('mid-case', middle, p.casing, w(1.6, 8)),
        road('maj-case', major, p.casing, w(3.4, 11)),
      ]),
      road('mid', middle, p.glow ? '#d99a72' : p.minor, w(0.9, p.glow ? 2.2 : 6)),
      road('maj', major, p.major, w(1.7, p.glow ? 3.4 : 7)),
      ...(detail ? [] : [label('sea', 'water_name', cls('bay', 'strait', 'sea', 'ocean'), w(24, 24), seaText, { 'text-letter-spacing': 0.08 })]),
      ...(detail
        ? [label('hood', 'place', ['all', cls('suburb', 'quarter', 'neighbourhood', 'island'),
            ['!', ['in', 'Subzone', ['coalesce', ['get', 'name:en'], ['get', 'name']]]],
            ['!', ['in', 'Hospital', ['coalesce', ['get', 'name:en'], ['get', 'name']]]]], 20,
            { 'text-opacity': 0.8 }, { 'text-padding': 34 })]
        : [label('town', 'place', cls('town', 'suburb', 'island'), 25, { 'text-opacity': 0.85 }, { 'text-padding': 46 })]),
    ],
  }
}
