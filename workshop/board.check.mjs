import test from 'node:test'
import assert from 'node:assert/strict'
import {board} from '@vercel/board'
import {local} from '@vercel/board/backend-local'
const worker=await import('./lib/run.mjs').catch(e=>{
  if(e.code!=='ERR_MODULE_NOT_FOUND') throw e
  return {}
})
const input={conversation:'abc',requestId:'one',facts:{parcel:'3787033'},message:'Which district?',history:[]}
const source={url:'https://sfplanning.org/',date:'2026-12-13',evidence:'District map'}
const data={intake:{roles:['regulation']},regulation:{text:'Read the map.',sources:[source]},
 audit:{decision:'PASS',sources:[source],approved:['regulation'],issues:[]},synthesis:{order:['regulation']}}
test('a real local Board records claimed tasks and one case with linked results',async()=>{
  assert.ok(worker.run)
  const team=board({backend:local({memory:true})})
  const result=await worker.run(input,{team,credits:async()=>{},execute:async stage=>data[stage]})
  assert.equal(result.reply,'Read the map.')
  const {tasks}=await team.tasks.list({state:'all'})
  assert.deepEqual(tasks.map(t=>t.message.labels.stage).sort(),['audit','intake','regulation','synthesis'])
  for(const {message} of tasks){
    assert.equal(message.task.state,'completed')
    assert.equal(message.task.epoch,1)
    assert.equal(message.noSync,true)
  }
  const root=await team.thread(tasks[0].message.labels.case)
  assert.ok(root.replies.some(r=>r.text.includes('PASS')))
  assert.ok(root.replies.some(r=>r.text.includes('Read the map.')))
})
test('a credit failure creates no task',async()=>{
  assert.ok(worker.run)
  const team=board({backend:local({memory:true})})
  await assert.rejects(worker.run(input,{team,credits:async()=>{throw Error('budget')}}),/budget/)
  assert.equal((await team.tasks.list({state:'all'})).tasks.length,0)
})
test('a sufficient decimal Gateway balance allows the Workshop to claim a task',async t=>{
  const env={PERMIT_CREDITS_VERIFIED:'yes',PERMIT_BOARD_AUTHORIZED:'yes',AI_GATEWAY_API_KEY:'test-key',
    PERMIT_GATEWAY_MODEL:'custom:test',PERMIT_MIN_CREDITS:'1',BOARD_URL:''}
  const saved=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]))
  Object.assign(process.env,env)
  t.after(()=>{
    for(const [key,value] of Object.entries(saved)){
      if(value===undefined) delete process.env[key]
      else process.env[key]=value
    }
  })
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).pathname,'/v1/credits')
    return Response.json({balance:'1.25',total_used:'0.75'})
  })
  const team=board({backend:local({memory:true})})
  const questions=['Which district?','Which permits?','Which fees?']
  assert.deepEqual(await worker.run({...input,suggestions:true},{team,execute:async()=>({questions})}),{questions})
  const {tasks}=await team.tasks.list({state:'all'})
  assert.equal(tasks[0].message.task.state,'completed')
})
test('no research result from a failed tool run',async()=>{
  assert.ok(worker.run)
  const team=board({backend:local({memory:true})})
  await assert.rejects(worker.run(input,{team,credits:async()=>{},execute:async()=>{throw Error('offline')}}),/offline/)
  assert.equal((await team.tasks.list({state:'all'})).tasks[0].message.task.state,'blocked')
})
test('a timed-out specialist leaves the task blocked and asks for human review',async()=>{
  const team=board({backend:local({memory:true})})
  const result=await worker.run(input,{team,credits:async()=>{},execute:async stage=>{
    if(stage==='intake') return data.intake
    throw new DOMException('Droid did not finish','TimeoutError')
  }})
  assert.equal(result.audit,'NEEDS_HUMAN_REVIEW')
  assert.match(result.reply,/regulation.*timed out/i)
  assert.equal(result.sources,undefined)
  const {tasks}=await team.tasks.list({state:'all'})
  const specialist=tasks.find(({message})=>message.labels.stage==='regulation')
  assert.equal(specialist.message.task.state,'blocked')
  const root=await team.thread(specialist.message.labels.case)
  assert.ok(root.replies.some(reply=>reply.text.includes('NEEDS_HUMAN_REVIEW')))
})
test('a citation with no matching fetch is rejected',()=>{
  assert.ok(worker.parse)
  const completion={type:'completion',finalText:JSON.stringify(data.regulation)}
  assert.throws(()=>worker.parse([completion],'regulation'),/research/)
})
test('intake reads the leading JSON result when Factory adds an explanation',()=>{
  const completion={type:'completion',finalText:'```json\n{"roles":["regulation"]}\n```\n\nRoute this zoning question to Noel.'}
  assert.deepEqual(worker.parse([completion],'intake'),{roles:['regulation']})
})
test('the suggestions request tells Factory the accepted question length',()=>{
  const prompt=worker.taskPrompt('suggestions',{facts:{parcel:'3787033'}})
  assert.match(prompt,/each question must be at most 160 characters/i)
})
test('six separate web probes require both successful tools and a fetched citation',async()=>{
  assert.ok(worker.probe)
  const team=board({backend:local({memory:true})})
  const result=await worker.probe({team,credits:async()=>{},execute:async()=>data.regulation})
  assert.deepEqual(Object.keys(result).sort(),['frost','holly','noel','penny','permit-claus','tinker'])
  assert.equal((await team.tasks.list({state:'all'})).tasks.length,6)
})
test('a search result alone cannot authorize a different citation',()=>{
  const events=[{type:'tool_call',toolName:'WebSearch',toolId:'1'},{type:'tool_result',toolId:'1',value:'SF Planning results'},
    {type:'tool_call',toolName:'FetchUrl',toolId:'2',parameters:{url:source.url}},{type:'tool_result',toolId:'2',value:'District map'},
    {type:'completion',finalText:JSON.stringify(data.regulation)}]
  assert.deepEqual(worker.parse(events,'regulation'),data.regulation)
  events[2].parameters.url='https://example.org/'
  assert.throws(()=>worker.parse(events,'regulation'),/research/)
})
test('a public workshop fails closed even if the operator can post',async()=>{
  const team=board({backend:local({memory:true})})
  await team.createChannel('permit/workshop')
  assert.ok(worker.checkPrivacy)
  await assert.rejects(worker.checkPrivacy(team),/private/)
  await team.createGrant({principals:[{kind:'everyone'}],can:{'permit/workshop/':'none'}},{lockMeOut:true})
  await worker.checkPrivacy(team)
})

