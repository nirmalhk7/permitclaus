import {defineChannel,POST} from 'eve/channels'
import {workshopStream} from '../../lib/stream.mjs'
import {run} from '../../lib/run.mjs'

export default defineChannel({
  routes:[POST('/eve/v1/workshop/run',async request=>{
    const secret=process.env.PERMIT_WORKSHOP_SECRET
    if(!secret||secret.length<32||request.headers.get('authorization')!=='Bearer '+secret)
      return new Response(null,{status:403})
    const input=await request.json()
    return workshopStream(input,request.signal,(notify: (value:unknown)=>void)=>run(input,{signal:request.signal,notify}))
  })]
})
