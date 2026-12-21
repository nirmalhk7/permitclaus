import RearYardComparison from '../RearYardComparison'
import { measuredExample, unresolvedOverlayExample } from '../fixtures.mjs'
import { verifyRearYardDepth } from '../verify'

export const metadata = { title: 'Rear-yard example · Permit Claus', robots: { index: false } }

export default async function RearYardExample({ searchParams }) {
  const params = await searchParams
  const reviewCase = params.case === 'overlay' ? unresolvedOverlayExample : measuredExample
  return <main style={{ maxWidth: 900, margin: '28px auto', padding: '0 12px' }}>
    <p><a href="/">Permit Claus</a></p>
    <h1 style={{ fontSize: 'clamp(28px, 6vw, 52px)', marginBottom: 20 }}>Rear addition example</h1>
    <RearYardComparison reviewCase={reviewCase} verifyDepth={verifyRearYardDepth} />
  </main>
}
