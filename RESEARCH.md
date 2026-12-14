# Parcel research handoff

This is the first step of the [Permit Claus plan](https://app.notion.com/p/435f099acf3d81a79939ca7eaea0f28e). A researcher identifies one question that needs a surveyor or SF Planning. The script checks the returned evidence against the city record. A human still reviews the question. This does not test whether a design fits.

## Chat with PermitClaus locally

The chat uses the local eve workshop. The original research CLI below remains a separate, single-question workflow. Node 24 is required for the workshop.

The default checkout makes no Board posts or model calls. The greeting, maps, parcel lookup, and fallback question chips work without credentials. Only enable the Workshop after obtaining permission for private Board posts and confirming available credits and budgets. Tapping a question chip submits it immediately.

1. Install with `npm ci` and `npm ci --prefix workshop`. Run `npm run build` and `npm run build --prefix workshop`. The latter builds the [pinned Lean executable](workshop/lean/README.md) and fetches model metadata.
2. Verify the Vercel login for `nirmal-khedkars-projects`. In the General board, use a private `permit/workshop` channel with an explicit deny for everyone at `permit/workshop/` and access only for intended reviewers. Check grants and disable mirrors. The worker needs permission to read grants. It does not create channels or change grants.
3. Confirm Factory sign-in, the exact Factory custom Gateway model ID, Gateway team and Sandbox access. The Factory model registry on this machine returned `custom:vercel-ai-gateway-account/claude-haiku-4-5-20251001` for the connected Haiku 4.5 account. Check the registry even if customModels is empty. Verify Factory and Gateway coverage independently, including paid fallback and top-up settings. The balance check is a minimum threshold, not a spending cap.
4. Export a shared random `PERMIT_WORKSHOP_SECRET` of at least 32 characters in the app and worker shells. In the worker shell set `AI_GATEWAY_API_KEY`, `PERMIT_GATEWAY_MODEL` (the verified `custom:` ID) and `PERMIT_MIN_CREDITS` (a positive reserve in Gateway credits). Set `PERMIT_CREDITS_VERIFIED=yes` and `PERMIT_BOARD_AUTHORIZED=yes` only after those checks and authorization. Keep secrets out of Git. The worker expects the project Droid definitions one directory above its working directory.
5. Start `npm start --prefix workshop` on loopback port 3210 and `npm start -- --hostname 127.0.0.1 --port 3200` in another terminal. Open a parcel. Each fresh search creates a new conversation. Follow-ups send up to six previous messages. The chat rejects hosted requests. Do not enter personal details or credentials.

### Generate suggested questions

After checking credits and the key’s spending limit, set `PERMIT_SUGGESTIONS_GATEWAY=yes` and `AI_GATEWAY_API_KEY` in the Next.js server environment or its ignored `.env.local`. Restart the app for environment changes. Opening a parcel then makes one Vercel AI Gateway request to `deepseek/deepseek-v4-flash`, with the validated public address and any zoning and approximate lot dimensions available within the lookup deadline. Suggestions time out and fall back to parcel-based chips. Submitted messages still go through the Workshop.

### Workshop verification

Run `node --test suggestions.check.mjs workshop.check.mjs workshop/board.check.mjs research.check.mjs production.check.mjs` and `npm test -- --fully-parallel --workers=2` with the app in its default offline configuration. The suggestions tests stub the Gateway response. Board tests use the in-memory SDK backend with fixture model outputs.

**Live checks use credits and write to Board.** After explicit authorization, run `cd workshop && node probe.mjs --authorized-live-check` from the project root. Each agent must return a source from a successful search and matching page fetch. Retain the output and compare six tasks in the workshop channel against the credited team's Gateway logs. The CLI trace checks tool use, not the truth of a claim. To repeat a single check from the workshop directory after the same approvals, use `node --input-type=module -e "import {probe} from './lib/run.mjs'; console.log(await probe(undefined,'noel'))"`. Allowed names are permit-claus, holly, noel, tinker, penny and frost. Factory automatically provides ToolSearch to load the two deferred tools. Discovery never counts as a search or page fetch.

For a real review, open 425 Brannan St, ask what the zoning designation means and follow up with a cost comparison. Inspect the original thread for the parcel, task IDs, claims, linked specialist findings and Frost's decision. Check each cited page and the recorded cost assumptions. When a design supplies options, the isolated Sandbox runs Lean for one depth constraint in inches. The worker multiplies floor area by sourced construction rates in JavaScript. This is not a full zoning analysis or permit approval. Check that an unsupported proposal goes to human review. Verify logs before reporting a live result.

## Try the CLI locally without accounts

Start the app on port 3200. Copy a result URL, including its address ID. The script always queries the local app, even for a production link.

```sh
lot='http://127.0.0.1:3200/?address=400+Van+Ness+Ave&id=454341&view=streets'
node research.mjs "$lot"
node research.mjs "$lot" --prompt
node --test research.check.mjs
```

The first command prints a draft Board task. The second prints the Droid input. Neither posts, deploys or runs a model. City Hall demonstrates the data flow. Choose a residential lot for the homeowner demo.

## Connect once

1. Run `npx --yes vercel@69.1.0 login`, then `npx --offline --yes vercel@69.1.0 board whoami --scope nirmal-khedkars-projects`. Confirm Board access and check AI Gateway credits and spending limits on that team.
2. In [Factory](https://app.factory.ai/), open Settings → BYOK → Vercel AI Gateway. Authorize and save the same credited team. Open `droid`, run `/login`, then select a Vercel AI Gateway custom model under `/model`. See the [event setup guide](https://sleigh-backlog-deck.vercel.app/guide.html#gateway).
3. After approval to post, use the exact draft as a task in the research channel. Claim it in [Board](https://vercel.com/docs/board). Keep this thread for the whole review.

## Run one review

Set `thread` to the Board message ID and `model` to the exact custom model ID from Factory. First check that the Board response contains the dated task.

```sh
node research.mjs "$lot" --thread "$thread" --prompt
```

The script only reads Board. It checks for matching text, not claim ownership. It never sends Board replies to Factory. If the record changed, review the new draft before continuing.

**The next command can consume credits.** A custom model ID alone cannot prove Gateway routing or cap spend. Only run after confirming the model, credits and spending limits. Skip it if uncertain.

```sh
node research.mjs "$lot" --thread "$thread" --gateway-model "$model" --confirm-credits
```

Droid runs in a temporary directory. Keep the printed folder for evidence. It contains the request, raw response and, if checks pass, a local reply draft. Check the team’s [Gateway logs](https://vercel.com/d?to=%2F%5Bteam%5D%2F~%2Fai-gateway%2Flogs) for the actual model, timestamp and cost. Recheck a saved response with `node research.mjs "$lot" --check /path/to/response.json`.

If Factory only exposes the model in its UI, use the printed prompt there after verifying credits. Save its JSON response and run the same check. Review the question before sharing anything. Keep the task open if the source changed or the response failed validation.

## Read-only municipal references

The development database is [permit-claus-regulations in Vercel](https://vercel.com/d/dashboard/integrations/neon/icfg_O6USf3TqyGAfW8G2Px4iIFUE/resources/store_KgvgbjLIhyQpujHq). Open Neon through the integration. The reference table is `regulations.catalog`. The Next.js server reads through `regulations.lookup` and sends up to 24 shared references plus up to five starting points per task from the same city catalog. The worker passes each Droid only its own additional leads. Only the dedicated `permit_reader` login belongs in `PERMIT_READER_URL` in the app's ignored `.env.local`. Never give a Droid the owner URL or reader password. The worker receives selected rows and web tools only. The older single-question CLI and existing Factory sessions are separate.

The request uses the validated SF address index, parcel block and lot, and mapped parcel intersections for zoning, height and bulk, and special-use districts. Check each layer’s scope. An intersection can touch only an edge. Multiple height labels trigger human review for design and regulatory findings. Missing, malformed or oversized geometry and failed polygon requests can fall back to a labeled centroid. A point cannot determine split zones or whole-lot coverage. Permit history shows up to five filings. Match the full site, actual proposal and effective rules before drawing conclusions. Empty or unavailable catalog results require independent public research. Boundaries, exemptions and code amendments still require review.

Search uses the city key, exact zoning and overlay labels, explicit section numbers and limited topic words. Follow-ups such as “How much would that cost?” can reuse recognized project terms from the most recent relevant user question within six turns. An explicit project takes precedence. Messages, addresses, identifiers of people, and Board history are excluded from catalog storage. The observed date describes the index entry, not enactment or the date a Droid read a document. Index entries can point to directories, old notices or parent articles. Confirm the controlling text before citing. The worker checks search and fetch results against preceding tool calls before completion, filters failed requests and common browser challenges, and checks new retrieval dates against the UTC run window. Frost still needs to check what the page actually supports.

### Verify without a model or Board post

From the repo root with Node 24 and the local reader credential, run `node --env-file=.env.local --test regulations/live.check.mjs`. This checks two public parcels, false-city isolation, current privileges and a zero-row DELETE that must fail. Run `python3 -B regulations/check.py` for importer tests. In a disposable Postgres database run `psql -X -v ON_ERROR_STOP=1 -f regulations/schema.sql -f regulations/check.sql`. The fixture transaction rolls back. Inspect the catalog using these queries.

```sql
select kind, count(*), count(distinct url)
from regulations.catalog where active and city='us-ca-sf' group by kind;
select * from regulations.lookup('us-ca-sf','CMUO','830 fees',array['Central SoMa']);
select * from regulations.lookup('us-ca-sf','RH-1','rear yard setback',array[]::text[]);
```

### Refresh or add a jurisdiction

1. Use an empty private scratch directory per run. From the repo root run `python3 -B regulations/catalog.py "$scratch/sources" > "$scratch/references.csv"`. The importer uses curl and Python 3.11+. It reads the DataSF map layers, SF Planning and SF.gov sitemaps, DBI directories, Planning bulletins, [SF Public Works permits](https://sfpublicworks.org/services/permits), [SF Fire plan check](https://sf-fire.org/services/plan-check) and [SF Fire 2025 bulletins](https://sf-fire.org/our-organization/division-fire-prevention-investigation/administrative-bulletins/2025). Check the edition and any revised links before applying a bulletin. The publisher snapshot in `regulations/sf-publisher.json` is separately dated. Review it against the [Planning Code contents](https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-17747) when updating legislation. Its section tags are search aids. A null target means open the parent article and locate the section. The publisher's current tables for Articles 1.5, 2, 3 and 7 were inaccessible. The separate `regulations/sf-archive.json` stores section numbers and topic tags from the January 1, 2026 archive. These rows use kind `archive`. Their origin is historical and the target points to the latest edition for verification. They rank below regular topic matches, except when searching an exact section number. Do not treat archive entries as proof of an effective rule. Replace these pointers after reviewing the current publisher indexes.
2. Compare counts, dates, URLs and missing sources with the previous import before applying the snapshot. Test in a scratch database first. Use an authorized owner connection in a separate shell with verified TLS. Apply `regulations/schema.sql` at setup. Create a distinct random reader password using the provider's secure role management. Run `psql -X -v ON_ERROR_STOP=1 -f /absolute/path/to/regulations/import.sql` from the directory containing references.csv. This transaction replaces the active set only for the incoming city. It retains inactive links and rejects an empty, multi-city or missing-family import.
3. For another city implement a source adapter with the same CSV fields and a distinct jurisdiction key. Use that city's verified parcel index, maps, authorities, topic vocabulary and specialist instructions. Keep the city selection server-side. Reuse the existing indexes and lookup. Add fixtures with overlapping district names and test both positive retrieval and cross-city exclusion before enabling that city. Only SF is enabled now.

### Verification record · December 13, 2026

The [Factory Cloud session](https://app.factory.ai/sessions/a0ae416f-e31f-4191-8293-ea76391dc9b1) returned `PC-GATEWAY-6F42` on Haiku 4.5 via Vercel AI Gateway. This was a connectivity check with no tools or parcel data. At 23:05:34 UTC the team’s Gateway log showed two HTTP 200 entries for Haiku 4.5 in one client session, [14 output tokens](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RTF1ZC8K8FVMN0FGC2BEPF) and [10 output tokens](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RTF1Q4KRN3PVGF0BCAAGPN), totaling $0.016688 in credits. Correlation uses time and model. The log did not name the coding agent. This does not demonstrate a Board assignment, a local Droid run or a web search.

Local verification first reproduced missing ADU context, absent task-specific leads, acceptance of a fetch after completion and out-of-window retrieval dates. After repair, both clean installs and builds passed with `npm ci`, `npm ci --prefix workshop`, `npm run build --prefix workshop` and `npm run build`. With the production server on port 3200, `node --test workshop.check.mjs workshop/board.check.mjs research.check.mjs production.check.mjs` passed 44 checks and `npm test -- --fully-parallel --workers=2` passed 52. The live Neon command above passed five checks, including denied writes and all eight stage lookups. The Python importer suite passed seven. Board tests used the local backend.

### Boundary and permit coverage follow-up

Before repair, the parcel tests received a point instead of the mapped polygon, missed the fallback label and released a finding across two height districts. The importer lacked the agency directories and lost the first letter of bulletin 5.05. The live scaffolding search failed. The new checks cover these cases.

On December 13, the catalog grew from 1,816 to 1,908 active SF references (959 distinct URLs). The agency additions came from 56 bulletin links, 32 Public Works directory entries and four plan check entries, including the directory pages. The snapshot comparison showed zero missing old rows. The disposable socket-only PostgreSQL run of schema.sql, check.sql and import.sql passed. Only new rows were added on Neon. This records source discovery, not applicability or legal completeness.

Both installs and production builds above succeeded on the updated tree. The same Node and browser commands passed 47 and 52 checks respectively on retry. Initial failures involved the Brannan and City Hall record requests and the 320px 35th Avenue boundary. The Python importer passed nine checks. All six live checks passed across separate attempts. Intermittent Neon and DataSF connection failures prevented a single clean run after import. The last run passed five including write denial and agency retrieval, with 3787033 timing out. The preceding run verified both parcel boundaries but lost the connection during the permission check. No test deadlines or assertions were relaxed.

### Six-role verification · December 13, 2026

Three independent GPT-6.2 Sol reviews covered two roles each. Factory kept Haiku 4.5 for all six. Factory's model registry exposed the connected account route even though the local custom model list was empty. The local Board SDK in memory claimed each diagnostic, with no hosted Board writes. The probes used the existing Factory account connection and a manually confirmed credit balance. The hosted worker's automated API-key credit check was not exercised. ToolSearch only loads tools and is insufficient proof of access.

| Role | Local Factory session prefix | Observed diagnostic outcome | Gateway event in the same time window |
|---|---|---|---|
| PermitClaus | e079551c | Search and SF Planning permits fetch completed | [23:32:50 UTC](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RW0ZX40M1QNQP6K930DW07) |
| Holly | 9741f880 | Search and DataSF permit metadata fetch completed. The complete captured JSON includes 55 columns, including issued_date and completed_date. | [23:29:16 UTC](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RVTEETRHBZFQF1GE6ZVV0N) |
| Noel | 6aac3c1c | Blocked on timeout after tool discovery | No successful research result |
| Tinker | 0a9390d9 | Blocked on timeout after tool discovery | No successful research result |
| Penny | 7c9ba8f7 | Search and Public Works street-space fetch completed. The page supported the calculator link and charge intervals. Its text did not substantiate the added sidewalk repair area detail. | [23:31:35 UTC](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RVYPP32BY7DW0CMZRPQ7JZ) |
| Frost | e60e4439 | Search and two Fire Department fetches completed after fixing parallel call matching. The bulletin directory lists a different document URL from the one returned. Check the latest edition independently. | [23:34:31 UTC](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RW41YHS10PM3MD1XZQ51H4) |

The team request log showed $0.309362 billed in credits from 23:20:49 through 23:39:14 UTC, including attempts that never yielded a usable answer. Times and model correlate the events. These diagnostics do not show an audited homeowner answer or prove that all statements are supported.

Failing tests first reproduced dropped synthesis intent, stale revisions, mismatched and unavailable calculations, centroid-only release, incomplete options, a standalone unsourced dollar amount, missing page bodies, embedded HTTP errors and repeated fetch names. Factory labels each invocation with id and repeats the tool name in toolId. The release check compares returned calculations to the actual parcel and revision. Dollar matching checks the supplied evidence and computed totals. It cannot replace independent inspection of a source.

Both clean installs and builds passed. The Node command above passed 64 checks after a 503 retry, the importer passed nine and the live Neon command passed all six together. Another server was running on port 3200, where seven browser tests failed. The clean build ran via `npm start -- --hostname 127.0.0.1 --port 3201`. The direct Van Ness browser smoke passed. A temporary loopback proxy routed localhost:3200 test traffic to 3201 preserving the request host and origin. After fixing proxy CONNECT handling and permitting direct USGS tile loading, `npm test -- --fully-parallel --workers=2 --config=local-pw.cjs` passed all 53 unchanged tests. The proxy configuration was local to the test copy.

### Audited parcel case and design diagnostic · December 13, 2026 UTC

The first Brannan question exposed a missing search and an unexpected nested answer. The worker blocked the regulation task. A failing test showed that the task itself omitted the required tools and output fields after the input. Another reproduced a preamble before fenced JSON. A third reproduced an empty search acknowledgement counted as a result. The worker now gives the exact stage contract, accepts one fenced result and requires result text for search as well as a successful opened page.

At 23:46:51 we asked which Planning Code section described the mapped CMUO district at 425 Brannan St, requesting only its heading. After a DataSF timeout, the retry resolved parcel 3787033, a boundary match and 24 Neon leads. The local in-memory Board backend completed thread 2 with the following tasks, all at epoch 1. These IDs describe that run only. No hosted Board messages were sent.

| Task | Local Factory session prefix | Outcome |
|---|---|---|
| 3 intake | 068c3891 | PermitClaus chose regulation alone |
| 9 regulation | 6dbdd0e2 | Noel searched and opened [Planning Code Section 830](https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-67565) |
| 17 audit | 8c1d473b | Frost independently searched and opened the same URL, then passed the heading |
| 25 synthesis | 153417b2 | PermitClaus returned the approved regulatory finding without adding development rights |

[Gateway during Noel](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RWV0C606J3JC4BD33XAWT8) and [Gateway during Frost](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RWVBNZMGFPRTSHZPK032AR) returned HTTP 200. The six team requests during this case used $0.111649 in credits. The team total recorded since 23:20:49 was $0.573657 at the later check. These are time-window correlations and include concurrent activity. This supervised run used the same Haiku model, local Factory credentials and a manual credit reserve. It did not exercise the production credit check, hosted eve or Sandbox.

Tinker's separate diagnostic 7bd5d6a0 completed search and opened [SF Fire plan check](https://sf-fire.org/services/plan-check). The recorded body includes the sprinkler permit link. [Gateway during Tinker](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RWZN48Z5E2BQGDA1R1W1RR) returned HTTP 200. After two DataSF timeouts a separate checklist question reused the earlier public parcel facts with a new Neon query. PermitClaus selected regulation, which timed out before answering. Noel's standalone diagnostic d790f0c1 also timed out after tool discovery. Successful web access across the six roles does not establish reliability for every prompt.

Final verification after tightening the search check used a fresh temporary copy. Both npm ci commands and both production builds passed. The worker was rebuilt again after the concurrent timeout handler was added. The final source comparison matched the tested code. `python3 -B regulations/check.py` passed nine checks. `node --env-file=.env.local --test regulations/live.check.mjs` passed six together on retry. `node --test workshop.check.mjs workshop/board.check.mjs research.check.mjs production.check.mjs` passed 70 together after repeated 503s. Both DataSF parcel query variants had previously hit their 9.5-second limit and a separate curl request timed out during TLS negotiation. Using the same isolated production server and loopback proxy described above, the final `npm test -- --fully-parallel --workers=2 --config=local-pw.cjs --retries=2` reported 52 passed and one flaky (1400 35th Ave at 320px passed on retry). Earlier attempts had 49 and 50 passes. The Van Ness 3D and map switch smoke passed. No assertions or app deadlines were relaxed. The live model runs above preceded the last empty-search guard and timeout handling changes.

### SF project guides · December 13, 2026 Pacific

The catalog now holds 2,006 active SF references across 1,057 distinct URLs. The comparison against the previous snapshot found 98 additional city sitemap entries and zero lost records. An insert-only Neon transaction added 98 and verified all 98 before commit. The temporary owner credential file was removed. The worker still receives only selected public records. The new entries are directory leads. They do not certify that every rule has been captured or that each page remains in force.

The importer and term tests first failed on reroofing. The live test also missed the city's reroofing page. The importer now matches the exact entries in `regulations/sf-guides.txt` only when present in the municipal sitemaps. A disposable Postgres run of schema.sql, check.sql and import.sql ranked the six tested guides second or third after adding floodplain management to the search vocabulary. A longer roof-deck request then missed the guide before model execution. The test reproduced the failure, and controlled plural matching fixed it. The live read-only lookup returned all six guides in the first ten results, including both forms of the deck question. No model was called for that request.

The clean installs and both builds passed after retrying a Gateway metadata timeout. `python3 -B regulations/check.py` passed 10 checks. Before the plural adjustment, the full Node suite passed 71 and Chrome passed 53. The subsequent clean run included concurrent chat UI work.

### Lean depth repair · December 13, 2026 Pacific

[Build and live exercise](workshop/lean/README.md) · [Theorem](workshop/lean/Depth.lean) · [Opt-in test](workshop/lean/live.mjs)

The first executable test failed with the Linux binary absent. Tests then reproduced acceptance of missing version and verification evidence, loss of the disputed proposal on revision, and release despite a depth conflict. The worker now rejects a mismatched executable checksum, and the server compares the returned identity, measurements and result before audit. Missing, inconsistent or failed verification requires human review. The theorem covers the depth comparison only. JavaScript still computes costs and rankings.

At 16:21 Pacific the exercise ran with a local in-memory Board, two real network-disabled Vercel Sandboxes and Factory Droids via the existing Gateway Haiku 4.5 route. Intake, the initial rectangle, the illustrative client brief and final ordering were test inputs. No permit finding or city depth limit is claimed. The earlier calibration used a fixed revision request. The final exercise delegated both decisions to Frost.

| Local Factory session prefix | Actual input | Recorded result |
|---|---|---|
| a8e16ac8 · Frost | Parcel 3787033, Rear A, revision 0, illustrative-brief-v1, depth 121 in, limit 120 in, Lean CONFLICT | REVISE design. Trim one inch, retain 144-inch width and recalculate area. |
| dc6f0211 · Tinker | Previous proposal and Frost's correction | Rear A, depth 120 in, floor area 120 sq ft |
| b9f18d1d · Frost | Same parcel, option and rule version, revision 1, new Sandbox PASS at exact fit | PASS with both findings approved and no issues |

The Factory sessions contained the two matched Lean responses and the intervening repair request. Both fresh installs and builds passed with pinned archives. The build recompiled the proof and checked exact fit, one inch over, zero and fractional input. The Node command above passed 80 checks. On the clean production build, port 3201 and the existing loopback proxy preserved the 3200 test origin. The full two-worker Playwright run with two retries passed 51 immediately. The additional-dataset failure test and 600 Montgomery passed on retry. The 400 Van Ness smoke passed. No Neon writes or production deployment were performed.

All three final Factory session records identify `custom:vercel-ai-gateway-account/claude-haiku-4-5-20251001`. The two independently built Linux executables matched SHA-256 `4a6e86c524a0d5c9d35a86a98646dee0f77bcefea32add516bcca52c8ae55168`. The calibration window had five successful Haiku 4.5 requests, including [the final calibration event](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RYNH79Z7ZEPA2VY0HJHQNE).
