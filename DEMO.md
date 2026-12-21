# Permit Claus demo

Permit Claus helps a San Francisco architect record a homeowner's goal, compare ways to add space, and hand off the next review steps. The app runs locally without model credentials.

```sh
npm ci
npm run build
npm start -- --hostname 127.0.0.1 --port 3200
```

## Live walkthrough, about 90 seconds

Use a fresh browser profile or start a new local brief. The measurements and owner goal below are demonstration inputs. The address and city evidence come from the selected parcel.

| Time | Action and expected result |
| --- | --- |
| 0–20 sec | Search for **514 Goettingen St**, select the matching San Francisco address, and open **Project brief**. Verify block **6052**, lot **001B**. Choose **One existing home**, leave **More space for the same dwelling** selected, enter **200 ft²**, and choose **Keep parking**. Save the brief. |
| 20–40 sec | Select **Load city evidence** and open the source review. On the verified demo run the city returned two special-use intersections. The review kept their applicability and the controlling rule open. Show the open questions if the source returns less or times out. |
| 40–65 sec | In the comparison, enter **180 ft²** conversion net gain and **220 ft²** proposed addition footprint. Leave addition net gain blank. Save conversion as the option to investigate, with a reason such as **Investigate before changing the yard**. Show the 20 ft² conversion shortfall and the unknown addition net gain. |
| 65–90 sec | Download the review packet. Open the saved HTML with the network turned off or use print preview. Show the revision, both options, the Planning and DBI review questions, missing measurements, and their responsible roles. |

Use **400 Van Ness Ave, Oakland** for the rejected search. Then search **400 Van Ness Ave, San Francisco, CA 94102**. The San Francisco parcel **0787001** opens the map while its Public zoning routes the brief outside the residential pilot. **315 Edna St**, parcel **3141007**, is a second real evidence case. Verify the compound height label and special-use question and withhold a yard diagram until a professional resolves the evidence and enters a verified survey and rule.

The synthetic geometry example at `/rear-yard/example` illustrates 144 in requested against 120 in available, with 24 in of overlap. It is labeled synthetic. A real parcel's rear-yard check requires its own surveyed dimensions, orientation, structure inventory, controlling rule and professional disposition.

## Release checks

- Check the exact tree on the release branch. Run the production build and serve it locally. Run `node --test app/projects/*.test.mjs evidence.check.mjs` and `npm test -- --fully-parallel --workers=2`.
- Repeat the live walkthrough at desktop width and confirm keyboard intake, reload and map history at 320 px. Use the workshop and parcel tests to check that the canonical search and chat still work.
- Open the download offline and print at a normal page size. Confirm its revision, source links, open questions and scope. Confirm the packet excludes private notes, chat, reviewer names and pilot payment references.
- Observe the deployment configuration separately from the Git reference. Deployments and previews require explicit authorization for this revision. If authorized, verify the deployed revision signed out before sharing it.
