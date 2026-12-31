import {evaluateFinding} from './reconcile.mjs'
import {mappedCitationLabel, mappedZoningCitations} from './mapped-citations.mjs'
import styles from './evidence.module.css'

const findings = [
  ['Parcel record', 'parcel'],
  ['Mapped zoning districts', 'zoning'],
  ['Mapped height and bulk districts', 'height'],
  ['Mapped special-use districts', 'special'],
  ['Controlling rule', 'rule']
]
const statuses = {
  matched:'Records returned',
  'no-matches':'Query returned zero matches',
  timeout:'Request timed out',
  unavailable:'Source unavailable',
  archive:'Archive reference'
}

function Source({source,kind}) {
  const citations = kind === 'zoning' ? mappedZoningCitations(source) : []
  return <>
    <p>{statuses[source.status]}{source.values.length > 0 && ' · '+source.values.join(' · ')}</p>
    <dl>
      <dt>Source</dt><dd><a href={source.url}>{source.datasetOrSection}</a></dd>
      <dt>Source date</dt><dd>{source.sourceDate ?? 'Unknown'}{source.sourceDateBasis && ' ('+source.sourceDateBasis+')'}</dd>
      <dt>Retrieved</dt><dd>{source.retrievedAt ?? 'No successful retrieval'}</dd>
      <dt>Effective version</dt><dd>{source.effectiveVersion
        ? source.effectiveVersion.version+' · '+source.effectiveVersion.effectiveDate : 'Unverified'}</dd>
      <dt>Spatial scope</dt><dd>{source.scope}</dd>
      <dt>Revision</dt><dd>{source.revision}</dd>
    </dl>
    {citations.length > 0 && <>
      <p>Mapped zoning citations for review.</p>
      <ul>{citations.map((reference, index) =>
        <li key={index}><a href={reference.url}>{mappedCitationLabel(reference)}</a></li>)}</ul>
    </>}
  </>
}

function ReviewQuestion({question, onReview, sessionOnly}) {
  return <li>
    <p><strong>{question.open ? 'Open question' : 'Professionally reviewed'}</strong> · {question.text}</p>
    {question.disposition && <p>{question.disposition.reviewerRole} · {question.disposition.rationale}
      {' · Expires '+question.disposition.expiresAt}</p>}
    {question.reviewable && <details>
      <summary>{sessionOnly ? 'Record review for this session' : 'Record professional disposition'}</summary>
      <form className={styles.review} onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        onReview({
          evidenceKey:question.evidenceKey, outcome:form.get('outcome'), reviewerRole:form.get('reviewerRole').trim(),
          rationale:form.get('rationale').trim(), reviewedAt:new Date().toISOString(),
          expiresAt:new Date(form.get('expiresAt')).toISOString()
        })
      }}>
        <label>Disposition <select name="outcome">
          <option value="refer-to-planning">Refer to Planning</option>
          <option value="reviewed">Reviewed for this scope</option>
        </select></label>
        <label>Reviewer role <input name="reviewerRole" required maxLength={100} pattern=".*\S.*"/></label>
        <label>Rationale and supporting provision <textarea name="rationale" required maxLength={1000}/></label>
        <label>Expires <input name="expiresAt" type="date" required min={new Date(Date.now()+86_400_000).toISOString().slice(0,10)}/></label>
        <button type="submit">Record review</button>
      </form>
    </details>}
  </li>
}

export default function ReviewFindings({address,report,onReview,sessionOnly = false}) {
  let prior = report.previous
  while (prior && prior.revision !== report.ruleChange?.previousRevision) prior = prior.previous
  return <section aria-label="Evidence review">
      <h2>{address} · {report.parcelId}</h2>
      <p>Preliminary evidence for professional review. Contact San Francisco Planning for formal determinations and permit approval.</p>
      {report.pilot === 'outside-pilot' && <p><strong>Outside the residential pilot.</strong> Refer the project to Planning.</p>}
      {report.ruleChange && <p>Rule version changed from {report.ruleChange.before.version} to {report.ruleChange.after.version}.
        {' '}Prior evidence is retained at revision {report.ruleChange.previousRevision}.</p>}
      {findings.map(([label, source]) => {
        const finding = evaluateFinding(report, {dependsOn:[source]})
        const questions = report.questions.filter(q => q.source === source)
        return <section key={source} className={styles.finding} aria-label={label}>
          <h3>{label}</h3>
          <p><strong>{finding.status === 'review-required' ? 'Review required' : 'Preliminary evidence'}</strong></p>
          {finding.sources.map(record => <Source key={record.datasetOrSection} source={record} kind={source}/>)}
          {source === 'rule' && prior?.sources.rule && <details>
            <summary>Prior controlling rule · revision {prior.revision}</summary>
            <Source source={prior.sources.rule}/>
          </details>}
          {questions.length > 0 && <ul>{questions.map(question =>
            <ReviewQuestion key={question.code} question={question} onReview={onReview} sessionOnly={sessionOnly}/>
          )}</ul>}
        </section>
      })}
    </section>
}
