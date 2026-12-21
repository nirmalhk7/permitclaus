'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { assessRearYard, compareVerification, maxMeasuredIn } from './geometry.mjs'
import styles from './RearYardComparison.module.css'

/** @typedef {import('./geometry.mjs').RearYardCase} RearYardCase */
/** @typedef {import('./geometry.mjs').RearYardAssessment} RearYardAssessment */
/** @typedef {import('./geometry.mjs').DepthVerifier} DepthVerifier */
/** @typedef {import('./geometry.mjs').DepthReceipt} DepthReceipt */

const checkTimeoutMs = 4000

/** @param {RearYardAssessment | null} geometry @param {DepthVerifier} verifyDepth */
function useDepthReceipt(geometry, verifyDepth) {
  const [checked, setChecked] = useState(/** @type {{geometry: RearYardAssessment, verifyDepth: DepthVerifier, receipt: DepthReceipt | null} | null} */ (null))

  useEffect(() => {
    if (geometry?.status !== 'ready') return
    let current = true
    function finish(receipt) {
      if (!current) return
      current = false
      clearTimeout(timer)
      setChecked({ geometry, verifyDepth, receipt })
    }
    const timer = setTimeout(() => finish(null), checkTimeoutMs)
    Promise.resolve().then(() => verifyDepth(geometry.request)).then(finish, () => finish(null))
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [geometry, verifyDepth])

  if (geometry?.status !== 'ready' || checked?.geometry !== geometry || checked.verifyDepth !== verifyDepth) return 'pending'
  return compareVerification(geometry, checked.receipt) ?? 'review'
}

/** @param {number} area */
function footprintArea(area) {
  return area % 144 === 0 ? `${area / 144} sq ft` : `${area} sq in`
}

function Outcome({ name, geometry, verdict }) {
  const heading = useId()
  return <section className={styles.outcome} aria-labelledby={heading}>
    <h3 id={heading}>{name}</h3>
    {geometry.status === 'invalid-proposal' && <p role="status">{geometry.reason}</p>}
    {geometry.status === 'ready' && <>
      <p className={styles.summary}>
        {geometry.request.proposedDepthIn} in requested · {geometry.availableIn} in available
      </p>
      <p>{footprintArea(geometry.footprintSqIn)} footprint · Floor area requires a separate calculation</p>
      <p role="status" className={styles[verdict]}>
        {verdict === 'pending' && 'Checking depth arithmetic…'}
        {verdict === 'review' && 'Professional review required. The independent depth check did not confirm this revision.'}
        {verdict === 'depth-met' && 'Depth condition met only'}
        {verdict === 'overlap' && `${geometry.overlapIn} in of overlap with the reviewed yard`}
      </p>
    </>}
  </section>
}

function Rect({ rect, layer, className }) {
  if (!rect) return null
  return <rect x={rect.minX} y={rect.minY} width={rect.maxX - rect.minX} height={rect.maxY - rect.minY}
    data-layer={layer} className={className} vectorEffect="non-scaling-stroke" />
}

function Plan({ reference, original, alternative, originalVerdict, alternativeVerdict }) {
  const title = useId()
  const description = useId()
  const { lot, house, otherStructures, requiredYard, remainingStrip } = reference
  const width = lot.maxX - lot.minX
  const depth = lot.maxY - lot.minY
  const margin = Math.max(width, depth) * 0.02

  return <figure className={styles.plan}>
    <p className={styles.edge}>Reviewed front edge</p>
    <svg role="img" aria-labelledby={title} aria-describedby={description}
      viewBox={`${lot.minX - margin} ${lot.minY - margin} ${width + 2 * margin} ${depth + 2 * margin}`}>
      <title id={title}>Reviewed rear-yard plan</title>
      <desc id={description}>The original and alternative footprints extend from the back of the house toward the
        rear edge. The measured strip ends at the reviewed yard line. The proposal cards give the depth comparisons.</desc>
      <Rect rect={lot} layer="parcel" className={styles.lot} />
      <Rect rect={requiredYard} layer="required-yard" className={styles.yard} />
      <Rect rect={remainingStrip} layer="remaining-strip" className={styles.remaining} />
      <Rect rect={house} layer="house" className={styles.house} />
      {otherStructures.map((rect, index) => <Rect key={index} rect={rect} layer="other-structure" className={styles.house} />)}
      {originalVerdict === 'overlap' &&
        <Rect rect={original.overlap} layer="original-overlap" className={styles.originalOverlap} />}
      {alternativeVerdict === 'overlap' &&
        <Rect rect={alternative.overlap} layer="alternative-overlap" className={styles.alternativeOverlap} />}
      <Rect rect={original?.footprint} layer="original" className={styles.original} />
      <Rect rect={alternative?.footprint} layer="alternative" className={styles.alternative} />
    </svg>
    <p className={styles.edge}>Reviewed rear edge</p>
    <figcaption>
      <ul className={styles.legend}>
        <li><span className={styles.house} /> Existing structures</li>
        <li><span className={styles.yard} /> Reviewed rear yard</li>
        {remainingStrip && <li><span className={styles.remaining} /> {reference.availableIn} in to the yard line</li>}
        {original && <li><span className={styles.original} /> Original footprint</li>}
        {alternative && <li><span className={styles.alternative} /> Alternative footprint</li>}
        {originalVerdict === 'overlap' &&
          <li><span className={styles.originalOverlap} /> Original overlap · {original.overlapIn} in</li>}
        {alternativeVerdict === 'overlap' &&
          <li><span className={styles.alternativeOverlap} /> Alternative overlap · {alternative.overlapIn} in</li>}
      </ul>
    </figcaption>
  </figure>
}

function Comparison({ reviewCase, verifyDepth }) {
  const heading = useId()
  const depthLabel = useId()
  const [alternative, setAlternative] = useState(null)
  const originalResult = useMemo(() => assessRearYard(reviewCase, reviewCase.original), [reviewCase])
  const alternativeResult = useMemo(() => alternative && assessRearYard(reviewCase, alternative), [reviewCase, alternative])
  const originalVerdict = useDepthReceipt(originalResult, verifyDepth)
  const alternativeVerdict = useDepthReceipt(alternativeResult, verifyDepth)
  const withheld = originalResult.status === 'withheld'
  const rule = reviewCase.rule
  const originalPlan = originalResult.status === 'ready' ? originalResult : null
  const alternativePlan = alternativeResult?.status === 'ready' ? alternativeResult : null
  const reference = originalPlan ?? alternativePlan

  function compareDepth(event) {
    event.preventDefault()
    const depthIn = Number(new FormData(event.currentTarget).get('depthIn'))
    if (!Number.isSafeInteger(depthIn) || depthIn < 1 || depthIn > maxMeasuredIn) return
    setAlternative(previous => {
      const sequence = (previous?.sequence ?? 0) + 1
      return { ...reviewCase.original, depthIn, sequence, revision: `${reviewCase.original.revision}/alternative/${sequence}` }
    })
  }

  return <section className={styles.panel} aria-labelledby={heading}>
    <header>
      <h2 id={heading}>Rear-yard comparison</h2>
      <p className={styles.intro}>Partial constraint check · {reviewCase.parcelId}</p>
      {reviewCase.kind === 'synthetic' && <p className={styles.example}>Synthetic example. Measurements and rule version are test inputs.</p>}
    </header>
    {withheld ? <div className={styles.withheld}>
      <h3>Professional review required</h3>
      <ul>{originalResult.missing.map(item => <li key={item}>{item}</li>)}</ul>
    </div> : <div className={styles.comparison}>
      {reference && <Plan reference={reference} original={originalPlan} alternative={alternativePlan}
        originalVerdict={originalVerdict} alternativeVerdict={alternativeVerdict} />}
      <div className={styles.results}>
        <Outcome name="Original proposal" geometry={originalResult} verdict={originalVerdict} />
        <form className={styles.form} onSubmit={compareDepth}>
          <label htmlFor={depthLabel}>Alternative depth (inches)</label>
          <div>
            <input id={depthLabel} name="depthIn" type="number" inputMode="numeric" min="1"
              max={maxMeasuredIn} step="1" required defaultValue={reviewCase.original?.depthIn} />
            <button type="submit">Compare depth</button>
          </div>
        </form>
        {alternativeResult && <Outcome name="Depth alternative" geometry={alternativeResult} verdict={alternativeVerdict} />}
        {originalVerdict === 'overlap' && <p>Try a shorter addition or compare an interior conversion with your architect.</p>}
      </div>
    </div>}
    <div className={styles.evidence}>
      {!withheld && rule && <details open>
        <summary>Measurements and reviewed source</summary>
        <p><a href={rule.sourceUrl}>{rule.sourceLabel}</a> · {rule.version} · Effective {rule.effectiveDate}</p>
        <p>{rule.controllingText}</p>
        <p>{rule.requiredYardIn} in from the rear lot line. {rule.rationale}</p>
        <p>Reviewer {rule.reviewer} · Measurement reference {reviewCase.site.measurementRef}</p>
        <p>Orientation reference {reviewCase.site.orientation?.evidenceRef} · Overlay disposition {reviewCase.overlays?.evidenceRef}</p>
      </details>}
      <p><strong>Still to check</strong> Side and front setbacks, height and bulk, lot coverage, site-specific
        restrictions, structural and building-code requirements, and permit eligibility.</p>
      <p><strong>Next reviewer</strong> {reviewCase.nextReviewer || 'Project architect or qualified planning reviewer'}.</p>
      <p><a href="https://sfplanninggis.org/pim/">SF Property Information Map</a></p>
    </div>
  </section>
}

/** @param {{reviewCase: RearYardCase, verifyDepth: DepthVerifier}} props */
export default function RearYardComparison({ reviewCase, verifyDepth }) {
  return <Comparison key={JSON.stringify([reviewCase.parcelId, reviewCase.evidenceRevision, reviewCase.original?.revision])}
    reviewCase={reviewCase} verifyDepth={verifyDepth} />
}
