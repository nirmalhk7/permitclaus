import {neon} from '@neondatabase/serverless'

// Send only recognized topics and public district names, never private chat.
const topics=new Set(('adu accessory dwelling units housing height bulk cost costs fee fees estimate permit permits '+
  'building construction addition conversion residential commercial office retail demolition zoning code electrical '+
  'mechanical plumbing green existing inspection fire seismic permit variance use conditional review planning '+
  'setback setbacks rear yard depth parking historic preservation density affordable subdivision occupancy '+
  'remodel renovation egress roof garage design windows window doors solar deck stairs foundation accessibility '+
  'reroofing siding bath photovoltaic floodplain awning sign ventilation otc dust asbestos vacant noise '+
  'sidewalk street space excavation encroachment sewer debris alarm hood smoke sprinkler sprinklers hydrant equipment structural energy notification appeal kitchen bathroom facade application').split(' '))

// Translate homeowner phrasing into public search terms, never conclusions.
const concepts=[
  [/\b(re-?roof(?:ing)?|(?:replace|redo|new|replacing) (?:my |the |our |a )?roof|roof replacement)\b/i,'reroofing'],
  [/\b(bathroom|bath)\b/i,'bath remodel'],
  [/\b(windows?|glazing)\b/i,'windows replacement'],
  [/\b(solar|photovoltaic|pv panels?)\b/i,'solar photovoltaic'],
  [/\b(flood zone|flood ?plain|flood risk)\b/i,'floodplain management'],
  [/\bover[- ]the[- ]counter\b/i,'otc'],
  [/\b(scaffolding|scaffold|staging|occupy the street|block the sidewalk)\b/i,'street space'],
  [/\b(dumpster|debris box)\b/i,'debris box'],
  [/\b(sffd|fire department)\b/i,'sffd'],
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

const projectTypes=new Set(('adu addition conversion demolition retrofit renovation remodel roof garage deck stairs '+
  'foundation kitchen bathroom bath solar windows doors reroofing siding awning sign floodplain').split(' '))

function publicTerms(text){
  const words=(text.toLowerCase().match(/[a-z]+/g)??[])
    .map(t=>topics.has(t)?t:t.replace(/s$/,'')).filter(t=>topics.has(t))
  const related=concepts.filter(([pattern])=>pattern.test(text)).flatMap(([,terms])=>terms.split(' '))
  return [...new Set([...words,...related])]
}

function projectContext(message,words,history){
  if(words.some(t=>projectTypes.has(t))||
    !/\b(that|it|this|those|these|same|what about|how much|and the)\b/i.test(message)) return []
  for(const turn of history.slice(-6).reverse()){
    if(turn.role!=='user') continue
    const project=publicTerms(turn.text).filter(t=>projectTypes.has(t))
    if(project.length) return project
  }
  return []
}

// Titles identify public source families within this city's dated catalog.
// Use the provider's current URLs from the database, never model-supplied links.
const planning='SF Planning Code'
const standards='California Building Standards Code'
const permits='Permits | SF Planning'
const zoning='Zoning | SF Planning'
const localCodes='Current San Francisco building codes | SF.gov'
const cities={
  'us-ca-sf':{
    suggestions:[zoning,permits,'Online Fee Calculator'],
    intake:[permits,zoning,localCodes],
    research:['Active and retired parcels','Building permits','Zoning districts','Height and bulk','Special use districts'],
    regulation:[planning,'Zoning Maps via Planning Code',localCodes,standards,'SF Planning interpretations'],
    design:['residential design guidelines','urban design guidelines',localCodes,standards,'Information sheets for DBI | SF.gov'],
    finance:['Online Fee Calculator','SF Planning ARTICLE 3.5 fees','SF Planning ARTICLE 4 impact fees',
      'G-13 — Construction Cost Estimate for Determination of Permit Fee or Refund'],
    audit:['Zoning Administrator Interpretations of the Planning Code | SF Planning',planning,localCodes,standards,'Zoning Maps via Planning Code'],
    synthesis:[permits,'Building permits | SF.gov']
  }
}

async function query(city,zone,terms,overlays,signal){
  const db=process.env.PERMIT_READER_URL
  if(!db||new URL(db).username!=='permit_reader') throw Error('Reader unavailable')
  const timeout=AbortSignal.timeout(4000)
  const sql=neon(db,{fetchOptions:{signal:signal?AbortSignal.any([signal,timeout]):timeout}})
  const titles=[...new Set(Object.values(cities[city]).flat())]
  const records=await sql`
    select kind,title,url,origin,observed,ordinality as position
    from regulations.lookup(${city},${zone},${terms},${overlays}::text[]) with ordinality
    union all
    select kind,title,url,origin,observed,null as position
    from regulations.catalog
    where city=${city} and active and kind in ('code','dataset','directory','guidance','index','article')
      and title=any(${titles}::text[])
    order by position nulls last, observed desc, url`
  const rows=[],byTitle=new Map()
  for(const {position,...row} of records){
    if(position!=null) rows.push(row)
    else if(!byTitle.has(row.title)) byTitle.set(row.title,row)
  }
  const leads={}
  for(const [stage,names] of Object.entries(cities[city])){
    const matches=names.map(name=>byTitle.get(name)).filter(Boolean)
    leads[stage]=[...new Map(matches.map(row=>[row.url,row])).values()]
  }
  return {rows,leads}
}

export async function references(facts,message='',read,signal,history=[]){
  const sections=Array.from(message.matchAll(/(?:§|\bsec(?:tion)?\.?)\s*(\d{1,4}(?:\.\d{1,3})?[a-z]?)\b/gi),m=>m[1])
  const bulletins=Array.from(message.matchAll(/\b(?:sffd|fire)(?:\s+administrative)?\s+bulletin\s+(\d{1,2}\.\d{2})\b/gi),m=>m[1])
  const words=publicTerms(message)
  const terms=[...new Set([...sections,...bulletins,...words,...projectContext(message,words,history)])].slice(0,12)
  const overlays=facts.guidance.special?.rows?.map(r=>r.name).filter(Boolean)??[]
  // This adapter is invoked after validation against the SF address index.
  const city='us-ca-sf'
  const lookup=read?async (...args)=>({rows:await read(...args)}):(...args)=>query(...args,signal)
  for(let attempt=0;attempt<2;attempt++){
    signal?.throwIfAborted()
    try{
      const {rows,leads}=await lookup(city,facts.zoningCode??'',terms.join(' '),overlays)
      return {city,status:rows.length?'indexed':'empty',rows,leads}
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
