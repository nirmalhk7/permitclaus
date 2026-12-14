# Permit Claus — hackathon evidence

December 13, 2026 · San Francisco

Permit Claus lets homeowners and architects inspect a San Francisco parcel before paying for drawings. Start with [400 Van Ness Ave in 3D, parcel `0787001`](https://permit-claus.vercel.app/?address=400+Van+Ness+Ave&id=454341&view=3d). The public demo shows parcel inspection. Workshop agent execution runs in the local environment.

## Best use of Factory Primitives

Factory's Holly Droid used `WebSearch` and `FetchUrl` to investigate whether San Francisco's building-permit dataset can support permit-history research. Its search was `DataSF building permits dataset i98e-djp9`. Both tools returned results at **3:29:15.945 PM Pacific**. Holly returned a dated, structured citation at **3:29:19.058 PM**. Checking the captured HTTP `200` response confirmed `permit_number`, `block`, `lot`, `status`, `permit_creation_date` and `status_date`. The full 55-column FetchUrl artifact confirms `issued_date` and `completed_date` as well. The abbreviated session preview omitted both. Use the confirmed fields in the demo. A parcel-specific recommendation and a separate Droid audit are still outstanding. [DataSF dataset metadata](https://data.sf.gov/api/views/i98e-djp9)

**Screen evidence.** Show the local Droid session `9741f880-e1be-4675-bb23-d73fd0597dd4`, from the two tool calls through the structured response. Then open the cited DataSF page. The workshop uses `droid exec --no-cloud-sync`, so this trace lives on the demo machine. Relevant events from the session log, in UTC:

```text
23:29:14.264  WebSearch  DataSF building permits dataset i98e-djp9
23:29:14.264  FetchUrl   https://data.sf.gov/api/views/i98e-djp9
23:29:15.945  Both tools returned results
23:29:19.058  Holly returned JSON with the URL, retrieval date and supporting fields
```

**Second input.** Penny ran the search `SF Public Works street space permit fee calculator` and fetched the issuing agency's page at **3:31:35.445 PM Pacific**. Its JSON response arrived at **3:31:37.879 PM** in local session `7c9ba8f7-a37e-4232-b7bf-eb85721078a8`. The captured HTTP `200` response confirms the calculator link and charging in 20-foot intervals. Use that finding to route a construction logistics question to the agency calculator. The recorded page did not substantiate Penny's extra detail about sidewalk repair area. [SF Public Works street-space permits](https://sfpublicworks.org/services/permits/street-space)

## Best use of Vercel Board

The Vercel Board SDK's local backend assigned and tracked real Factory Droid runs. **Holly and Penny both completed their tasks and returned dated official sources.** In the same local Board run, Tinker's task timed out after tool discovery. Frost searched and fetched pages, then the worker blocked the audit when its trace parser reported `Duplicate research tool ID`. Each task reached claim epoch `1`. These were separate diagnostics, so Frost's task did not audit Holly's or Penny's findings.

The terminal reported these final task states and artifact URLs. The tuple holds the task ID, stage, state and claim epoch.

```text
[ '3',  'research', 'completed', 1 ]  https://data.sf.gov/api/views/i98e-djp9
[ '11', 'design',   'blocked',   1 ]  Droid timeout
[ '17', 'finance',  'completed', 1 ]  https://sfpublicworks.org/services/permits/street-space
[ '25', 'audit',    'blocked',   1 ]  Duplicate research tool ID
```

An earlier, separate run claimed PermitClaus's intake task at **3:20:49.706 PM Pacific**. It started a Droid and recorded a timeout as `blocked`.

```text
2026-12-13T23:20:49.706Z PermitClaus · intake
143  exec failed
[ [ '3', 'intake', 'blocked', 1 ] ]
```

**Screen evidence.** Show the terminal states and open the outputs from Holly and Penny. Then show Frost's blocked state and the source checks that a person can perform. The SDK backend was `local({memory:true})`. A fixture-based test verifies linked results on one case with the same SDK. Running `node --test workshop/board.check.mjs` returned **19 passed, 0 failed**. Hosted Board coordination and the independent check of a completed parcel case remain unverified. [Board SDK test](workshop/board.check.mjs#L13) · [Worker claim and completion code](workshop/lib/run.mjs#L187)

## Vercel AI Gateway

A Factory Cloud connectivity probe sent a fixed marker and received `PC-GATEWAY-6F42` via Claude Haiku 4.5. At **3:05:34 PM Pacific**, the team's Gateway logs recorded two HTTP `200` responses for `anthropic/claude-haiku-4.5` in one client session, totaling **$0.016688 in Gateway credits**. The two views correlate by time and model. The cloud probe used no parcel data or tools. [Factory Cloud session](https://app.factory.ai/sessions/a0ae416f-e31f-4191-8293-ea76391dc9b1) · [Gateway entry at 23:05:34.180 UTC](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RTF1Q4KRN3PVGF0BCAAGPN) · [Gateway entry at 23:05:34.444 UTC](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RTF1ZC8K8FVMN0FGC2BEPF)

The local Board intake took the configured Factory Gateway route. The Gateway log shows HTTP `200` at **3:20:51.118 PM Pacific**, 1.4 seconds after the local claim, billed at **$0.005233 in credits**. The Droid timed out later. The successful HTTP response confirms the model request reached Gateway, while the Board state records the workflow outcome. [Intake Gateway entry](https://vercel.com/nirmal-khedkars-projects/~/ai-gateway/logs?selectedLogId=gen_01M9RVB15E5303XEP5QJT2V2SD)

**Screen evidence.** Open Factory and Gateway side by side while signed in. Show the returned marker and matching model, time and HTTP status. Include those fields in the recording so judges can see them without workspace access.

## Walkthrough order

1. Open Van Ness in the public app. Ask, “Where do I check this property's permit history?”
2. Show Holly's actual research diagnostic and open the cited city dataset. Explain how its block and lot fields let a person start the property-specific search. Show how the full response confirms both date fields omitted from the preview.
3. Ask, “How does the city charge for reserving street space?” Show Penny's dated source and open the agency's calculator link.
4. Show Holly and Penny completed in the Board terminal and show Frost blocked. Then show the Factory Cloud marker and Gateway log as the separate connectivity proof. Add the exact two challenge names with their actual timestamps after recording.