test('all roles and suggestions receive identical dated parcel guidance',async()=>{
  const guidance={status:'matched',height:{rows:['65-X']},special:{rows:[]},zones:{rows:[{zone:'CMUO'}]}}
  const seen=[]
  const services={team:board({backend:local({memory:true})}),credits:async()=>{},execute:async(stage,payload)=>{
    seen.push(stage)
    assert.deepEqual(payload.facts.guidance,guidance)
    const roles=['research','regulation','design','finance']
    return ({suggestions:{questions:['A?','B?','C?']},intake:{roles},audit:{...data.audit,approved:roles},
      synthesis:data.synthesis})[stage]??data.regulation
  }}
  const request={...input,facts:{...input.facts,guidance}}
  await worker.run({...request,suggestions:true,requestId:'suggest'},services)
  await worker.run(request,services)
  assert.deepEqual(seen,['suggestions','intake','research','regulation','design','finance','audit','synthesis'])
})

test('Frost must independently fetch every source used in approved findings including rates',()=>{
  const trace=(url,id)=>[{type:'tool_call',toolId:id,toolName:'FetchUrl',parameters:{url}},{type:'tool_result',toolId:id,value:'Rule and rate information'}]
  const rate={...source,url:'https://feecalculator.sfplanning.org/'}
  const facts={findings:{finance:{...data.regulation,prices:[{rate}]}}}
  const events=[{type:'tool_call',toolName:'WebSearch',toolId:'s'},{type:'tool_result',toolId:'s',value:'SF Planning results'},...trace(source.url,'a')]
  const end={type:'completion',finalText:JSON.stringify({...data.audit,approved:['finance']})}
  assert.throws(()=>worker.parse([...events,end],'audit',facts),/research trace/)
  assert.equal(worker.parse([...events,...trace(rate.url,'b'),end],'audit',facts).decision,'PASS')
})

