import assert from 'node:assert/strict'
import {test} from 'node:test'
import {reconcileEvidence, evaluateFinding} from './app/evidence/reconcile.mjs'

const date = '2026-12-21T12:00:00Z'
const layer = values => ({status:'matched', values, sourceDate:date, retrievedAt:date, scope:'parcel intersection'})
const report = (overrides = {}, revision = 'first', prior = null) => reconcileEvidence({
  parcelId:'test-parcel', revision, asOf:date, sources:{
    parcel:{...layer(['RH-1']), scope:'parcel boundary'},
    zoning:layer(['RH-1']), height:layer(['40-X']),
    special:{...layer([]), status:'no-matches'},
    rule:{...layer(['Section 1']), scope:'proposed work', effectiveVersion:{version:'v1', effectiveDate:'2026-01-01'}},
    ...overrides
  }, prior
})

test('keeps separate conflicts and unaffected findings', () => {
  const evidence = report({
    zoning:layer(['RH-2']),
    height:{...layer(['40//40-R-4']), scope:'centroid'},
    special:{...layer([]), status:'timeout', sourceDate:'2025-01-01'},
    rule:{...layer(['Section 1']), status:'archive'}
  })
  for (const code of ['zoning-mismatch','compound-height','centroid-only','source-timeout','stale-source','archive-rule'])
    assert.ok(evidence.questions.some(question => question.code === code), code)
  assert.equal(evaluateFinding(evidence, {dependsOn:['parcel']}).status, 'preliminary')
  assert.equal(evaluateFinding(evidence, {dependsOn:['zoning']}).status, 'review-required')
  assert.equal(report().sources.special.status, 'no-matches')
})

test('rule change keeps prior evidence and inhibits only dependent findings', () => {
  const prior = report()
  const next = report({rule:{...prior.sources.rule, effectiveVersion:{version:'v2',effectiveDate:'2026-12-20'}}}, 'second', prior)
  assert.equal(next.previous.revision, 'first')
  assert.equal(next.previous.sources.rule.effectiveVersion.version, 'v1')
  assert.equal(evaluateFinding(next, {dependsOn:['height']}).status, 'preliminary')
  assert.equal(evaluateFinding(next, {dependsOn:['rule']}).status, 'review-required')
  assert.ok(next.questions.some(question => question.code === 'rule-version-changed'))
})

const {fixtureEvidence, captureDate} = await import('./fixtures/parcel-evidence/load.mjs')

test('public polygon fixtures retain both overlays, the compound label and out-of-scope districts', async () => {
  const [goettingen, edna, brannan, cityHall] = await Promise.all(
    ['6052001B','3141007','3787033','0787001'].map(id => fixtureEvidence(id))
  )
  assert.equal(goettingen.sources.zoning.scope, 'parcel intersection')
  assert.deepEqual(goettingen.sources.zoning.values, ['RH-1'])
  assert.deepEqual(goettingen.sources.height.values, ['40-X'])
  assert.deepEqual(goettingen.sources.special.values, [
    'Priority Equity Geographies SUD','Within 1/4 Mile of an Existing Fringe Financial Service'
  ])
  assert.deepEqual(edna.sources.height.values, ['40//40-R-4'])
  assert.deepEqual(edna.sources.special.values, ['Family and Senior Housing Opportunity SUD'])
  assert.equal(evaluateFinding(edna, {dependsOn:['height']}).status, 'review-required')
  assert.deepEqual(brannan.sources.zoning.values, ['CMUO'])
  assert.deepEqual(cityHall.sources.zoning.values, ['P'])
  for (const evidence of [brannan, cityHall]) {
    assert.equal(evaluateFinding(evidence, {dependsOn:['rule'], residential:true}).status, 'outside-pilot')
    assert.equal(evaluateFinding(evidence, {dependsOn:['parcel']}).status, 'preliminary')
  }
  assert.notEqual(goettingen.sources.special.sourceDate, captureDate)
  assert.equal(goettingen.sources.special.effectiveVersion, undefined)
})

test('failed and empty queries differ and localizes injected gaps', async () => {
  const variants = {mismatch:'zoning-mismatch', centroid:'centroid-only', stale:'stale-source', timeout:'source-timeout'}
  for (const [variant, code] of Object.entries(variants)) {
    const evidence = await fixtureEvidence('6052001B', {variant})
    assert.ok(evidence.questions.some(question => question.open && question.code === code), variant)
    if (variant === 'timeout') {
      assert.equal(evidence.sources.special.status, 'timeout')
      assert.equal(evidence.sources.special.retrievedAt, null)
    }
  }
  const zero = await fixtureEvidence('6052001B', {variant:'zero'})
  assert.equal(zero.sources.special.status, 'no-matches')
  assert.equal(evaluateFinding(zero, {dependsOn:['special']}).status, 'preliminary')
  const missing = await fixtureEvidence('6052001B', {lookup:async () => null})
  assert.ok(missing.questions.some(q => q.source === 'parcel' && q.code === 'no-matches' && q.open))
  assert.equal(evaluateFinding(missing, {dependsOn:['parcel','zoning'], residential:true}).status, 'review-required')
})

test('review dispositions require eligible evidence, rationale and expiry', () => {
  const inputs = {
    parcelId:'test-parcel', revision:'first', asOf:date, sources:{
      ...report().sources, special:layer(['An overlay']), zoning:layer(['RH-2'])
    }
  }
  const initial = reconcileEvidence(inputs)
  const [overlay, mismatch] = ['overlay-relevance','zoning-mismatch']
    .map(code => initial.questions.find(q => q.code === code))
  const action = {evidenceKey:overlay.evidenceKey, outcome:'reviewed', reviewerRole:'Project architect',
    rationale:'Synthetic scenario and controlling text reviewed', reviewedAt:'2026-12-21T11:00:00Z', expiresAt:'2026-12-22'}
  const checked = actions => reconcileEvidence({...inputs, dispositions:actions})
  const status = actions => evaluateFinding(checked(actions), {dependsOn:['special']}).status
  assert.equal(status([action]), 'preliminary')
  assert.equal(status([{...action, rationale:' '}]), 'review-required')
  assert.equal(status([{...action, expiresAt:'2026-12-21'}]), 'review-required')
  assert.equal(status([{...action, evidenceKey:'other parcel'}]), 'review-required')
  assert.equal(status([action, {...action, outcome:'refer-to-planning', reviewedAt:'2026-12-21T11:30:00Z'}]), 'review-required')
  assert.equal(evaluateFinding(checked([{...action, evidenceKey:mismatch.evidenceKey}]),
    {dependsOn:['zoning']}).status, 'review-required')
})

test('holds a changed rule open through later revisions and keeps city approval out of the contract', () => {
  const prior = report()
  const rule = {...prior.sources.rule, effectiveVersion:{version:'v2', effectiveDate:'2026-12-20'}}
  const next = report({rule}, 'second', prior)
  const later = report({rule}, 'third', next)
  assert.equal(later.ruleChange.previousRevision, 'first')
  assert.equal(later.previous.previous.sources.rule.effectiveVersion.version,'v1')
  assert.equal(evaluateFinding(later, {dependsOn:['rule']}).status, 'review-required')
  assert.equal(evaluateFinding(later, {dependsOn:['height']}).status, 'preliminary')
  assert.equal(evaluateFinding(report({rule:{...rule, effectiveVersion:undefined}}), {dependsOn:['rule']}).status, 'review-required')
  assert.throws(() => reconcileEvidence({parcelId:'other-parcel', revision:'another', asOf:date,
    sources:next.sources, prior:next}), /same parcel/)
})
