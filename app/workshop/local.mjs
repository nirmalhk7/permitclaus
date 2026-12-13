// Screening leads only. A centroid cannot establish coverage across a whole parcel.
const codeURL=value=>typeof value==='string' &&
  /^https:\/\/codelibrary\.amlegal\.com\/codes\/san_francisco\/latest\/sf_planning\/[\d-]+(?:#rid-[\d-]+)?$/.test(value)?value:null

async function read(id,params,signal){
  const response=await fetch(endpoint(id,params),{signal,cache:'no-store',redirect:'error'})
  if(!response.ok) throw Error('DataSF unavailable')
  return response.json()
}
const endpoint=(id,params)=>'https://data.sf.gov/resource/'+id+'.json?'+new URLSearchParams(params)
export async function guidance(lot,query=read,signal){
  const x=Number(lot.centroid_longitude),y=Number(lot.centroid_latitude)
  const point=x>=-123&&x<=-122&&y>=37&&y<=38
    ?{$where:"intersects(the_geom,'POINT("+x+' '+y+")')"}:null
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
    const params={...filter,$select:fields}
    const url=endpoint(id,params)
    for(let attempt=0;attempt<2;attempt++){
      signal?.throwIfAborted()
      if(deadline.aborted) break
      try{
        const rows=await enqueue(id,params,attempt)
        return {url,date:new Date().toISOString().slice(0,10),rows:rows.map(project)}
      }catch{signal?.throwIfAborted()}
    }
    return {url,date:null,rows:null}
  }
  const [zones,height,special,permits]=await Promise.all([
    layer('3i4a-hu95',point,'zoning,codesectio,url',r=>({
      zone:r.zoning,section:/^\d+(?:\.\d+)*[a-z]?$/i.test(r.codesectio)?r.codesectio:null,url:codeURL(r.url)
    })),
    layer('h9wh-cg3m',point,'height',r=>r.height),
    layer('rxfc-8aap',point,'name,url',r=>({name:r.name,url:codeURL(r.url)})),
    layer('i98e-djp9',permitKey,'permit_number,permit_type_definition,status,filed_date,status_date,data_as_of',
      ({permit_number,permit_type_definition,status,filed_date,status_date,data_as_of})=>
        ({permit_number,permit_type_definition,status,filed_date,status_date,data_as_of}))
  ])
  const status=!lot.zoning_code||!zones.rows?.length||zones.rows.some(r=>!r.zone)?'unverified':
    zones.rows.some(r=>r.zone!==lot.zoning_code)?'conflict':'matched'
  return {status,scope:'Parcel centroid only. Verify all boundaries and overlays. Up to five filings, not proof of occupancy.',
    zones,height,special,permits,resources:{
      zoning:'https://sfplanning.org/zoning',permits:'https://sfplanning.org/permits',
      planningFees:'https://feecalculator.sfplanning.org/',stateCode:'https://www.dgs.ca.gov/BSC/Codes'
    }}
}
