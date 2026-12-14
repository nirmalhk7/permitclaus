import {once} from '../../app/workshop/flow.mjs'

export function workshopStream(input,signal,start){
  const stream=new ReadableStream({
    async start(controller){
      const emit=(value)=>{
        if(!signal.aborted) controller.enqueue(new TextEncoder().encode(JSON.stringify(value)+'\n'))
      }
      try{
        const result=await once(input.requestId,()=>start(emit))
        emit(result)
      }catch{
        emit({error:'Workshop unavailable. Check credits, research access and the case status before retrying.'})
      }finally{
        if(!signal.aborted) controller.close()
      }
    }
  })
  return new Response(stream,{headers:{'content-type':'application/x-ndjson','cache-control':'no-store'}})
}
