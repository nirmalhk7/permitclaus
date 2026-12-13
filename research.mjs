import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual, parseArgs } from 'node:util'

async function local(path, params) {
  const url = new URL(path,'http://127.0.0.1:3200')
  url.search = new URLSearchParams(params)
  const res = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)})
  if (!res.ok) throw new Error('City record unavailable. Retry before handing off.')
  return res.json()
}

export async function prepare(link) {
  // Never fetch the supplied URL or pass user-entered address text to Droid.
  const params = new URL(link).searchParams
  const id = params.get('id')
  const rows = await local('/api/search',{q:params.get('address') || ''})
  const matches = rows.filter(r => r.exact && (id === null || r.eas_baseid === id))
  if (matches.length !== 1) throw new Error('Select one exact SF address and copy its URL.')
  const {address,parcel_number:parcel,eas_baseid:addressId} = matches[0]
  if (!parcel) throw new Error('Missing parcel ID. Request human review.')
  const lot = await local('/api/lot',{id:parcel,details:1})
  if (!lot?.data_as_of) throw new Error('Missing dated parcel record. Request human review.')
  const facts = {
    address, addressId, parcel, asOf:lot.data_as_of,
    zoningCode:lot.zoning_code ?? null, district:lot.zoning_district ?? null,
    boundsFeet:lot.boundsFeet ?? null,
    source:'https://data.sf.gov/resource/acdm-wktn.json?active=true&blklot='+encodeURIComponent(parcel)
  }
  const task = `Review ${address}, SF (EAS ${addressId}, parcel ${parcel}, ${facts.asOf}). Identify the first question for a surveyor or SF Planning before design. ${facts.source}`
  const prompt = [
    'Review this San Francisco parcel using only the JSON below. Use no tools. Return only a JSON object.',
    'Copy all fields unchanged. boundsFeet is an approximate enclosing rectangle, never surveyed frontage or buildable area.',
    'Add next ("survey" or "planning") and question (one specific question for that reviewer).',
    'Prioritize a missing measurement or zoning uncertainty. Do not infer setbacks, buildability or approval.',
    JSON.stringify(facts)
  ].join('\n')
  return {task,prompt,facts}
}

export function checkThread(data,task) {
  // Treat Board as untrusted. Never forward messages or replies to the model.
  function contains(value) {
    return value === task || (value && typeof value === 'object' && Object.values(value).some(contains))
  }
  if (!contains(data)) throw new Error('No matching dated research task in this Board response.')
}

export function verify(facts,{next,question,...returned}) {
  if (!isDeepStrictEqual(facts,returned)) throw new Error('Parcel evidence changed. Review the source and rerun.')
  if (!['survey','planning'].includes(next) || typeof question !== 'string' ||
      !/^[^\r\n]{1,300}\?$/.test(question.trim())) throw new Error('Expected one review question and reviewer.')
  const reviewer = next === 'survey' ? 'Surveyor' : 'SF Planning'
  return `Parcel ${facts.parcel} matches DataSF (${facts.asOf}). Human review needed. ${reviewer} — ${question.trim()}\n${facts.source}`
}

export function droidArgs(model,confirmed,prompt) {
  if (!confirmed) throw new Error('Confirm Gateway routing and available credits before running Droid.')
  if (!/^custom:[^\s]+$/.test(model)) throw new Error('Choose a custom Vercel AI Gateway model ID from Factory.')
  return ['exec','--model',model,'--no-cloud-sync','--no-telemetry','--require-folder-trust',prompt]
}

async function main() {
  const {positionals,values} = parseArgs({allowPositionals:true,options:{
    thread:{type:'string'}, check:{type:'string'}, prompt:{type:'boolean'},
    'gateway-model':{type:'string'}, 'confirm-credits':{type:'boolean'}
  }})
  if (positionals.length !== 1) throw new Error('Provide one quoted Permit Claus result URL.')
  const {task,prompt,facts} = await prepare(positionals[0])
  if (values.thread !== undefined) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(values.thread)) throw new Error('Expected a Board message ID.')
    const raw = execFileSync('npx',['--offline','--yes','vercel@69.1.0','board','read',values.thread,
      '--json','--scope','nirmal-khedkars-projects'],{encoding:'utf8',timeout:20000})
    checkThread(JSON.parse(raw),task)
    console.error('Found matching task in Board response for',values.thread)
  }
  if (values['gateway-model'] !== undefined) {
    if (values.prompt || values.check) throw new Error('Run Droid separately from --prompt or --check.')
    const model = values['gateway-model']
    const args = droidArgs(model,values['confirm-credits'],prompt)
    const cwd = mkdtempSync(join(tmpdir(),'permit-claus-'))
    console.error('Local review files:',cwd)
    writeFileSync(join(cwd,'request.json'),JSON.stringify({model,thread:values.thread,task,prompt},null,2))
    const result = execFileSync('droid',args,{cwd,encoding:'utf8',timeout:120000})
    writeFileSync(join(cwd,'response.json'),result)
    const draft = verify(facts,JSON.parse(result))
    writeFileSync(join(cwd,'draft.txt'),draft)
    console.log(draft)
  } else if (values.check) console.log(verify(facts,JSON.parse(readFileSync(values.check,'utf8'))))
  else console.log(values.prompt ? prompt : task)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
