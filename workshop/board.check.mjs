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
test('no research result from a failed tool run',async()=>{
  assert.ok(worker.run)
  const team=board({backend:local({memory:true})})
  await assert.rejects(worker.run(input,{team,credits:async()=>{},execute:async()=>{throw Error('offline')}}),/offline/)
  assert.equal((await team.tasks.list({state:'all'})).tasks[0].message.task.state,'blocked')
})
test('a citation with no matching fetch is rejected',()=>{
  assert.ok(worker.parse)
  const completion={type:'completion',finalText:JSON.stringify(data.regulation)}
  assert.throws(()=>worker.parse([completion],'regulation'),/research/)
})
test('six separate web probes require both successful tools and a fetched citation',async()=>{
  assert.ok(worker.probe)
  const team=board({backend:local({memory:true})})
  const result=await worker.probe({team,credits:async()=>{},execute:async()=>data.regulation})
  assert.deepEqual(Object.keys(result).sort(),['frost','holly','noel','penny','permit-claus','tinker'])
  assert.equal((await team.tasks.list({state:'all'})).tasks.length,6)
})
test('a search result alone cannot authorize a different citation',()=>{
  const events=[{type:'tool_call',toolName:'WebSearch',toolId:'1'},{type:'tool_result',toolId:'1'},
    {type:'tool_call',toolName:'FetchUrl',toolId:'2',parameters:{url:source.url}},{type:'tool_result',toolId:'2'},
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
  const trace=(url,id)=>[{type:'tool_call',toolId:id,toolName:'FetchUrl',parameters:{url}},{type:'tool_result',toolId:id}]
  const rate={...source,url:'https://feecalculator.sfplanning.org/'}
  const facts={findings:{finance:{...data.regulation,prices:[{rate}]}}}
  const events=[{type:'tool_call',toolName:'WebSearch',toolId:'s'},{type:'tool_result',toolId:'s'},...trace(source.url,'a')]
  const end={type:'completion',finalText:JSON.stringify({...data.audit,approved:['finance']})}
  assert.throws(()=>worker.parse([...events,end],'audit',facts),/research trace/)
  assert.equal(worker.parse([...events,...trace(rate.url,'b'),end],'audit',facts).decision,'PASS')
})

test('reject failed HTTP fetches, impossible dates and citations copied from unrelated tool parameters',()=>{
  const check=(citation,result={},parameters={url:citation.url})=>worker.parse([
    {type:'tool_call',toolName:'WebSearch',toolId:'1'},{type:'tool_result',toolId:'1'},
    {type:'tool_call',toolName:'FetchUrl',toolId:'2',parameters},{type:'tool_result',toolId:'2',...result},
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
