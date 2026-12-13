# Permit Claus

Permit Claus helps San Francisco homeowners and architects inspect a lot before paying for drawings. Keep the first interaction simple. A user enters an SF address, opens the right parcel and shares the exact map view.

## Sleigh the Backlog · San Francisco · December 13, 2026

**Use all Vercel and Factory tools needed to compete for first place overall and win both challenges, Best use of Vercel Board and Best use of Factory Primitives.** Give each platform real work in the same repeatable workflow. For every integration, identify the input, what it changed, how someone can check it and where the judges can see that evidence.

Read the [event deck](https://sleigh-backlog-deck.vercel.app/), [builder guide](https://sleigh-backlog-deck.vercel.app/guide.html) and [official rules](https://community.vercel.com/hackathons/sleigh-the-backlog/rules). The [Notion plan](https://app.notion.com/p/435f099acf3d81a79939ca7eaea0f28e) describes our proposed implementation. Follow the organizers for eligibility and submission requirements.

### What to demonstrate

The brief asks for a recurring task, a useful output and a way to verify it. Show a second input and where a person takes over. Judges score three criteria equally, up to 10 points each. Ties favor usefulness, then impact, then a follow-up demo.

| Criterion | Evidence to put on screen |
| --- | --- |
| Usefulness | Start with a real homeowner question. Open the lot, trace a claim to its public source and show what the homeowner can decide next. |
| Creativity | Show how changing a proposal changes the geometry and the explanation. Make the constraint and the proposed repair visible together. |
| Impact | Compare the same task before and after. Record elapsed time, an error caught or a decision the user can now make. Report only observed results. |

### Challenge evidence

- **Best use of Vercel Board** — Keep one original thread per parcel request. Trace the brief through a real task claim or handoff, the produced artifact and an independent check. Show how the owner can inspect the thread and identify anything still open.
- **Best use of Factory Primitives** — Give a Factory Droid or Workstream a consequential task, such as revising a footprint after a failed check. Save the input, its decision, the actual output and the check against the same revision. Explain why the result passed or went to a human.
- Use the Vercel plugin, MCP or CLI to inspect deployments and logs. Use eve for orchestration, Sandbox for isolated verification, and Factory SDK, Exec, Skills or QA where they advance the demo. If SDK access is unavailable, run a real Droid session and preserve its output. Never simulate claims, tool runs or verification.
- Keep the project free to run. Confirm access, credits and budgets before metered work. AI Gateway access and Factory SDK access are separate. Use the credited team and verify Gateway requests in its logs. Ask before incurring charges or starting a paid plan.

## Product boundaries

The shipped baseline is address search, lot visualization and shareable Aerial, Streets and 3D views. Verify the current code before claiming more. Board coordination, Factory-driven proposal repair and Lean verification are goals until demonstrated end to end.

For the planned feasibility demo, use one sourced parcel and two competing designs. Check a rejected proposal, identify the limiting rule, repair the design and independently check the revision. Keep dimensions in integer inches and distinguish footprint from floor area. Bind checks to parcel, inputs, rule versions and design revision. Keep the checker independent of the agent proposing the design.

One failed design does not prove every design impossible. Require an upper bound for that claim. Send missing measurements, disputed rules and timeouts to human review. Label illustrative setbacks and approximate geometry. Only the city can approve a permit.

## Regressions to prevent

- Validate location in `app/api/search/route.js` for suggestions, submissions and shared links. Never discard everything after a comma. `400 Van Ness Ave, Oakland` must return no match. Preserve SF aliases, unit numbers in input, ZIP+4, apostrophes and numbered streets. Search the city index at the base-address level.
- Keep `app/api/search/addresses.json.gz` in the deployment. DataSF can time out. Preserve source and snapshot date when refreshing it. Missing boundaries get a labeled address point. Never invent a lot. Identify the 2010 building model and approximate heights.
- Preserve `address`, `id` and `view` in successful result URLs. Duplicate street addresses exist. Revalidate links against the index. Test refresh, Back and Forward, including switching views without remounting the same map. Ignore stale responses.
- Keep the Permit Claus wordmark, compact search and readable mobile controls. Check 320px and desktop layouts, keyboard selection and reduced motion. Verify the actual lot overlay separately from Leaflet icons and point markers.

## Verification and release

Keep changes local by default. Deploy to Vercel, including previews, only when the user explicitly requests deployment for the current work.

1. Follow the global TDD instructions. Reproduce a behavior change with a failing test first. Record the failure, implement the fix and rerun the affected checks.
2. Run `npm ci` on a clean checkout and `npm run build`. Serve that build with `npm start -- --hostname 127.0.0.1 --port 3200`. Run `npm test -- --fully-parallel --workers=2` in another terminal. The Playwright suite uses Chrome and targets localhost. Stop the old server before rebuilding.
3. Smoke-test [400 Van Ness Ave in 3D](https://permit-claus.vercel.app/?address=400+Van+Ness+Ave&id=454341&view=3d). Confirm lot `0787001`, visible surrounding buildings and rotation. Check Aerial and Streets, then try the Oakland counterexample. Investigate timeouts and report retries.
4. For authorized releases, verify the Vercel team `nirmal-khedkars-projects`, project `parcel-sf` and [public domain](https://permit-claus.vercel.app/). Check the deployed revision or uploaded files. A Git push alone does not prove production changed. Repeat the checks signed out against the live URL. Keep credentials, private data and generated build artifacts out of Git and recordings.

## Submission checklist

- Each builder joins the Community hackathon. One person submits one project for the full team of 1–4 by **5:45 PM Pacific on December 13, 2026**. Obtain explicit authorization before posting, uploading a video or submitting.
- Give the project name, roster, intended user, work completed that day, each platform's contribution, verification method, deployment link, sample input, steps and expected result.
- Include a **Public or Unlisted YouTube walkthrough of at most three minutes** in project links. Show the task in the first 15 seconds, the workflow by 1:00 and its check by 1:30. Reserve time for the harder case and both challenge demonstrations.
- In the description, include **each exact challenge name and its own timestamp** from the final video. Check both links signed out. Save the submission confirmation, keep the primary contact reachable and have a teammate ready for judging.
