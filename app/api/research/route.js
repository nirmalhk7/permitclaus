import { search } from '../search/index.js'
import { lookup } from '../lot/lookup.js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { prepare, verify } from '../../research.mjs'

const execute = promisify(execFile)
const error = (message,status) => Response.json({error:message},{status})

async function findTask({facts,task}) {
  if (process.env.VERCEL || process.env.PERMIT_LOCAL_BOARD !== '1') return {state:'offline'}
  try {
    const {stdout} = await execute('npx',['--offline','--yes','vercel@69.1.0','board','read',
      'parcel/research','--text','parcel '+facts.parcel,'--scope','nirmal-khedkars-projects',
      '--name','General','--json'],{timeout:12000})
    const {threads} = JSON.parse(stdout)
    const match = threads.find(({message}) => message.text === task && !message.deleted && message.task)
    if (!match) return {state:'draft'}
    const {id,task:{state,claim}} = match.message
    return {state,id,until:claim?.until}
  } catch {
    return {state:'unavailable'}
  }
}

export async function POST(request) {
  const host = request.headers.get('host')
  const local = ['localhost:3200','127.0.0.1:3200'].includes(host)
  const origin = process.env.VERCEL ? 'https://'+host : local ? 'http://'+host : null
  if (!origin || request.headers.get('origin') !== origin ||
      !request.headers.get('content-type')?.startsWith('application/json')) {
    return error('Use the parcel page to start a review.',403)
  }
  const body = await request.json().catch(()=>null)
  if (!['prepare','check'].includes(body?.action)) return error('Only draft preparation and verification are enabled.',403)
  const {address,id,action,review} = body
  if (typeof address !== 'string' || address.length > 160 || typeof id !== 'string' || !/^\d+$/.test(id)) {
    return error('Choose a San Francisco address.',400)
  }
  try {
    const handoff = await prepare(origin+'/?'+new URLSearchParams({address,id}), {search,lookup})
    if (action === 'prepare') return Response.json({...handoff,board:await findTask(handoff)})
    if (!review || typeof review !== 'object') return error('Paste the JSON response from Factory.',400)
    return Response.json({draft:verify(handoff.facts,review)})
  } catch (err) {
    if (/^(Select one|Missing |Parcel evidence|Expected one)/.test(err.message)) return error(err.message,400)
    return error('City record unavailable. Try again.',503)
  }
}
