// Screening leads only. A centroid cannot establish coverage across a whole parcel.
const codeURL=value=>typeof value==='string' &&
  /^https:\/\/codelibrary\.amlegal\.com\/codes\/san_francisco\/latest\/sf_planning\/[\d-]+(?:#rid-[\d-]+)?$/.test(value)?value:null

async function read(id,params,signal){
  const response=await fetch(endpoint(id,params),{signal,cache:'no-store',redirect:'error'})
  if(!response.ok) throw Object.assign(Error('DataSF unavailable'),{status:response.status})
  return response.json()
}
const endpoint=(id,params)=>'https://data.sf.gov/resource/'+id+'.json?'+new URLSearchParams(params)
// Keep all rings, or fall back to a labeled point. Never truncate a parcel.
export function boundaryFilter(shape){
  const parts=shape?.type==='Polygon'?[shape.coordinates]:
    shape?.type==='MultiPolygon'?shape.coordinates:null
  if(!Array.isArray(parts)||!parts.length) return null
  const polygons=[]
  let count=0
  for(const part of parts){
    if(!Array.isArray(part)||!part.length) return null
    const rings=[]
    for(const ring of part){
      if(!Array.isArray(ring)||ring.length<4||(count+=ring.length)>400) return null
      const points=[]
      for(const vertex of ring){
        if(!Array.isArray(vertex)||vertex.length!==2) return null
        const [x,y]=vertex
        if(!Number.isFinite(x)||!Number.isFinite(y)||x< -123||x> -122||y<37||y>38) return null
        points.push(x+' '+y)
      }
      if(points[0]!==points.at(-1)||new Set(points).size<3) return null
      rings.push('('+points.join(',')+')')
    }
    polygons.push('('+rings.join(',')+')')
  }
  const filter={$where:"intersects(the_geom,'MULTIPOLYGON("+polygons.join(',')+")')"}
  // Leave room for the endpoint and projection in an 8 KiB request line.
  return new URLSearchParams(filter).toString().length<=7600?filter:null
}

export async function guidance(lot,query=read,signal,{includePermits=true}={}){
  const x=Number(lot.centroid_longitude),y=Number(lot.centroid_latitude)
  const point=x>=-123&&x<=-122&&y>=37&&y<=38
    ?{$where:"intersects(the_geom,'POINT("+x+' '+y+")')"}:null
  const boundary=boundaryFilter(lot.shape)
  const spatial=boundary??point
  const permitKey=/^[A-Z0-9]+$/i.test(lot.block_num??'')&&/^[A-Z0-9]+$/i.test(lot.lot_num??'')
    ?{block:lot.block_num,lot:lot.lot_num,$order:'filed_date DESC,permit_number DESC',$limit:5}:null
  // Let fetch reuse the warmed city connection. Retry behind other layers and
  // cap the whole packet so a slow first endpoint cannot hold chat indefinitely.
  const deadline=AbortSignal.timeout(9000)
  const budget=signal?AbortSignal.any([signal,deadline]):deadline
  let tail=Promise.resolve()
  function enqueue(id,params,attempt){
    const task=tail.then(()=>{
      budget.throwIfAborted()
      return query(id,params,AbortSignal.any([budget,AbortSignal.timeout(attempt?4000:2000)]))
    })
    tail=task.catch(()=>{})
    return task
  }
  async function layer(id,filter,fields,project){
    if(!filter) return {url:null,date:null,rows:null}
    let url,scope,timeout=false
    const fallback=filter===boundary&&point
    const attempts=[filter,fallback||filter]
    for(const [attempt,selected] of attempts.entries()){
      signal?.throwIfAborted()
      if(deadline.aborted) break
      scope=selected===point?'centroid':selected===boundary?'boundary':'block and lot'
      const params={...selected,$select:fields}
      url=endpoint(id,params)
      try{
        const rows=await enqueue(id,params,attempt)
        const retrievedAt=new Date().toISOString()
        return {url,scope,date:retrievedAt.slice(0,10),retrievedAt,rows:rows.map(project)}
      }catch(error){
        signal?.throwIfAborted()
        timeout ||= error.name==='TimeoutError'||[408,504].includes(error.status)
        // A timeout says nothing about whether DataSF accepts this geometry.
        if(!attempt&&fallback&&(error.name==='TimeoutError'||error.name==='TypeError'||error.status>=500))
          attempts.splice(1,0,boundary)
      }
    }
    return {url,scope,date:null,rows:null,timeout:timeout||deadline.aborted}
  }
  const [zones,height,special,permits]=await Promise.all([
    layer('3i4a-hu95',spatial,'zoning,codesectio,url',r=>({
      zone:r.zoning,section:/^\d+(?:\.\d+)*[a-z]?$/i.test(r.codesectio)?r.codesectio:null,url:codeURL(r.url)
    })),
    layer('h9wh-cg3m',spatial,'height',r=>r.height),
    layer('rxfc-8aap',spatial,'name,url',r=>({name:r.name,url:codeURL(r.url)})),
    layer('i98e-djp9',includePermits?permitKey:null,'permit_number,permit_type_definition,status,filed_date,status_date,data_as_of',
      ({permit_number,permit_type_definition,status,filed_date,status_date,data_as_of})=>
        ({permit_number,permit_type_definition,status,filed_date,status_date,data_as_of}))
  ])
  const status=!lot.zoning_code||!zones.rows?.length||zones.rows.some(r=>!r.zone)?'unverified':
    zones.rows.some(r=>r.zone!==lot.zoning_code)?'conflict':'matched'
  const coverage=[zones,height,special].every(layer=>layer.scope==='boundary'&&layer.rows)
    ?'Mapped parcel intersections. Districts may only touch an edge.'
    :'Check each layer scope. A centroid can miss split districts. Boundary matches may only touch an edge.'
  return {status,scope:coverage+' Verify all boundaries and overlays. Up to five filings, not proof of occupancy.',
    zones,height,special,permits,resources:{
      zoning:'https://sfplanning.org/zoning',permits:'https://sfplanning.org/permits',
      planningFees:'https://feecalculator.sfplanning.org/',stateCode:'https://www.dgs.ca.gov/BSC/Codes'
    }}
}
