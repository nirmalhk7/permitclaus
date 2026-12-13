// The minimum-area enclosing rectangle has a side parallel to a convex hull edge.
function halfHull(points) {
  const hull = []
  for (const point of points) {
    while (hull.length >= 2) {
      const a = hull.at(-2)
      const b = hull.at(-1)
      const turn = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)
      if (turn > 0) break
      hull.pop()
    }
    hull.push(point)
  }
  hull.pop()
  return hull
}

export function dimensions(shape) {
  const polygons = shape?.type === 'Polygon' ? [shape.coordinates] : shape?.coordinates
  // Disconnected pieces should not be presented as one continuous lot.
  if (polygons?.length !== 1) return null
  const ring = polygons[0]?.[0]
  if (!ring?.length) return null

  // WGS84 local east and north scales in feet per degree at the parcel.
  const [lon, lat] = ring[0]
  const radians = Math.PI / 180
  const eccentricitySquared = 0.00669437999014
  const factor = 1 - eccentricitySquared * Math.sin(lat * radians) ** 2
  const scale = 6378137 * radians / (0.3048 * Math.sqrt(factor))
  const east = scale * Math.cos(lat * radians)
  const north = scale * (1 - eccentricitySquared) / factor
  const points = ring.map(([x,y]) => ({x:(x-lon)*east, y:(y-lat)*north}))
  points.sort((a,b) => a.x - b.x || a.y - b.y)
  const hull = halfHull(points).concat(halfHull(points.reverse()))
  if (hull.length < 3) return null

  let minArea = Infinity
  let bounds = null
  for (const [i,start] of hull.entries()) {
    const end = hull[(i+1) % hull.length]
    const angle = Math.atan2(end.y - start.y, end.x - start.x)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity
    for (const {x,y} of hull) {
      const along = x*cos + y*sin
      const across = y*cos - x*sin
      left = Math.min(left,along)
      right = Math.max(right,along)
      bottom = Math.min(bottom,across)
      top = Math.max(top,across)
    }
    const width = right - left
    const height = top - bottom
    if (width * height < minArea) {
      minArea = width * height
      bounds = [Math.min(width,height), Math.max(width,height)].map(Math.round)
    }
  }
  return bounds?.[0] > 0 ? bounds : null
}
