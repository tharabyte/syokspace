# Engine

`src/lib/engine/` draws the universe: plain TypeScript classes around one
three.js renderer. The test build in `prototype/src/engine` is the reference
for how it looks and moves; port from it, do not import it.

## Outside reactivity
- One `SkySession` (`src/lib/state/sky.svelte.ts`) owns the engine; the home
  route gives it the canvas in `onMount` and disposes it in cleanup. The engine never imports Svelte, `$state` never holds geometry, positions or
  three.js objects, and no `{#each}` renders stars, ships or labels.
- The engine reports through typed events (`EngineEvents` in
  `engine/api.ts`); the UI sends commands through `EngineCommands`. Labels
  in the sky are DOM elements the engine positions itself, in one layer.

## Units and places
- Universe positions are parsecs in double precision on the CPU; the GPU sees
  positions relative to the camera (relative-to-eye), never absolute.
- Stored data names places by key (`star:<hip>` or `star:<designation>`, `gal:<id>`, `gen:s…`/`gen:g…`,
  `st:<id>`), never coordinates. The generated universe is seeded and the same
  for everyone: a change to the generator changes every generated place's key
  and is a breaking change (raise it).
- Distances shown to people are light years; one formatter, `formatDistance`.

## Frames
- Work per frame is bounded: no allocation in the render loop (reuse vectors),
  no per-frame Appwrite or DOM queries.
- `prefers-reduced-motion` stops camera shake, galaxy crossing effects and the
  loader's orbit.
- Phones: device pixel ratio capped at 2; the engine reports frame time and
  lowers detail rather than dropping frames.

## Data files
`static/data/` is built by `scripts/data/` from the catalogues listed in
`docs/credits/`. A format change there updates the reader and its test in the
same change.
