const directory = '/neighborhood-data'
const blockSize = 200
export const gridScale = 10000
const noData = -32768

async function fetchAsset(name, signal) {
  const response = await fetch(directory+'/'+name,{signal})
  if (!response.ok) throw new Error('Neighborhood data unavailable')
  return response
}

async function terrainAsset(key, signal) {
  const response = await fetchAsset('terrain-'+key+'.bin.gz',signal)
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const buffer = await new Response(stream).arrayBuffer()
  if (buffer.byteLength !== blockSize**2*2) throw new Error('Invalid terrain grid')
  return new DataView(buffer)
}

async function loadProfiles(longitude,latitude,signal) {
  const index = await (await fetchAsset('profiles/index.json',signal)).json()
  const cells = index.filter(key=>{
    const [x,y] = key.split('_').map(Number)
    return Math.abs(longitude*100-x-0.5)<1.05 && Math.abs(latitude*100-y-0.5)<0.95
  })
  const results = await Promise.allSettled(cells.map(async key=>{
    const response = await fetchAsset('profiles/'+key+'.json.gz',signal)
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).json()
  }))
  return results.flatMap(result=>result.status==='fulfilled' ? result.value : [])
}

export async function loadNeighborhoodData(place, signal) {
  const heights = new Map()
  const buildings = new Map()
  let profiles = []
  try {
    const index = await (await fetchAsset('index.json',signal)).json()
    const keys = []
    const block = coord=>Math.floor(coord*gridScale/blockSize)
    const longitude = Number(place.longitude)
    const latitude = Number(place.latitude)
    for (let x=block(longitude-0.007); x<=block(longitude+0.007); x++) {
      for (let y=block(latitude-0.006); y<=block(latitude+0.006); y++) keys.push([x,y])
    }
    const tasks = [loadProfiles(longitude,latitude,signal).then(rows=>{ profiles = rows })]
    for (const [x,y] of keys) {
      const key = x+'_'+y
      if (index.terrain.includes(key)) tasks.push(terrainAsset(key,signal).then(grid=>{
        if (!heights.has(x)) heights.set(x,new Map())
        heights.get(x).set(y,grid)
      }))
      if (index.buildings.includes(key)) tasks.push(fetchAsset('osm-'+key+'.json',signal)
        .then(response=>response.json())
        .then(features=>features.forEach(feature=>buildings.set(feature.id,feature))))
    }
    await Promise.allSettled(tasks)
  } catch {
    // The original buildings and flat ground work without either static layer.
  }
  return {
    profiles,
    features:[...buildings.values()],
    heightAt(x,y) {
      const bx = Math.floor(x/blockSize), by = Math.floor(y/blockSize)
      const index = (y-by*blockSize)*blockSize + x-bx*blockSize
      const height = heights.get(bx)?.get(by)?.getInt16(index*2,true)
      return height === noData || height === undefined ? undefined : height/10
    }
  }
}
