import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { prepare, verify, checkThread, droidArgs } from './app/research.mjs'
export { prepare, verify, checkThread, droidArgs }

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
