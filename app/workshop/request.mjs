import {references} from './references.mjs'
import {guidance} from './local.mjs'
import {createHmac} from 'node:crypto'
import {search} from '../api/search/index.js'
import {lookup} from '../api/lot/lookup.js'
import {prepare} from '../research.mjs'
import {parcelSuggestions} from './suggestions.mjs'

const fail=(error,status)=>Response.json({error},{status})
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const publicHosts=new Set(['permitclaus.nirmalhk7.com','permit-claus.vercel.app'])
export async function workshop(request,suggestions,hosted){
  const host=request.headers.get('host')
  const origin=process.env.VERCEL
    ? ((suggestions||process.env.VERCEL_ENV==='production')&&publicHosts.has(host)?'https://'+host:null)
    : (['localhost:3200','127.0.0.1:3200'].includes(host)?'http://'+host:null)
  if(!origin||request.headers.get('origin')!==origin||
    request.headers.get('content-type')?.split(';')[0]!=='application/json')
    return fail('Use the Permit Claus parcel page.',403)
  const {address,id,message,history=[],conversation,requestId}=await request.json().catch(()=>null)??{}
  if(typeof address!=='string'||address.length>160||typeof id!=='string'||!/^\d+$/.test(id)||
    (!suggestions&&(typeof message!=='string'||!message.trim()||message.length>1000))||
    !Array.isArray(history)||history.length>6||history.some(m=>!['user','assistant'].includes(m?.role)||
      typeof m.text!=='string'||m.text.length>2000))
    return fail('Check your message and try again.',400)
  const place=search(address).find(row=>row.exact&&row.eas_baseid===id)
  if(!place?.parcel_number) return fail('Choose a San Francisco parcel first.',400)
  if(suggestions){
    try{
      return Response.json({questions:await parcelSuggestions(place,request.signal)})
    }catch{
      return fail('Generated suggestions unavailable.',503)
    }
  }
  const secret=process.env.PERMIT_WORKSHOP_SECRET
  if(!secret||secret.length<32) return fail(process.env.VERCEL?'Live chat is unavailable.':'Live chat needs local Workshop setup.',503)
  if(!uuid.test(conversation)||!uuid.test(requestId)) return fail('Reload the parcel to start a new conversation.',400)
  const key=value=>createHmac('sha256',secret).update(value).digest('hex').slice(0,32)
  try{
    let lot
    const {facts}=await prepare(origin+'/?'+new URLSearchParams({address,id}),{search,lookup:async parcel=>{
      lot=await lookup(parcel,'workshop',request.signal)
      return lot
    }})
    facts.guidance=await guidance(lot,undefined,request.signal)
    facts.guidance.references=await references(facts,message,undefined,request.signal,history)
    const thread=key(id+':'+conversation)
    const input={facts,conversation:thread,requestId:key(thread+':'+requestId),
      message:message.trim(),history:history.map(({role,text})=>({role,text}))}
    const response=process.env.VERCEL?await hosted(input,request.signal):
      await fetch('http://127.0.0.1:3210/eve/v1/workshop/run',{
        method:'POST',redirect:'error',cache:'no-store',signal:request.signal,
        headers:{'content-type':'application/json',authorization:'Bearer '+secret},
        body:JSON.stringify(input)
      })
    if(response.ok&&response.headers.get('content-type')?.includes('application/x-ndjson'))
      return new Response(response.body,{headers:{'content-type':'application/x-ndjson','cache-control':'no-store'}})
  }catch{}
  return fail('Workshop unavailable. Check the parcel record and Workshop connection.',503)
}
