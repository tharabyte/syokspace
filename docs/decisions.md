# Decisions

Choices that shape the code. Product decisions (what syokspace does) live in
the planning doc's Decisions tab (`docs/design.md`).

| Decision | Why |
|---|---|
| SvelteKit with adapter-node, hosted on Appwrite Sites | Svelte 5 like the test build; the server renders share pages with link previews. |
| The test build stays in `prototype/` on this branch, never imported | It is the reference for the sky's look and motion; code is ported with tests, not copied wholesale. |
| The engine is plain TypeScript outside Svelte reactivity | Thousands of moving things per frame; reactivity would cost frames and memory. |
| Rule-bound writes go through Appwrite Functions | Limits (5 notes a day, 280 characters, one photo) and permissions cannot be trusted to the browser. |
| Replies are their own table with no photo column | "Replies are words only" holds by shape, not by a check that could be skipped. |
| A letter is an envelope row plus a body row | The recipient sees who wrote and when it opens, but the words only once a function opens it. |
| Design-system files are copied into `design/` and compiled by `npm run tokens` | One source for the look; the app never forks a value. |
| Ark UI and Lucide, wrapped in `src/lib/components/` | Accessible primitives and line icons without restyling third-party CSS; the same practice as bava. |
| npm refuses versions younger than 7 days | Fresh releases are the riskiest. |
| Station membership is a `station_members` table, not Appwrite Teams | The Free plan allows 100 teams in all; stations would run out. |
| Four functions: `notes` (with reports), `stations`, `letters`, `profiles` | The Free plan allows 5; one per area leaves one spare. Profiles go through a function so nobody can create a profile under someone else's id or skip the handle rule. |
| The public endpoint and project ID have defaults in `src/env.ts` | They are not secrets, so a build without `.env` (CI, a fresh clone) still works. |
| Permission tests (`tests/permissions`) arrive with M2, before the schema is pushed | Until the schema exists in Appwrite there is nothing to test against; `schema.test.ts` holds the config to the doc meanwhile. |
| A real star with no HIP number is keyed `star:<designation>`: its Gliese/CNS name (`star:gl406` is Wolf 359), else HD (`star:hd12345`), else HYG id (`star:hyg<id>`), listed per star in `static/data/keys.json` | HIP keys and `star:0` for the Sun stay as they are. A published catalogue name is the same for everyone and survives HYG rebuilds that reorder rows, where a row index would not; Gliese is what nearby stars are known by. The HYG id is last because only HYG keeps it. A rebuild that changes an existing key (say, HYG gives a star a HIP number) is a breaking change: raise it. |
| Functions run their TypeScript directly on `node-24`, with byte-identical copies of shared app files (`src/shared/`, written by `npm run functions:sync`) instead of a bundler | Node 24 strips types on its own, so there is no build step to break or drift. A function deploys only its own folder, so it cannot import `src/lib/`; a test fails while a copy differs from its source, and another loads the entry in plain Node to catch syntax Node cannot strip. |
| Sign-in uses the token flow: `createOAuth2Token` (Google) or a magic URL, then `createSession` | The session is made by the app's own request, so no third-party cookie is needed and sign-in works in browsers that block them. |
| Permission tests run against the develop project | The Free plan allows one database, so there is no disposable test database; the tests make throwaway users and rows and remove them. |
| D-020 (2026-12-06): Claude deploys functions and pushes schema to the develop project itself, builds M4 to M6 without check-ins, and reports before M7 | The user authorised develop deploys; develop holds no one's real data, and the report before M7 is the review point. Other projects still wait for the user. |
| D-021 (2026-12-06): sample people and notes live on develop (`npm run seed:develop`); whether production gets any is decided later | Find, recent notes and places need something to show while few people fly. The seed touches only what it made: users labelled `sample` with fixed `sample-` ids, and rows they wrote. |
| D-022 (2026-12-06): letters and open-later notes cannot be edited after they open | What the recipient reads once it opens stays what was sent. |
| D-023 (2026-12-06): other travellers are Appwrite presences, read by anyone signed in; guests neither see nor show ships | Appwrite gives the guests role no presence scope, and a guest has no user id to show. The presence goes over the live connection so a closed tab takes the ship with it; a presence the server drops while the connection signs in is replaced on the next tell (2 s moving, 15 s still). |
| D-024 (2026-12-06): ships in the sky are tags, not models; tapping a tag follows the ship | At real distances another ship is far smaller than a pixel; a tag in its colour says who and where. The Mockup note for M5 has a tag do what Follow ship does. |
| D-025 (2026-12-06): Show my path is left out of M5 | What a path shares waits for an answer (Mockup note); profiles keep `showPath` unused. |
| D-026 (2026-12-06): Updates are read from existing tables, not an updates table | Replies, links and watched notes already carry what Updates shows; reading them (by_note, by_to_note, by_place) needs no new writes or functions. When you last looked stays in the browser. |
| D-027 (2026-12-06): Music is four bundled tracks, off until you turn it on, remembered in the browser | Calm, never sudden: it waits for a tap before it sounds, as browsers require. |
| D-028 (2026-12-06): slow frames lower the pixel ratio, a step at a time | Drawing fewer pixels is the one lever that helps every scene; the steps come back up slowly so they do not see-saw (docs/architecture.md, Frame time). |
| D-029 (2026-12-06): One person watches at most 100 places (`WATCHES_MAX`), checked in the app only | Appwrite cannot count a person's rows, and watches are written from the browser; all of them are read at once, so the read cap matches. Someone getting past the app only reads their own first 100. |
