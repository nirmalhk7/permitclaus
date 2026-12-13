# Parcel research handoff

This is the first step of the [Permit Claus plan](https://app.notion.com/p/435f099acf3d81a79939ca7eaea0f28e). A researcher identifies one question that needs a surveyor or SF Planning. The script checks the returned evidence against the city record. A human still reviews the question. This does not test whether a design fits.

## Run from the parcel page

Build with `npm run build`. After the one-time Vercel login below, start the local preview with read-only Board access.

```sh
PERMIT_LOCAL_BOARD=1 npm start -- --hostname 127.0.0.1 --port 3200
```

Open [425 Brannan St](http://127.0.0.1:3200/?address=425+Brannan+St&id=366575&view=aerial) and select **Run parcel analysis** below Parcel details. Permit Claus rechecks the address and lot, then looks for the exact dated task in General → parcel/research. Refresh analysis to check claim status again. With the flag omitted, the panel still prepares drafts and verifies responses.

Expand **Factory Droid** and copy the prompt. Only run it after confirming Gateway routing and credit coverage. Paste the returned JSON into **Check against DataSF** and click **Check review**. The checker compares every fact and checks the form of the review question. It cannot verify who produced the answer or whether the advice is correct. Keep the reply as a draft until a human reviews it. The page cannot post to Board or start model runs.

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

The development database is [permit-claus-regulations in Vercel](https://vercel.com/d/dashboard/integrations/neon/icfg_O6USf3TqyGAfW8G2Px4iIFUE/resources/store_KgvgbjLIhyQpujHq). Open Neon through the integration. The reference table is `regulations.catalog`. The Next.js server reads through `regulations.lookup` and sends up to 24 public references to the workshop. Only the dedicated `permit_reader` login belongs in `PERMIT_READER_URL` in the app's ignored `.env.local`. Never give a Droid the owner URL or reader password. The worker receives selected rows and web tools only. The older single-question CLI and existing Factory sessions are separate.

The request uses the validated SF address index, parcel block and lot, and a centroid query for zoning, height and bulk, and special-use districts. A point cannot determine split zones or whole-lot coverage. Permit history shows up to five filings. Match the full site, actual proposal and effective rules before drawing conclusions. Empty or unavailable catalog results require independent public research. Boundaries, exemptions and code amendments still require review.

Search uses the city key, exact zoning and overlay labels, explicit section numbers and limited topic words. Messages, addresses, identifiers of people, and Board history are excluded from catalog storage. The observed date describes the index entry, not enactment or the date a Droid read a document. Index entries can point to directories, old notices or parent articles. Confirm the controlling text before citing.

### Verify without a model or Board post

From the repo root with Node 24 and the local reader credential, run `node --env-file=.env.local --test regulations/live.check.mjs`. This checks two public parcels, false-city isolation, current privileges and a zero-row DELETE that must fail. Run `python3 -B regulations/check.py` for importer tests. In a disposable Postgres database run `psql -X -v ON_ERROR_STOP=1 -f regulations/schema.sql -f regulations/check.sql`. The fixture transaction rolls back. Inspect the catalog using these queries.

```sql
select kind, count(*), count(distinct url)
from regulations.catalog where active and city='us-ca-sf' group by kind;
select * from regulations.lookup('us-ca-sf','CMUO','830 fees',array['Central SoMa']);
select * from regulations.lookup('us-ca-sf','RH-1','rear yard setback',array[]::text[]);
```

### Refresh or add a jurisdiction

1. Use an empty private scratch directory per run. From the repo root run `python3 -B regulations/catalog.py "$scratch/sources" > "$scratch/references.csv"`. The importer uses curl and Python 3.11+. It reads the DataSF map layers, SF Planning and SF.gov sitemaps, DBI directories and Planning bulletins. The publisher snapshot in `regulations/sf-publisher.json` is separately dated. Review it against the [Planning Code contents](https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-17747) when updating legislation. Its section tags are search aids. A null target means open the parent article and locate the section. The publisher's current tables for Articles 1.5, 2, 3 and 7 were inaccessible. The separate `regulations/sf-archive.json` stores section numbers and topic tags from the January 1, 2026 archive. These rows use kind `archive`. Their origin is historical and the target points to the latest edition for verification. They rank below regular topic matches, except when searching an exact section number. Do not treat archive entries as proof of an effective rule. Replace these pointers after reviewing the current publisher indexes.
2. Compare counts, dates, URLs and missing sources with the previous import before applying the snapshot. Test in a scratch database first. Use an authorized owner connection in a separate shell with verified TLS. Apply `regulations/schema.sql` at setup. Create a distinct random reader password using the provider's secure role management. Run `psql -X -v ON_ERROR_STOP=1 -f /absolute/path/to/regulations/import.sql` from the directory containing references.csv. This transaction replaces the active set only for the incoming city. It retains inactive links and rejects an empty, multi-city or missing-family import.
3. For another city implement a source adapter with the same CSV fields and a distinct jurisdiction key. Use that city's verified parcel index, maps, authorities, topic vocabulary and specialist instructions. Keep the city selection server-side. Reuse the existing indexes and lookup. Add fixtures with overlapping district names and test both positive retrieval and cross-city exclusion before enabling that city. Only SF is enabled now.
