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
