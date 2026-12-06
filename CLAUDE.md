# syokspace

A web app where people fly a ship through the real universe and leave short
notes on stars, galaxies and stations. A tharabyte product. Phone first, online
only, Appwrite Cloud behind it.

## Non-negotiables

1. **Lowercase names.** syokspace and tharabyte are always lowercase, in code,
   copy, comments and commit messages.
2. **Calm, not a game.** No streaks, points, badges, likes, leaderboards or
   counters that rank people. Nothing counts a person.
3. **Appwrite is the only service.** Accounts, data, files and live updates go
   through Appwrite. No analytics, trackers, ad SDKs or third-party scripts.
   Fonts, icons and models are bundled, never loaded from another site.
4. **Secrets never enter the repo.** The Appwrite API key lives only in
   gitignored env files on the machine that needs it (`.env.develop`, chmod
   600). The browser gets the endpoint and project ID, nothing else. Never print
   a key in a log, a test, an error or a chat.
5. **Permissions live on the server.** Every table and bucket sets row or file
   permissions in Appwrite; the client is never trusted to hide anything. A
   private letter is unreadable to anyone but its writer and its recipient at
   the Appwrite level, not just in the UI.
6. **The design system is the source of the look.** Tokens and component
   classes come from the syokspace Design System (`docs/design.md`). A screen
   that is not in the Mockup canvas is drawn there first.
7. **Git writes only when the user asks.** Agents never run git writes (add,
   commit, push, branch, reset, stash, checkout). Work happens on a branch;
   `main` stays the released state.

## Stack

| Layer | Choice |
|---|---|
| App | SvelteKit 3 (Svelte 5 runes), TypeScript, Vite 8, `@sveltejs/adapter-node` |
| Hosting | Appwrite Sites (Singapore), SSR for share pages |
| Backend | Appwrite Cloud: Auth, TablesDB, Storage, Realtime (`appwrite` web SDK) |
| 3D | three.js 0.187, `three-mesh-bvh`, `postprocessing` |
| UI | Ark UI (`@ark-ui/svelte`) and Lucide (`@lucide/svelte`), both wrapped in `src/lib/components/` |
| Styles | Design-system tokens (`design/tokens.json`) and `sk-` classes, plain CSS |
| Font | Space Mono, bundled through `@fontsource/space-mono` |
| Tests | Vitest (node and browser projects), Playwright end-to-end |

## Version traps

- **Svelte 5 runes**: never `$:`, `writable`/`readable`, `export let`, `on:click`.
- **SvelteKit 3**: `$app/state`, never `$app/stores`. The library alias is
  `#lib/...` (package.json `imports`) with the file's extension
  (`#lib/limits.ts`); `$lib` does not exist. Env vars are declared in
  `src/env.ts` with `defineEnvVars` and read from `$app/env/public` or
  `$app/env/private`; `$env/static/*` does not exist.
- **Appwrite web SDK 29**: TablesDB (`tablesDB.listRows`, `createRow`) with
  object arguments; never the old `Databases` collection/document calls.
- **Ark UI**: read the Svelte tab or Context7 `/chakra-ui/ark`; never port React.
- **three.js**: addons from `three/addons/...`; never `three/examples/jsm`.

Look versioned APIs up (Context7, the Appwrite docs tool); never recall them.

## Architecture

- **The sky lives outside Svelte reactivity**: `src/lib/engine/` is plain
  TypeScript classes owning the renderer, mounted once by one component.
  Never one Svelte component per star, ship or label; never `$state` holding
  geometry.
- **The engine talks through events and a small command API**, not by reading
  Svelte state. UI state lives in `.svelte.ts` runes modules in `src/lib/state/`.
- **Data goes through `src/lib/data/`**: one module per table, typed rows,
  every Appwrite call in one place. Screens never import `appwrite` directly.
- **Components are presentational** (`src/lib/components/`): no Appwrite, no
  engine, no routing. Screens in `src/lib/screens/` and routes compose them.
- **Places are keys**, never coordinates, in stored data: `star:<hip>` or
  `star:<designation>`, `gal:<id>`, `gen:...`, `st:<id>`; parsed only by
  `src/lib/engine/places.ts` (sky) and `src/lib/data/places.ts` (adds stations).
- **Limits are named constants** in `src/lib/limits.ts` and enforced twice: in
  the UI and by Appwrite (column sizes, bucket limits, permissions).
- TypeScript only (no `.js` source but tooling config); one component per file.

## Where things live

```
design/            tokens.json and sk.css copied from the design system
docs/              architecture, data model, testing, decisions, design, credits
.ai/rules/         path-scoped rules (index.md maps them)
scripts/           tokens build, data pipeline (scripts/data/)
src/lib/engine/    universe, renderer, ship, flight (plain TS)
src/lib/data/      Appwrite access, one module per table
src/lib/state/     runes modules shared by screens
src/lib/components/  presentational Svelte components (sk- classes)
src/lib/screens/   screens composed from components
src/routes/        SvelteKit routes
static/            star and galaxy data, models, audio
prototype/         the test build, for reference only; never imported
```

## Before editing

Read `.ai/rules/index.md` and every rule whose globs cover the paths in scope,
and `grep -rin '<keyword>' .ai/rules`. All build work follows
`.claude/skills/build-step/SKILL.md` (commands, tests, gates).
