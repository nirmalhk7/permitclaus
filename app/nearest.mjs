const radians = Math.PI / 180

export function nearest(origin, places) {
  const latitude = Number(origin.latitude) * radians
  let closest = null
  let minimum = Infinity
  for (const place of places) {
    const lat = place.lat * radians
    const deltaLon = (place.lon - origin.longitude) * radians
    // Haversine is monotonic with distance, so convert only the closest hit.
    const haversine = Math.sin((lat - latitude) / 2) ** 2 +
      Math.cos(lat) * Math.cos(latitude) * Math.sin(deltaLon / 2) ** 2
    if (haversine < minimum) {
      closest = place
      minimum = haversine
    }
  }
  if (!closest) return null
  const meters = 2 * 6371008.8 * Math.asin(Math.sqrt(minimum))
  const feet = meters / 0.3048
  const distance = feet < 1000 ? Math.round(feet) + ' ft' : (feet / 5280).toFixed(2) + ' mi'
  return {...closest, distance}
}
