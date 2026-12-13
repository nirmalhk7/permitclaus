// This function also runs verbatim in a network-isolated Sandbox. No model code is evaluated.
export function calculate({options,preference}) {
  const valid=n=>Number.isSafeInteger(n) && n>0 && n<=10000000
  const sourced=s=>s && /^https:\/\//.test(s.url) && s.date && s.evidence
  const results=options.map(({name,depthIn,availableIn,areaSqFt,lowCents,highCents,rate,rule})=>{
    const measured=valid(depthIn)&&valid(availableIn)&&sourced(rule)
    const priced=valid(areaSqFt)&&valid(lowCents)&&valid(highCents)&&lowCents<=highCents&&sourced(rate)
    const status=!measured?'NEEDS_HUMAN_REVIEW':depthIn>availableIn?'CONFLICT':'PASS'
    return {name,status,depthIn,availableIn,areaSqFt,rate,rule,
      lowUSD:priced?areaSqFt*lowCents/100:null,highUSD:priced?areaSqFt*highCents/100:null}
  })
  const score=r=>r.status!=='PASS'||r.highUSD===null?Infinity:
    preference==='area'?-r.areaSqFt:r.highUSD
  return results.sort((a,b)=>score(a)-score(b))
}

const jobs=new Map()
export function once(key,start){
  if(!jobs.has(key)){
    const job=Promise.resolve().then(start)
    jobs.set(key,job)
    const expire=()=>setTimeout(()=>jobs.delete(key),600000).unref()
    job.then(expire,expire)
  }
  return jobs.get(key)
}
export function checkBalance(balance,reserve){
  if(!Number.isFinite(balance)||!Number.isFinite(reserve)||reserve<=0||balance<reserve)
    throw Error('Insufficient verified credit')
}
const roles=['research','regulation','design','finance']
const list=x=>Array.isArray(x)?x:[]
const strings=x=>list(x).filter(s=>typeof s==='string'&&s.trim())
const select=x=>[...new Set(strings(x).filter(role=>roles.includes(role)))]
export function sourced(s){
  return typeof s?.url==='string' && URL.canParse(s.url) && new URL(s.url).protocol==='https:' &&
    /^\d{4}-\d\d-\d\d$/.test(s.date) && typeof s.evidence==='string' && !!s.evidence.trim()
}
function supported(row){
  return typeof row?.text==='string' && row.text.trim() && list(row.sources).length>0 && row.sources.every(sourced)
}
function defer(issues,audit='INSUFFICIENT_EVIDENCE'){
  return {audit,issues,reply:audit==='NEEDS_HUMAN_REVIEW'?'Human review needed. Check the open questions below.':
    'There is not enough verified evidence to answer. Check the open questions below.'}
}

export async function review(input,task,verify){
  const plan=await task('intake',input)
  let pending=roles.filter(role=>select(plan.roles).includes(role))
  if(!pending.length) return defer(['Please describe the proposed work and what you need to decide.'])
  const findings={}
  let issues=[]
  for(let revision=0;revision<=3;revision++){
    const context={...input,revision,issues,findings}
    const seen=new Set()
    while(pending.length){
      const role=pending.shift()
      if(seen.has(role)) continue
      seen.add(role)
      const row=await task(role,context)
      findings[role]=row
      const missing=select(row.consult).filter(other=>!findings[other])
      const upstream=missing.filter(other=>roles.indexOf(other)<roles.indexOf(role))
      if(upstream.length){
        seen.delete(role)
        pending.unshift(...upstream,role)
      }
      pending.push(...missing.filter(other=>!upstream.includes(other)))
    }
    const options=list(findings.design?.options).slice(0,6).map(option=>{
      const price=list(findings.finance?.prices).find(p=>p.name===option.name)
      return {name:option.name,areaSqFt:option.areaSqFt,depthIn:option.depthIn,
        availableIn:findings.regulation?.availableIn,rule:findings.regulation?.rule,
        lowCents:price?.lowCents,highCents:price?.highCents,rate:price?.rate}
    })
    const calculations=options.length?await verify({options,preference:plan.preference}):[]
    const audit=await task('audit',{...context,calculations})
    issues=strings(audit.issues)
    if(audit.decision==='REVISE'){
      pending=select(audit.revise)
      // Downstream estimates must use the corrected measurements and layout.
      if(pending.length){
        const first=Math.min(...pending.map(role=>roles.indexOf(role)))
        pending=roles.filter((role,i)=>i>=first && (pending.includes(role)||findings[role]))
      }
      if(pending.length&&revision<3) continue
      return defer(issues,'NEEDS_HUMAN_REVIEW')
    }
    const human=audit.decision==='NEEDS_HUMAN_REVIEW'
    if(!human&&audit.decision!=='PASS') return defer(issues)
    if(!human&&calculations.some(c=>c.status==='NEEDS_HUMAN_REVIEW'))
      return defer(['Confirm surveyed measurements and applicable depth limits.'],'NEEDS_HUMAN_REVIEW')
    if(!human && calculations.length && findings.finance && (
      !Array.isArray(findings.finance.prices) || findings.finance.prices.length!==options.length ||
      new Set(options.map(o=>o.name)).size!==options.length ||
      options.some(o=>!sourced(o.rate)||typeof o.name!=='string'||!o.name.trim()) ||
      calculations.some(c=>c.lowUSD==null||c.highUSD==null)))
      return defer(['Confirm a dated, sourced cost range for each current design.'])
    const approved=select(audit.approved).filter(k=>supported(findings[k]))
    if(!list(audit.sources).length || !audit.sources.every(sourced) || !approved.length ||
        (!human && (issues.length || approved.length!==Object.keys(findings).length)))
      return defer([...issues,'Confirm the missing supporting sources.'],human?audit.decision:undefined)
    const guidance=input.facts?.guidance
    if(guidance && guidance.status!=='matched' && approved.some(k=>['regulation','design'].includes(k)))
      return defer(['Confirm the parcel zoning with SF Planning. The parcel and map could not be matched.'],'NEEDS_HUMAN_REVIEW')
    if(guidance && approved.some(k=>['regulation','design'].includes(k)) &&
        (!guidance.height?.rows?.every(Boolean)||!guidance.height.rows.length||
         !guidance.special?.rows?.every(r=>r.name)))
      return defer(['Ask SF Planning to verify the missing height or special-use map layer.'],'NEEDS_HUMAN_REVIEW')
    const clean=Object.fromEntries(approved.map(k=>[k,findings[k]]))
    // Synthesis may order audited statements, never rewrite or introduce claims.
    const order=human?approved:select((await task('synthesis',{facts:input.facts,approved:clean})).order)
    const rows=[...new Set([...order,...approved])].filter(k=>approved.includes(k)).map(k=>clean[k])
    const evidence=[...rows.flatMap(r=>r.sources),...audit.sources]
    if(!human) for(const {rule,rate} of calculations){
      for(const citation of [rule,rate]) if(sourced(citation)) evidence.push(citation)
    }
    const unique=new Map(evidence.map(s=>[JSON.stringify([s.url,s.date,s.evidence]),s]))
    return {audit:audit.decision,issues,reply:(human?'Human review needed. ':'')+rows.map(r=>r.text).join('\n\n'),
      sources:[...unique.values()],assumptions:rows.flatMap(r=>strings(r.assumptions)),
      calculations:human?[]:calculations}
  }
}
