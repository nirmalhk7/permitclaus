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
