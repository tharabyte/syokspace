# Design

| Artifact | Link |
|---|---|
| Planning doc (vision, features, decisions, open questions, Build plan) | https://claude.ai/artifact/89gPykEXErEeBWnbzXHg2M |
| syokspace Design System | https://claude.ai/artifact/5mbkyM4QJqnKaVk8K9rADC |
| syokspace Mockup | https://claude.ai/artifact/1aWZFgL8updyawQDGhKh1n |

The design system holds every token (`project/tokens.json`) and every component
class (`project/components/bundle.css`, prefix `sk-`). The Mockup canvas draws
each screen at phone (390), tablet (820) and desktop (1440) width from the same
markup, using only those classes.

## Sync into the app

1. Change the design system (its page, or ask Claude).
2. Copy its `project/tokens.json` to `design/tokens.json` and
   `project/components/bundle.css` to `design/sk.css`; note the design
   system's version in `design/VERSION`.
3. `npm run tokens` regenerates `src/lib/styles/tokens.css` and `sk.css`.
4. Gates, then look at the changed screens.

The sync is a deliberate step, never automatic. The app never edits the copies
in `design/`.
