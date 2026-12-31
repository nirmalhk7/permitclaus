export function inside([x,z], ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j=i++) {
    const start = ring[i], end = ring[j]
    const a = start[0], b = start[1], c = end[0], d = end[1]
    if ((b > z) !== (d > z) && x < a + (c-a)*(z-b)/(d-b)) hit = !hit
  }
  return hit
}
