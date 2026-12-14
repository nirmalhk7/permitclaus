import {Sandbox} from '@vercel/sandbox'
import {brief,droidArgs,parse,run,taskPrompt} from './run.mjs'
import {workshopStream} from './stream.mjs'

// Production can inspect its own permissions without board-wide management.
export async function checkHostedAccess(team){
  const channel='permit/workshop'
  const [access,child]=await Promise.all([team.explain(channel),team.explain(channel+'/privacy-check')])
  if(access.pattern!==channel||!['read','post','label'].every(right=>access.can.includes(right))||
    child.pattern!==channel+'/'||child.can.length!==0)
    throw Error('Workshop must be private')
}

export function hostedWorkshop(input,signal,{team,credits,launch=opts=>Sandbox.create(opts)}={}){
  if(!process.env.FACTORY_API_KEY) return new Response(null,{status:503})
  return workshopStream(input,signal,async notify=>{
    let box
    async function execute(stage,data){
      const started=new Date().toISOString().slice(0,10)
      const {tools,policy}=await brief(stage,false,process.cwd())
      if(!box){
        box=await launch({architecture:'amd64',persistent:false,timeout:300000,runtime:'node24'})
        const install=await box.runCommand({cmd:'npm',args:['install','--ignore-scripts','--no-audit',
          '--no-fund','@factory/cli@1.33.0'],signal,timeoutMs:60000})
        if(install.exitCode!==0) throw Error('Droid installation failed')
      }
      await box.writeFiles([{path:'/vercel/sandbox/input.json',content:Buffer.from(taskPrompt(stage,data)),mode:0o600}])
      const result=await box.runCommand({cmd:'/vercel/sandbox/node_modules/.bin/droid',
        args:droidArgs(tools,policy),env:{FACTORY_API_KEY:process.env.FACTORY_API_KEY},
        signal,timeoutMs:120000})
      if(result.exitCode!==0) throw Error('Droid execution failed')
      const lines=(await result.stdout()).trim().split('\n').filter(Boolean)
      return parse(lines.map(line=>JSON.parse(line)),stage,data,[started,new Date().toISOString().slice(0,10)])
    }
    try{
      return await run(input,{team,credits,signal,notify,execute,checkAccess:checkHostedAccess})
    }finally{
      if(box) await box.stop()
    }
  })
}
