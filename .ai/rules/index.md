# Rules index

Before editing, read every rule file whose globs cover the paths in scope, then
`grep -rin '<keyword>' .ai/rules` for what a path match misses.
A new rule is durable, non-obvious and scoped: register it here, a heading and a few short lines.

| Rule file | Globs |
|---|---|
| `design-system.md` | `design/**`, `src/lib/components/**`, `src/lib/screens/**`, `src/lib/styles/**`, `src/routes/**/*.svelte`, `scripts/tokens*.ts` |
| `engine.md` | `src/lib/engine/**`, `src/lib/state/sky*.ts`, `src/routes/+page.svelte`, `static/data/**`, `scripts/data/**` |
| `appwrite.md` | `src/lib/data/**`, `src/lib/server/**`, `appwrite/**`, `src/hooks*.ts`, `.env*` |
| `copy.md` | `src/lib/i18n/**`, `**/*.svelte`, `docs/**` |
| `testing.md` | `**/*.test.ts`, `**/*.spec.ts`, `**/*.e2e.ts`, `tests/**`, `vite.config.ts`, `playwright.config.ts` |
