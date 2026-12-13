import {neon} from '@neondatabase/serverless'

// Send only recognized topics and public district names, never private chat.
const topics=new Set(('adu accessory dwelling units housing height bulk cost costs fee fees estimate permit permits '+
  'building construction addition conversion residential commercial office retail demolition zoning code electrical '+
  'mechanical plumbing green existing inspection fire seismic permit variance use conditional review planning '+
  'setback setbacks rear yard depth parking historic preservation density affordable subdivision occupancy '+
  'remodel renovation egress roof garage design windows doors solar deck stairs foundation accessibility '+
  'equipment structural sprinkler energy notification appeal kitchen bathroom facade application').split(' '))

// Translate homeowner phrasing into public search terms, never conclusions.
const concepts=[
  [/\b(granny (flat|unit)|in[- ]law (suite|unit|apartment)|backyard cottage|second unit|adus)\b/i,'adu accessory dwelling'],
  [/\b(tall|taller|stories|storeys?|another floor|extra floor|second floor|third floor|build up)\b/i,'height bulk'],
  [/\b(back ?yard|out back|rear addition|extend (the )?(house|home)|property line)\b/i,'rear yard setback'],
  [/\b(neighbou?rs?|public notice|notify|notification)\b/i,'notification notice'],
  [/\b(how much|pricing|price|budget|estimate|expensive|afford)\b/i,'fees cost'],
  [/\b(park|car spaces?|carport|parking spaces?)\b/i,'parking'],
  [/\b(entrance|exit|emergency escape|fire escape)\b/i,'egress'],
  [/\bFAR\b|\bfloor[- ]area ratio\b/,'floor area ratio'],
  [/\b(convert|turn .{1,80} into|change of use|repurpose)\b/i,'conversion use'],
  [/\b(tear .{1,40}down|knock .{1,40}down|demolish|razing)\b/i,'demolition']
]

async function query(city,zone,terms,overlays,signal){
  const db=process.env.PERMIT_READER_URL
  if(!db||new URL(db).username!=='permit_reader') throw Error('Reader unavailable')
  const timeout=AbortSignal.timeout(4000)
  const sql=neon(db,{fetchOptions:{signal:signal?AbortSignal.any([signal,timeout]):timeout}})
  return sql`select * from regulations.lookup(${city},${zone},${terms},${overlays}::text[])`
}

export async function references(facts,message='',read,signal){
  const sections=Array.from(message.matchAll(/(?:§|\bsec(?:tion)?\.?)\s*(\d{1,4}(?:\.\d{1,3})?[a-z]?)\b/gi),m=>m[1])
  const words=(message.toLowerCase().match(/[a-z]+/g)??[]).filter(t=>topics.has(t))
  const related=concepts.filter(([pattern])=>pattern.test(message)).flatMap(([,terms])=>terms.split(' '))
  const terms=[...new Set([...sections,...words,...related])].slice(0,12)
  const overlays=facts.guidance.special?.rows?.map(r=>r.name).filter(Boolean)??[]
  // This adapter is invoked after validation against the SF address index.
  const city='us-ca-sf'
  const lookup=read??((...args)=>query(...args,signal))
  for(let attempt=0;attempt<2;attempt++){
    signal?.throwIfAborted()
    try{
      const rows=await lookup(city,facts.zoningCode??'',terms.join(' '),overlays)
      return {city,status:rows.length?'indexed':'empty',rows}
    }catch(error){
      signal?.throwIfAborted()
      const cause=error.sourceError??error
      const transient=cause.name==='TimeoutError'||['UND_ERR_CONNECT_TIMEOUT','ECONNRESET','ETIMEDOUT','EAI_AGAIN']
        .includes(cause.cause?.code??cause.code)
      if(!transient) break
    }
  }
  return {city,status:'unavailable',rows:[]}
}