test('reject failed HTTP fetches, impossible dates and citations copied from unrelated tool parameters',()=>{
  const check=(citation,result={},parameters={url:citation.url})=>worker.parse([
    {type:'tool_call',toolName:'WebSearch',toolId:'1'},{type:'tool_result',toolId:'1',value:'SF Planning results'},
    {type:'tool_call',toolName:'FetchUrl',toolId:'2',parameters},{type:'tool_result',toolId:'2',value:'District map',...result},
    {type:'completion',finalText:JSON.stringify({sources:[citation]})}],'research')
  assert.throws(()=>check(source,{statusCode:404}),/research/)
  assert.throws(()=>check({...source,date:'2026-02-31'}),/research/)
  assert.throws(()=>check(source,{}, {url:'https://example.org/',note:source.url}),/research/)
})

test('each runtime brief keeps its specialist method and direct tool instructions even in probe mode',async()=>{
  for(const [stage,method] of Object.entries({
    intake:'dependency order',research:'permit_number',regulation:'codesectio',design:'footprint',
    finance:'lowCents',audit:'reopen'
  })){
    for(const probe of [true,false]){
      const {policy,tools}=await worker.brief(stage,probe,process.cwd())
      assert.equal(tools,'WebSearch,FetchUrl')
      assert.ok(policy.includes(method),stage)
      assert.match(policy,/facts.guidance/)
      assert.match(policy,/centroid/)
      assert.match(policy,/FetchUrl directly/)
    }
  }
})

test('each Board assignment gets its own research leads without exposing other role lists',async()=>{
  const stages=['intake','research','regulation','design','finance','audit','synthesis']
  const leads=Object.fromEntries(stages.map(stage=>[stage,[{title:stage,url:'https://sfplanning.org/'+stage}]]))
  const references={city:'us-ca-sf',status:'indexed',rows:[source],leads}
  const guidance={status:'matched',height:{rows:['65-X']},special:{rows:[]},references}
  const seen=[]
  const roles=['research','regulation','design','finance']
  await worker.run({...input,facts:{...input.facts,guidance}},{
    team:board({backend:local({memory:true})}),credits:async()=>{},execute:async(stage,payload)=>{
      seen.push(stage)
      const packet=payload.facts.guidance.references
      assert.deepEqual(packet.rows,[source])
      assert.deepEqual(packet.roleSources,leads[stage])
      assert.equal(packet.leads,undefined)
      return ({intake:{roles},audit:{...data.audit,approved:roles},synthesis:data.synthesis})[stage]??data.regulation
    }
  })
  assert.deepEqual(seen,stages)
  assert.deepEqual(Object.keys(references.leads),stages)
})

test('a later fetch cannot retroactively support an answer, nor can a challenge page',()=>{
  const search=[{type:'tool_call',toolName:'WebSearch',toolId:'s'},{type:'tool_result',toolId:'s',value:'SF Planning results'}]
  const call={type:'tool_call',toolName:'FetchUrl',toolId:'f',parameters:{url:source.url}}
  const result={type:'tool_result',toolId:'f',content:'District map'}
  const end={type:'completion',finalText:JSON.stringify(data.regulation)}
  const parse=events=>worker.parse([...search,...events],'regulation')
  assert.deepEqual(parse([call,result,end]),data.regulation)
  for(const events of [[end,call,result],[result,call,end],
      [call,{...result,content:'<title>Just a moment...</title>Enable JavaScript and cookies to continue'},end],
      [call,{...result,statusCode:302},end],[call,{...result,content:''},end],
      [call,result,{...end,isError:true}]]){
    assert.throws(()=>parse(events),/research|completion/)
  }
})

test('retrieval date must match the task window, including a UTC midnight crossing',()=>{
  const trace=[{type:'tool_call',toolName:'WebSearch',toolId:'s'},{type:'tool_result',toolId:'s',value:'SF Planning results'},
    {type:'tool_call',toolName:'FetchUrl',toolId:'f',parameters:{url:source.url}},{type:'tool_result',toolId:'f',value:'District map'}]
  const parse=date=>worker.parse([...trace,{type:'completion',finalText:JSON.stringify({sources:[{...source,date}]})}],
    'probe',{},['2026-12-13','2026-12-14'])
  assert.equal(parse('2026-12-13').sources.length,1)
  assert.equal(parse('2026-12-14').sources.length,1)
  assert.throws(()=>parse('2026-12-12'),/research/)
  assert.throws(()=>parse('2030-01-01'),/research/)
})

