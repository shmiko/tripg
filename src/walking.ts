// Local planning estimates only. See MAP-DATA.md for data, coverage and caveats.
import graphUrl from './walking-graph.json?url'
export { graphUrl }
type Point = [number, number]
type Route = { points: Point[]; metres: number; minutes: number }
type Node = { point: Point; edges: [Node, number][] }
type Entry = { node: Node; cost: number; score: number }

// This regional grid covers latitudes within two degrees of the equator.
function distance(a: Point, b: Point) {
  return Math.hypot((a[0] - b[0]) * 110575, (a[1] - b[1]) * 111290)
}

async function loadGraph() {
  const response = await fetch(graphUrl)
  if (!response.ok) throw new Error('Walking data unavailable')
  const paths: number[][] = await response.json()
  const nodes = new Map<number, Node>()
  function at(key: number): Node {
    const known = nodes.get(key)
    if (known) return known
    const point: Point = [
      1.24 + (key % 20000) / 1e5,
      103.78 + Math.floor(key / 20000) / 1e5,
    ]
    const node: Node = { point, edges: [] }
    nodes.set(key, node)
    return node
  }
  for (const path of paths) {
    let a = at(path[1])
    for (let i = 2; i < path.length; i++) {
      const b = at(path[i])
      const cost = (path[0] / 10) * distance(a.point, b.point)
      a.edges.push([b, cost])
      b.edges.push([a, cost])
      a = b
    }
  }
  return [...nodes.values()]
}

let pending: ReturnType<typeof loadGraph> | undefined

// Never draw a synthetic line to an entrance, e.g. across water or through a building.
function nearest(nodes: Node[], point: Point) {
  let closest: Node | undefined
  let limit = 135
  for (const node of nodes) {
    if (
      Math.abs(node.point[0] - point[0]) > 0.0013 ||
      Math.abs(node.point[1] - point[1]) > 0.0013
    )
      continue
    const d = distance(node.point, point)
    if (d < limit) {
      closest = node
      limit = d
    }
  }
  return closest
}

function search(start: Node, end: Node): Route | null {
  const previous = new Map<Node, Node>()
  const costs = new Map([[start, 0]])
  // A* with direct distance as a lower bound. Road penalties affect search
  // priority only. Returned walking distance uses the chosen line geometry.
  const queue: Entry[] = [{ node: start, cost: 0, score: 0 }]
  while (queue.length) {
    const { node, cost } = queue.pop()!
    if (cost !== costs.get(node)) continue
    if (node === end) {
      const points: Point[] = [end.point]
      let length = 0
      for (let cursor = end; cursor !== start;) {
        const parent = previous.get(cursor)!
        length += distance(cursor.point, parent.point)
        points.push(parent.point)
        cursor = parent
      }
      if (length > 10000 || length > distance(start.point, end.point) * 5 + 250)
        return null
      return {
        points: points.reverse(),
        metres: Math.round(length),
        minutes: Math.ceil(Math.round(length) / 80),
      }
    }
    for (const [next, weight] of node.edges) {
      const candidate = cost + weight
      if (candidate >= (costs.get(next) ?? Infinity)) continue
      costs.set(next, candidate)
      previous.set(next, node)
      const score = candidate + distance(next.point, end.point)
      let low = 0,
        high = queue.length
      while (low < high) {
        const pivot = (low + high) >>> 1
        if (queue[pivot].score > score) low = pivot + 1
        else high = pivot
      }
      queue.splice(low, 0, { node: next, cost: candidate, score })
    }
  }
  return null
}

function covered([lat, lon]: Point) {
  return (
    (lat >= 1.242 && lat <= 1.319 && lon >= 103.806 && lon <= 103.875) ||
    (lat >= 1.397 && lat <= 1.412 && lon >= 103.784 && lon <= 103.802) ||
    (lat >= 1.348 && lat <= 1.37 && lon >= 103.977 && lon <= 103.996)
  )
}

export async function walkRoute(from: Point, to: Point): Promise<Route | null> {
  if (!covered(from) || !covered(to) || distance(from, to) > 10000) return null
  const nodes = await (pending ??= loadGraph()).catch(() => {
    pending = undefined
    return null
  })
  if (!nodes) return null
  const start = nearest(nodes, from)
  const end = nearest(nodes, to)
  if (!start || !end || start === end) return null
  return search(start, end)
}
