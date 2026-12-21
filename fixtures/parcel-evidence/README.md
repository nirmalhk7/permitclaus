# Parcel evidence review

Open `/evidence` on a local app build and choose an SF address. The route uses the existing EAS address index and parcel and district lookups. It makes no chat, model, billing or filing requests.

## Project integration

After selecting and verifying the address in the project workflow, request `GET /api/evidence?address=<selected address>&id=<selected EAS ID>&revision=<project revision>`. A 400 means the address and ID failed validation. A 200 can carry parcel or layer failures. Render each source's status, scope, evidence revision, URL, dataset or section, source date basis, retrieval time and verified effective version. Keep the record available even if work goes outside the pilot.

Use `loadParcelEvidence({parcelId, revision, rule, prior, dispositions})` from `app/evidence/load.mjs` on the server when verified, project-specific rule or previous review data is available. On the client, use `reconcileEvidence({parcelId, revision, asOf, sources, prior, dispositions})` to apply a scoped update to a frozen set of sources. The corresponding `.d.mts` files expose the inputs and results. Preserve each report in the existing project revision store. Supply `prior` and dispositions from that project only. The standalone page keeps reviewer records in memory for the current parcel selection.

For each finding, call `evaluateFinding(report, {dependsOn: ['parcel', 'zoning', 'special', 'rule'], residential: true})` with its actual dependencies. Include `rule` for work that depends on a controlling provision and `height` for height-dependent findings. An open question stops dependent findings. Route `outside-pilot` to Planning and keep the source observations visible. `preliminary` describes screening evidence. The result never grants permit approval.

Persist the reviewer role, rationale, review and expiry dates, and exact question `evidenceKey`. An overlay relevance review and a rule-version review can satisfy their specific questions within scope until expiry. A referral stays open. Retrieval, zoning and geometry problems stay open until evidence changes. The report retains the superseded record and exposes `ruleChange` for reopening affected decisions. Supply `rule.effectiveVersion` only after checking the controlling text and its effective date against a primary source.

## Fixture provenance

The JSON contains the public DataSF building-lot polygons and minimal intersecting layer fields captured on December 21, 2026 UTC. The capture records the retrieval time and the DataSF dataset metadata `rowsUpdatedAt`. The product asks for source review after 180 days, based on the parcel record date or dataset row update stamp when available. This is a product threshold. A dataset date describes the publication as a whole. Polygon intersection can include an edge touch and requires a relevance check. Source and retrieval timestamps confer no effective version.

- Parcel geometry and record zoning code. [DataSF parcels](https://data.sf.gov/d/acdm-wktn)
- District label, code section and reference URL where supplied. [DataSF zoning districts](https://data.sf.gov/d/3i4a-hu95)
- Height and bulk district label. [DataSF height and bulk districts](https://data.sf.gov/d/h9wh-cg3m)
- Special-use district name and reference URL where supplied. [DataSF special-use districts](https://data.sf.gov/d/rxfc-8aap)
- Current parcel zoning and formal determination resources. [SF Planning zoning](https://sfplanning.org/zoning)

The offline tests run the chosen parcel polygon through the production loader with frozen layer responses. They verify address selection against the shipped index and block requests to external sites and model endpoints. The mismatch, centroid fallback, stale date, archive, empty layer, timeout, review and changed versions are synthetic. The fixtures establish observed intersections at capture time. Parcel changes, effective legislation and project applicability require fresh review.

Run `node --test evidence.check.mjs`. With a local production build running on port 3200, run `npm test -- evidence.spec.js`. The browser suite can use `PERMIT_EVIDENCE_ORIGIN` for a different port and `PERMIT_EVIDENCE_CHROMIUM` for a local Chromium binary.