test('accept the connected Factory Gateway account route without broadening arbitrary provider paths',()=>{
  const id='custom:vercel-ai-gateway-account/claude-haiku-4-5-20251001'
  assert.equal(worker.gatewayRoute(id),true)
  assert.equal(worker.gatewayRoute('custom:legacy-gateway'),true)
  for(const invalid of [undefined,'custom:another-provider/haiku','custom:vercel-ai-gateway-account/../other',
    'custom:vercel-ai-gateway-account/claude-opus-5-5','custom:vercel-ai-gateway-account/','claude-haiku-4-5-20251001']){
    assert.equal(worker.gatewayRoute(invalid),false)
  }
})
test('a tool outside the research permissions blocks even a seemingly valid routing decision',()=>{
  const end={type:'completion',finalText:JSON.stringify(data.intake)}
  assert.throws(()=>worker.parse([{type:'tool_call',toolName:'Execute',toolId:'bad'},end],'intake'),/tool/)
})

test('Factory stream-json value is checked for empty, blocked and failed responses',()=>{
  const run=value=>worker.parse([
    {type:'tool_call',id:'c1',toolId:'s',toolName:'WebSearch'},
    {type:'tool_result',id:'r1',toolId:'s',value:'SF Planning',isError:false},
    {type:'tool_call',id:'c2',toolId:'f',toolName:'FetchUrl',parameters:{url:source.url}},
    {type:'tool_result',id:'r2',toolId:'f',value,isError:false},
    {type:'completion',finalText:JSON.stringify(data.regulation)}
  ],'regulation')
  assert.deepEqual(run('District map'),data.regulation)
  for(const v of ['',null,'<title>Just a moment...</title>',{statusCode:403,content:'Access denied'},
      {content:'Enable JavaScript and cookies to continue'},[{type:'text',text:'<title>Just a moment...</title>'}]]){
    assert.throws(()=>run(v),/research/)
  }
})

