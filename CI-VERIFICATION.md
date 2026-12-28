# CI verification boundaries

The bug workflow builds the production app, runs project and evidence checks, and exercises browser scenarios with local data and fixtures. It includes the downloaded packet's actual offline file and print test, parcel parsing and duplicate-link behavior, 3D geometry and bundled-profile checks, and failure fallback tests. The app's outbound server fetches are blocked during browser tests.

The full browser suite also contains checks that require live public imagery tiles, DataSF parcel and building responses, and a live deployed application. These remain separate checks for an authorized connected environment. They are not represented as passing by fixture-backed CI. The repository's AGENTS.md describes the deployment smoke test and release prerequisites.
