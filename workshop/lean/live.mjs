// Opt-in metered check. Use only with verified Sandbox and Gateway credits.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {board} from '@vercel/board'
import {local} from '@vercel/board/backend-local'
import {run,execute,gatewayRoute} from '../lib/run.mjs'
import {checkBalance} from '../../app/workshop/flow.mjs'

assert.equal(process.env.PERMIT_CREDITS_VERIFIED,'yes')
assert.ok(gatewayRoute(process.env.PERMIT_GATEWAY_MODEL))
const parcel='3787033'
const url='https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-67565'
const source={url,date:new Date().toISOString().slice(0,10),evidence:'Section 830 CMUO heading only. Measurements are illustrative inputs, not code requirements.'}
const rule={...source,version:'illustrative-brief-v1'}
const initial={name:'Rear A',depthIn:121,areaSqFt:121}
let calls=0
function credits(){
  checkBalance(Number(process.env.PERMIT_TEST_BALANCE),++calls)
  assert.ok(calls<=8)
}
const team=board({backend:local({memory:true})})
const input={requestId:randomUUID(),conversation:randomUUID(),facts:{parcel,zoningCode:'CMUO'},
  message:'Illustrative design exercise only. Check Rear A against a client depth cap of 120 inches. Width is 144 inches, one rectangular floor. The cap is from the test brief, NOT zoning. If over, trim just the excess, keep the name and width, and recompute floor area. Use SF Planning Code section 830 solely to confirm the CMUO heading, never as the source of dimensions. Do not assess legal feasibility.',history:[]}
const checks=[]
const result=await run(input,{team,credits,execute:async(stage,data)=>{
  // Supply a fixed rejected input and routing. Only Factory may produce the repair.
  if(stage==='intake')return {roles:['regulation','design']}
  if(stage==='regulation')return {text:'CMUO. Illustrative client brief v1 sets 120 inches solely for the exercise.',availableIn:120,rule,sources:[source]}
  if(stage==='design'&&!data.revision)return {text:'Initial test rectangle, single floor 144 by 121 inches.',options:[initial],sources:[source]}
  if(stage==='synthesis')return {order:['design','regulation']}
  if(stage==='audit'){
    const check=data.calculations[0].lean
    checks.push(check)
    console.log('Sandbox',JSON.stringify(check))
    if(data.revision===0){
      assert.equal(check.status,'CONFLICT')
      assert.equal(check.depthIn,121)
    }else{
      assert.equal(check.status,'PASS')
      assert.equal(check.depthIn,120)
      assert.equal(check.areaSqFt,120)
    }
    assert.equal(check.name,'Rear A')
    assert.equal(check.ruleVersion,rule.version)
    assert.equal(check.revision,data.revision)
  }
  assert.ok((stage==='design'&&data.revision===1)||(stage==='audit'&&data.revision<=1))
  console.log('Factory',stage,data.revision)
  const value=await execute(stage,data)
  console.log(JSON.stringify({options:value.options,decision:value.decision,issues:value.issues,urls:value.sources?.map(r=>r.url)}))
  if(stage==='audit'&&data.revision===0){
    assert.equal(value.decision,'REVISE')
    assert.deepEqual(value.revise,['design'])
  }
  return value
}})
console.log('Review',result.audit,result.issues)
assert.deepEqual(checks.map(r=>r.status),['CONFLICT','PASS'])
assert.equal(result.audit,'PASS')
