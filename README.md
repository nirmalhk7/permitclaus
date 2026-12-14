# Permit Claus

Permit Claus helps San Francisco homeowners and architects look up a lot and ask planning questions before paying for drawings. It started at Sleigh the Backlog in San Francisco.

## Try it

Search for a San Francisco street address, or open [400 Van Ness Ave in 3D](https://permit-claus.vercel.app/?address=400+Van+Ness+Ave&id=454341&view=3d). Switch between aerial imagery, streets, and 3D. Copy the URL to share the same parcel and map view. When a boundary is unavailable, the map shows a labeled address point.

The [public demo](https://permit-claus.vercel.app/) runs the parcel viewer. Live chat runs locally with the Workshop configured. Ask something specific, such as “What does the zoning designation at 425 Brannan St mean?” Open Frost’s review beneath the answer to see its sources and any facts that still need confirmation. Only the city can approve a permit.

## Run locally

Use Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3200
```

Open [localhost:3200](http://localhost:3200). Address search and the map work without model or Board credentials.

### Enable chat

Follow the [Workshop setup](RESEARCH.md#chat-with-permitclaus-locally) to configure Factory, the Gateway model, the private Board channel, and Sandbox access. The app listens on port `3200` and the eve worker on port `3210`. With chat enabled, opening a parcel requests suggestions and consumes Gateway credits.

## Chatting with PermitClaus

```mermaid
sequenceDiagram
    participant Chat as PermitClaus chat
    participant API as Next.js chat API
    participant Data as DataSF + Neon
    participant Eve as eve Workshop
    participant Board as Vercel Board
    participant Droid as Factory Droids
    participant Gateway as Vercel AI Gateway

    Note over Chat: User opens chat for a selected parcel<br/>Show local greeting and start a conversation
    Chat->>API: POST /api/suggestions with address, ID and conversation ID
    API->>API: Validate local origin and exact SF address/ID pair
    API->>Data: Load parcel context and read-only regulation leads
    API->>Eve: Send authenticated suggestion request
    Eve->>Board: Open or reuse the private conversation thread
    Eve->>Droid: PermitClaus drafts parcel-specific sample questions
    Droid->>Gateway: Generate with the configured BYOK model
    Eve-->>API: Return three validated questions or an error
    API-->>Chat: Show prompt buttons or official planning links

    loop Each question or follow-up
        Note over Chat: User taps a prompt or types a message
        Chat->>API: POST /api/president with parcel, request ID and up to 6 prior messages
        API->>API: Validate request and derive scoped IDs
        API->>Data: Load parcel facts, zoning layers and role-specific source leads
        API->>Eve: POST /eve/v1/workshop/run with facts and chat history
        Eve->>Eve: Dedupe by request ID
        Eve->>Board: Reuse the thread and create the intake task
        Eve->>Droid: PermitClaus routes the question to selected specialists
        Note over Droid: Holly: parcel and permits · Noel: regulations<br/>Tinker: design · Penny: costs · Frost: audit
        loop Initial findings and bounded audit revisions
            Eve->>Board: Create and claim dependency-ordered specialist tasks
            Eve->>Droid: Run selected roles with current facts and prior findings
            Droid->>Gateway: Route model calls through the configured BYOK model
            Droid-->>Eve: Return WebSearch/FetchUrl traces, citations and findings
            Eve-->>API: Stream task activity as NDJSON
            API-->>Chat: Show which specialist is working
            opt Design options are present
                Eve->>Eve: Check depth with Lean in Vercel Sandbox and calculate costs in JavaScript<br/>Match parcel, option, revision and rule version
            end
            Eve->>Droid: Frost independently re-fetches sources and reviews claims
            Droid-->>Eve: Return pass, revision request or human-review decision
            opt Frost requests a revision and retries remain
                Eve->>Eve: Increment revision and rerun affected roles and their dependents
            end
        end
        alt Findings pass review
            Eve->>Droid: PermitClaus orders approved findings without adding claims
            Eve->>Board: Record audited reply on the conversation thread
            Eve-->>API: Return reply, citations, assumptions and applicable checks
            API-->>Chat: Show reply with expandable Frost review
        else Evidence remains insufficient or disputed
            Eve-->>API: Return unresolved questions and evidence available for review
            API-->>Chat: Show the reason and what a person needs to confirm
        else Request fails
            API-->>Chat: Show error and restore the typed question for retry
        end
    end
```

## Tests

For the browser suite, install Google Chrome and stop the development server. Build and serve the app from the repository root.

```sh
npm run build
npm start -- --hostname 127.0.0.1 --port 3200
```

Run the suite in a second terminal. The [Workshop verification notes](RESEARCH.md#workshop-verification) cover the separate Node checks and live diagnostics.

```sh
npm test -- --fully-parallel --workers=2
```

## Repository layout

| Path | What’s there |
| --- | --- |
| [`app/`](app/) | Next.js UI and routes for parcel search, maps, and chat. The maps use Leaflet and Three.js. |
| [`workshop/`](workshop/) | eve worker, Board task handling, Factory Droid execution, and Sandbox checks. |
| [`regulations/`](regulations/) | Neon schema, source importer, and read-only lookup checks. |
| [`RESEARCH.md`](RESEARCH.md) | Integration setup, source provenance, and verification commands. |
