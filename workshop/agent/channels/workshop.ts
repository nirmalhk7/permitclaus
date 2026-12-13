import {defineChannel,POST} from 'eve/channels'
import {once} from '../../../app/workshop/flow.mjs'
import {run} from '../../lib/run.mjs'

export default defineChannel({
  routes:[POST('/eve/v1/workshop/run',async request=>{
    const secret=process.env.PERMIT_WORKSHOP_SECRET
    if(!secret||secret.length<32||request.headers.get('authorization')!=='Bearer '+secret)
      return new Response(null,{status:403})
    const input=await request.json()
    const stream=new ReadableStream({
      async start(controller){
        const emit=(value:unknown)=>{
          if(!request.signal.aborted) controller.enqueue(new TextEncoder().encode(JSON.stringify(value)+'\n'))
        }
        try{
          const result=await once(input.requestId,()=>run(input,{signal:request.signal,notify:emit}))
          emit(result)
        }catch{
          emit({error:'Workshop unavailable. Check credits, research access and the case status before retrying.'})
        }finally{
          if(!request.signal.aborted) controller.close()
        }
      }
    })
    return new Response(stream,{headers:{'content-type':'application/x-ndjson','cache-control':'no-store'}})
  })]
})
