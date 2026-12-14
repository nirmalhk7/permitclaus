import {amounts,quotedRate,supportedCosts,consistentDepth,requestedDepthMatches} from './claims.mjs'
import {isDeepStrictEqual} from 'node:util'

// JavaScript owns pricing and ranking. Lean independently checks depth in Sandbox.
export function calculate({options,preference,parcel,revision}) {
  const valid=n=>Number.isSafeInteger(n) && n>0 && n<=10000000
  const results=options.map(({name,depthIn,availableIn,areaSqFt,lowCents,highCents,rate,rule})=>{
    const measured=typeof name==='string'&&name.trim()&&valid(areaSqFt)&&valid(depthIn)&&valid(availableIn)&&sourced(rule)
    const priced=valid(areaSqFt)&&valid(lowCents)&&valid(highCents)&&lowCents<=highCents&&sourced(rate)&&quotedRate(rate,lowCents,highCents)
    const status=!measured?'NEEDS_HUMAN_REVIEW':depthIn>availableIn?'CONFLICT':'PASS'
    return {parcel,revision,name,status,depthIn,availableIn,areaSqFt,rate,rule,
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
const present=x=>typeof x==='string' && !!x.trim()
function versioned(rule){
  return sourced(rule)&&present(rule.version)&&!/^(?:unknown|n\/a|latest|current|tbd)$/i.test(rule.version.trim())
}

// A certificate is valid only for the exact proposal and controlling rule.
function expectedCheck(row){
  const {parcel,name,areaSqFt,revision,rule,depthIn,availableIn,status}=row
  return {...row,lean:{parcel,name,areaSqFt,revision,ruleVersion:rule.version,
    ruleURL:rule.url,depthIn,availableIn,status}}
}
function publicIssues(issues){
  return issues.map(text=>amounts(text).length?'Confirm the disputed amount against its source.':text)
}

function defer(issues,audit='INSUFFICIENT_EVIDENCE'){
  return {audit,issues:publicIssues(issues),reply:audit==='NEEDS_HUMAN_REVIEW'?'Human review needed. Check the open questions below.':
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
    const superseded={}
    for(const role of pending){
      if(findings[role]){
        superseded[role]=findings[role]
        delete findings[role]
      }
    }
    const seen=new Set()
    while(pending.length){
      const role=pending.shift()
      if(seen.has(role)) continue
      seen.add(role)
      const row=await task(role,{...context,previous:superseded[role]})
      findings[role]=row
      const missing=select(row.consult).filter(other=>!findings[other])
      const upstream=missing.filter(other=>roles.indexOf(other)<roles.indexOf(role))
      if(upstream.length){
        seen.delete(role)
        pending.unshift(...upstream,role)
      }
      pending.push(...missing.filter(other=>!upstream.includes(other)))
    }
    const proposed=findings.design?.options
    if(list(superseded.design?.options).some(old=>!list(proposed).some(next=>next?.name===old.name)))
      return defer(['The revised design omitted or renamed an option. Confirm which proposal to verify.'],'NEEDS_HUMAN_REVIEW')
    if(proposed!==undefined&&(!Array.isArray(proposed)||proposed.length>6||proposed.some(o=>!o)))
      return defer(['Check the proposal list. Each verification supports up to six named options.'],'NEEDS_HUMAN_REVIEW')
    const options=list(proposed).map(option=>{
      const price=list(findings.finance?.prices).find(p=>p?.name===option.name)
      return {name:option.name,areaSqFt:option.areaSqFt,depthIn:option.depthIn,
        availableIn:findings.regulation?.availableIn,rule:findings.regulation?.rule,
        lowCents:price?.lowCents,highCents:price?.highCents,rate:price?.rate}
    })
    let calculations=[]
    if(options.length){
      const payload={options,preference:plan.preference,parcel:input.facts?.parcel,revision}
      const rows=calculate(payload)
      if(!present(payload.parcel)||rows.some(r=>r.status==='NEEDS_HUMAN_REVIEW'||amounts(r.name).length||!versioned(r.rule))||
        new Set(rows.map(r=>r.name.trim())).size!==rows.length)
        return defer(['Check the parcel, unique option names, measured inches, floor areas and sourced rule version.'],'NEEDS_HUMAN_REVIEW')
      const expected=JSON.parse(JSON.stringify(rows.map(expectedCheck)))
      try{
        calculations=await verify(payload)
        if(!isDeepStrictEqual(JSON.parse(JSON.stringify(calculations)),expected))
          return defer(['The Lean check or costs did not match this parcel, option, revision and rule version.'],'NEEDS_HUMAN_REVIEW')
      }catch{
        return defer(['The independent check failed. Confirm the proposal and costs manually.'],'NEEDS_HUMAN_REVIEW')
      }
    }
    if(findings.design&&!requestedDepthMatches(input.message,calculations,revision))
      return defer(['Confirm the requested depth before evaluating a different proposal.'],'NEEDS_HUMAN_REVIEW')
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
    if(calculations.some(c=>c.lean.status!=='PASS'))
      return defer(['Proposed depth exceeds the checked limit. Revise the design or verify the limit with a professional.'],'NEEDS_HUMAN_REVIEW')
    const human=audit.decision==='NEEDS_HUMAN_REVIEW'
    if(!human&&audit.decision!=='PASS') return defer(issues)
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
    for(const role of approved){
      const row=findings[role]
      if(!consistentDepth(row,role,calculations))
        return defer(['Confirm the stated depth against the current design and controlling rule.'],'NEEDS_HUMAN_REVIEW')
      if(!supportedCosts(row,role==='finance'&&!human?calculations:[]))
        return defer(['Confirm each amount with a dated fee schedule, comparable quote or checked calculation.'],human?audit.decision:undefined)
    }
    const guidance=input.facts?.guidance
    if(guidance && guidance.status!=='matched' && approved.some(k=>['regulation','design'].includes(k)))
      return defer(['Confirm the parcel zoning with SF Planning. The parcel and map could not be matched.'],'NEEDS_HUMAN_REVIEW')
    if(guidance && approved.some(k=>['regulation','design'].includes(k)) &&
        (!guidance.height?.rows?.every(Boolean)||!guidance.height.rows.length||
         !guidance.special?.rows?.every(r=>r.name)))
      return defer(['Ask SF Planning to verify the missing height or special-use map layer.'],'NEEDS_HUMAN_REVIEW')
    if(approved.some(k=>['regulation','design'].includes(k)) &&
        [guidance?.zones,guidance?.height,guidance?.special].some(layer=>layer?.scope==='centroid'))
      return defer(['Ask SF Planning to check the full parcel boundary. A center point can miss a district.'],'NEEDS_HUMAN_REVIEW')
    if(approved.some(k=>['regulation','design'].includes(k)) && new Set(guidance?.height?.rows).size>1)
      return defer(['Ask SF Planning which height districts cover the proposed work. The mapped lot intersects multiple districts.'],'NEEDS_HUMAN_REVIEW')
    const clean=Object.fromEntries(approved.map(k=>[k,findings[k]]))
    // Synthesis may order audited statements, never rewrite or introduce claims.
    const order=human?approved:select((await task('synthesis',{facts:input.facts,message:input.message,history:input.history,approved:clean,revision})).order)
    const rows=[...new Set([...order,...approved])].filter(k=>approved.includes(k)).map(k=>clean[k])
    const evidence=[...rows.flatMap(r=>r.sources),...audit.sources]
    if(!human) for(const {rule,rate} of calculations){
      for(const citation of [rule,rate]) if(sourced(citation)) evidence.push(citation)
    }
    const unique=new Map(evidence.map(s=>[JSON.stringify([s.url,s.date,s.evidence]),s]))
    return {audit:audit.decision,issues:publicIssues(issues),reply:(human?'Human review needed. ':'')+rows.map(r=>r.text).join('\n\n'),
      sources:[...unique.values()],assumptions:rows.flatMap(r=>strings(r.assumptions)),
      calculations:human?[]:calculations}
  }
}