test('the actual user turn contains an explicit role-specific research request, not just a probe flag',()=>{
  const seen=new Set()
  for(const stage of ['intake','research','regulation','design','finance','audit']){
    const prompt=worker.taskPrompt(stage,{probe:true})
    assert.match(prompt,/WebSearch/)
    assert.match(prompt,/FetchUrl/)
    assert.match(prompt,/do not read files/i)
    assert.match(prompt,/https:\/\//)
    assert.match(prompt,/JSON/)
    seen.add(prompt.match(/Search for (.+)/)?.[1])
  }
  assert.equal(seen.size,6)
  const message='How much would an ADU cost?'
  const task=worker.taskPrompt('finance',{message})
  assert.match(task,/do not read files/i)
  assert.ok(task.includes(message))
  assert.doesNotMatch(task,/web access test/i)
})

test('a single named web diagnostic can run independently without paying for earlier agents',async()=>{
  const team=board({backend:local({memory:true})})
  const stages=[]
  let checks=0
  const services={team,credits:async()=>{checks++},execute:async(stage,payload)=>{
    assert.deepEqual(payload,{probe:true})
    stages.push(stage)
    return data.regulation
  }}
  const result=await worker.probe(services,'noel')
  assert.deepEqual(stages,['regulation'])
  assert.deepEqual(Object.keys(result),['noel'])
  assert.equal(checks,1)
  await assert.rejects(worker.probe(services,'unknown'),/agent/i)
  assert.equal((await team.tasks.list({state:'all'})).tasks.length,1)
  assert.equal(checks,1)
})

test('Factory call IDs distinguish parallel fetches and a successful sibling cannot cover a failed page',()=>{
  const other={...source,url:'https://sf-fire.org/media/3849'}
  const call=(toolId,id,url)=>({type:'tool_call',id,toolId,toolName:toolId,parameters:{url}})
  const result=(toolId,id,isError=false)=>({type:'tool_result',id,toolId,isError,value:'Public page'})
  const start=[call('WebSearch','s'),result('WebSearch','s'),
    call('FetchUrl','a',source.url),call('FetchUrl','b',other.url)]
  const end={type:'completion',finalText:JSON.stringify({sources:[source,other]})}
  const parse=(...results)=>worker.parse([...start,...results,end],'probe')
  assert.equal(parse(result('FetchUrl','b'),result('FetchUrl','a')).sources.length,2)
  assert.throws(()=>parse(result('FetchUrl','a'),result('FetchUrl','b',true)),/research/)
  assert.throws(()=>parse(result('FetchUrl','a'),result('FetchUrl','x')),/research/)
  assert.throws(()=>parse(result('FetchUrl','a'),result('WebSearch','b')),/research/)
  assert.throws(()=>parse(call('FetchUrl','a',source.url),result('FetchUrl','a'),result('FetchUrl','b')),/research/)
})

test('reject HTTP errors, empty bodies and mismatched URLs inside a Factory fetch envelope',()=>{
  const parse=result=>worker.parse([
    {type:'tool_call',id:'s',toolId:'WebSearch',toolName:'WebSearch'},
    {type:'tool_result',id:'s',toolId:'WebSearch',value:'Results'},
    {type:'tool_call',id:'f',toolId:'FetchUrl',toolName:'FetchUrl',parameters:{url:source.url}},
    {type:'tool_result',id:'f',toolId:'FetchUrl',isError:false,...result},
    {type:'completion',finalText:JSON.stringify(data.regulation)}
  ],'research')
  const envelope=(http,body,url=source.url)=>({value:'URL Content from: "'+url+'"\nTitle: City\nStatus: '+http+'\nMarkdown content:\n\n'+body})
  assert.deepEqual(parse(envelope(200,'District map')),data.regulation)
  for(const row of [{},{statusCode:200},{value:{}},envelope(200,'  '),envelope(200,'District map','https://example.com/'),
    ...[403,404,429,503].map(code=>envelope(code,'Access unavailable'))]){
    assert.throws(()=>parse(row),/research/)
  }
})

test('each web diagnostic requests one verifiable observation grounded in the opened document',()=>{
  for(const stage of ['research','regulation','design','finance','intake','audit']){
    const task=worker.taskPrompt(stage,{probe:true})
    assert.match(task,/one short fact/i)
    assert.match(task,/exact phrase/i)
    assert.match(task,/retrieval date/i)
  }
})

test('live parcel tasks spell out the exact stage result and research requirements after the data',()=>{
  const expected={research:'consult',regulation:'availableIn',design:'areaSqFt',finance:'lowCents',audit:'approved'}
  const today=new Date().toISOString().slice(0,10)
  for(const [stage,field] of Object.entries(expected)){
    const task=worker.taskPrompt(stage,{message:'parcel-question'})
    const contract=task.slice(task.lastIndexOf('parcel-question'))
    assert.match(contract,/WebSearch/)
    assert.match(contract,/FetchUrl/)
    assert.match(contract,/"sources"/)
    assert.ok(contract.includes(today),stage)
    assert.ok(contract.includes(field),stage)
    assert.match(contract,/no prose/i)
  }
  for(const [stage,field] of Object.entries({suggestions:'questions',intake:'roles',synthesis:'order'})){
    const task=worker.taskPrompt(stage,{})
    assert.ok(task.includes('"'+field+'"'),stage)
    assert.doesNotMatch(task,/WebSearch|FetchUrl/)
  }
})

test('a single fenced answer with a preamble still needs both tools and unambiguous JSON',()=>{
  const output='Here is the district.\n\n```json\n'+JSON.stringify(data.regulation)+'\n```'
  const calls=[{type:'tool_call',toolName:'WebSearch',toolId:'1'},{type:'tool_result',toolId:'1',value:'Districts'},
    {type:'tool_call',toolName:'FetchUrl',toolId:'2',parameters:{url:source.url}},{type:'tool_result',toolId:'2',value:'District map'}]
  const parse=(events,finalText)=>worker.parse([...events,{type:'completion',finalText}],'regulation')
  assert.deepEqual(parse(calls,output),data.regulation)
  assert.throws(()=>parse(calls.slice(2),output),/research/)
  assert.throws(()=>parse(calls,output+'\n'+output))
  assert.throws(()=>parse(calls,'```json\n{}\n```\n'+output))
})

test('a search acknowledgement without result text cannot satisfy research',()=>{
  const parse=result=>worker.parse([
    {type:'tool_call',id:'s',toolId:'WebSearch',toolName:'WebSearch'},
    {type:'tool_result',id:'s',toolId:'WebSearch',...result},
    {type:'tool_call',id:'f',toolId:'FetchUrl',toolName:'FetchUrl',parameters:{url:source.url}},
    {type:'tool_result',id:'f',toolId:'FetchUrl',value:'District map'},
    {type:'completion',finalText:JSON.stringify(data.regulation)}
  ],'regulation')
  assert.deepEqual(parse({value:'SF Planning district map'}),data.regulation)
  for(const row of [{},{value:{}},{value:'  '},{content:[]},{value:'No results found'}]){
    assert.throws(()=>parse(row),/research/)
  }
})

test('the Sandbox verifier runs only the pinned Lean binary and returns its actual verdict with JS costs',async()=>{
  const input={parcel:'3787033',revision:2,options:[{name:'Rear A',depthIn:121,availableIn:120,areaSqFt:500,
    lowCents:200,highCents:300,rate:{...source,evidence:'$2–$3 per square foot'},rule:{...source,version:'demo-1'}}]}
  let stopped=0
  const box={
    async writeFiles(files){assert.equal(files[0].mode,0o755);assert.equal(files[0].path,'/vercel/sandbox/depth')},
    async runCommand(cmd,args){
      assert.equal(cmd,'/vercel/sandbox/depth')
      assert.deepEqual(args.slice(0,2),['121','120'])
      assert.deepEqual(JSON.parse(args[2]),{parcel:'3787033',revision:2,name:'Rear A',areaSqFt:500,
        ruleVersion:'demo-1',ruleURL:source.url})
      return {exitCode:0,stdout:async()=>'CONFLICT 121 120 '+args[2]+'\n'}
    },
    async stop(){stopped++}
  }
  assert.equal(typeof worker.verify,'function')
  const launch=async config=>{
    assert.equal(config.networkPolicy,'deny-all')
    assert.equal(config.persistent,false)
    assert.equal(config.architecture,'amd64')
    return box
  }
  const [row]=await worker.verify(input,launch,async()=>Buffer.from("test binary"))
  assert.equal(row.lean.status,'CONFLICT')
  assert.equal(row.lowUSD,1000)
  assert.equal(row.highUSD,1500)
  for(const bad of [{exitCode:1},{exitCode:0,stdout:async()=>'PASS'}]){
    box.runCommand=async()=>bad
    await assert.rejects(worker.verify(input,launch,async()=>Buffer.from("test binary")))
  }
  assert.equal(stopped,3)
})

test('Noel supplies the edition and Frost receives explicit Lean review instructions',()=>{
  assert.match(worker.taskPrompt('regulation',{}),/rule\.version/)
  assert.match(worker.taskPrompt('audit',{}),/Lean/)
})

test('an invented fee quote fails both the specialist and the independent audit trace',()=>{
  const priced={...data.regulation,text:'Fee is $350.',sources:[{...source,evidence:'Application fee $350.'}]}
  const parse=(stage,body)=>worker.parse([
    {type:'tool_call',toolName:'WebSearch',toolId:'s'},{type:'tool_result',toolId:'s',value:'SF fees'},
    {type:'tool_call',toolName:'FetchUrl',toolId:'f',parameters:{url:source.url}},
    {type:'tool_result',toolId:'f',value:body},
    {type:'completion',finalText:JSON.stringify(stage==='audit'?{...data.audit,approved:['design']}:priced)}
  ],stage,{findings:{design:priced}})
  for(const stage of ['audit','design']){
    assert.throws(()=>parse(stage,'Unrelated sidewalk fee $350.'),/research/)
    assert.ok(parse(stage,'Schedule\nApplication fee   $350.\nNext item'))
  }
})

test('a truncated monetary citation cannot change a unit rate into a total',()=>{
  const row={...data.regulation,sources:[{...source,evidence:'$350'}]}
  for(const value of ['$350/sq ft','$3500','$350 to $900','$100–$350']){
    assert.throws(()=>worker.parse([
      {type:'tool_call',toolName:'WebSearch',toolId:'s'},{type:'tool_result',toolId:'s',value:'SF fees'},
      {type:'tool_call',toolName:'FetchUrl',toolId:'f',parameters:{url:source.url}},
      {type:'tool_result',toolId:'f',value},
      {type:'completion',finalText:JSON.stringify(row)}
    ],'design'),/research/)
  }
})
