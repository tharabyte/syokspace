# Design system

The syokspace Design System artifact is the source of the look; `docs/design.md`
has its link and the sync steps. The repo holds copies, never forks.

## Files
| File | Holds | Edited |
|---|---|---|
| `design/tokens.json` | every token value, one theme (Night) | only by syncing from the design system |
| `design/sk.css` | every `sk-` component class | only by syncing from the design system |
| `src/lib/styles/tokens.css` | CSS custom properties | generated: `npm run tokens` |
| `src/lib/styles/sk.css` | the component classes the app loads | generated: `npm run tokens` copies it |
| `src/lib/styles/app.css` | page reset and font faces | by hand, tokens only |

`tokens.test.ts` fails when the generated files are stale.

## Token rules
- **No literal values** (hex, `rgb()`, `rgba()`, `px` sizes, one-off shadows) in
  `.svelte` or `.css` outside the generated files; use `var(--token)`. Layout
  numbers that are not design values (a 0, a 100%, a flex basis) are fine.
  `no-literals.test.ts` enforces it.
- A missing value is a new token in the design system first, then a sync.
- The engine's colours (star tint, line colours) read the same tokens through
  `src/lib/engine/palette.ts`, never their own hex.

## The look
- The sky is the page: panels are glass over the 3D view; the middle of the screen stays clear.
- Colour means one thing each: gold is starlight and the one action, blue
  (`reply`) is replies, cyan (`link`) is links, ice is stations and you,
  lavender (`letter`) is letters, `danger` removes. They never swap.
- No coloured line on one side of a box (no left-border accents): a quote, reply
  or thread is a tinted rounded block or an indent.
- Each fact once per view: if the panel says "25 ly", nothing else repeats it.
- A note that just arrived gets a soft gold fill that fades out, never a ring.
- Phone first. Layout follows the `.sk-app` container: phone under 600, tablet
  600 to 1023, desktop from 1024 (`@container app`). Touch targets 44px below desktop.

## Components
- `src/lib/components/` wraps the `sk-` classes: a component renders the
  design-system markup and takes props; it never restyles a class with
  `:global()`. Variants are props (string unions), not one-off styles.
- Presentational only: no Appwrite, no engine, no navigation calls.
- Ark UI is imported only inside `src/lib/components/`; Lucide icons only
  through `Icon.svelte`. Icons are line icons, 2px stroke; the spark is the one filled mark.
- Keyboard reachable with the `shadow-focus` ring; dialogs trap focus and close on Escape.
- A new component: add it to the design system first, then a row in the
  inventory below.
- Scrollbars are the design system's (`sk-scrollbars` on `<html>`), never the
  native ones; never turn them off or restyle them per screen.
- Any list or dropdown that can be long, or that holds people, places, notes
  or time zones, is searchable, and its search covers every item (reading on
  past what is loaded), not the first N.
- Two to four fixed options use the segmented control (`sk-seg`, `Tabs`), not
  a dropdown.

## Inventory
| Component | What it is |
|---|---|
| `Icon` | Lucide line icon by name, or the filled spark; the only Lucide import (stations: `station` hexagon; letters: `letter`, `letterOpen`, `lock`; `plus`, `next`, `down`, `calendar`; settings: `settings` gear, `keyboard`, `book`, `signIn`, `signOut`, `music`, `skip`, `muted`; `more` dots; `handOver`, Lucide `arrow-right-left`, for handing over a station); `tint` ice colours a line icon (the station toast) |
| `Brand` | `sk-brand`: the spark and the word, a link home; `onclick` takes a plain click (flies home) and leaves the link for no-JS and new tabs |
| `Button` | `sk-btn` with `variant` (primary, ghost, glass, quiet, danger, quiet-danger: Delete my account), `size`, `block`; a glass button with `aria-pressed` true shows on (Notes while the feed is open); `reason` is a button that cannot be pressed yet: `aria-disabled="true"` (still focusable), clicks do nothing, and the `sk-reason` line right under it, named by `aria-describedby` |
| `IconButton` | `sk-iconbtn`: one icon, an `aria-label`, `glass`, `on`, `disabled` and a dot for something new; `pressed` sets `aria-pressed` and turns it gold (`sk-iconbtn--on`: watching, music on) |
| `TopBar` | `sk-top`: `arrive` (brand, and Sign in when `onSignIn` is given) or `fly` (brand, search, Notes, Take me somewhere, sound, Settings, you; Settings is there for guests too); `search` takes the live field, `notesOn` presses Notes; `onHome` makes the brand fly home; `muted` turns the sound button into Sound muted, unmute (the muted icon, not a toggle) |
| `WhereCard` | `sk-where`: the nearest place and one second line |
| `FlightPad` | `sk-flight`: throttle gauge (a slider: drag or arrow keys), mode in words, reading, Stop |
| `Stick` | `sk-stick`: touch thumb stick, reports x and y in -1..1 while held, 0, 0 on release |
| `Dock` | `sk-dock`: phone bar with Notes, Somewhere, Write |
| `Loader` | `sk-loader`: orbit, name, one bar, steps done, now and pending; failed line and Try again |
| `Toast` | `sk-toast`: one line (a part of it bold) and at most one action; `variant` link (`sk-toast--link`) for a link you carry, station (the station mark in ice) for a station handed to you |
| `Dialog` | `sk-dialog` in a centred, blurred-scrim frame with the brand; Ark UI dialog: focus trapped, named by its `sk-h2` heading, Close and Escape when `closable`; `closeMark={false}` drops the X but keeps Escape; `eyebrow` sits over the title (Step 1 of 2); `body` is a long middle (`sk-dialog__body`) that scrolls while the title and `actions` (`sk-dialog__actions`) stay |
| `Field` | `sk-field`: label, input, hint; an error replaces the hint (`sk-field__error`) and sets `aria-invalid`, which turns the border `danger` |
| `HuePicker` | `sk-hues`: radio group of the eight `HUES`, one tab stop, arrow keys, Home and End move and pick |
| `Avatar` | `sk-avatar`: first letter in the person's hue, `size` (sm, md, lg), `me` ring; hidden from screen readers |
| `Panel` | `sk-panel`: named region with grab, head, body and an optional foot; `size` (auto, tall, full); Close and/or Back (a step inside another panel); takes focus on open, gives it back without scrolling, Escape goes back or closes; `locked` turns Close, Back and Escape off while something must finish; with no head and `takeFocus` false it is a bare sheet (phone search results); `closed` puts `sk-panel__closed` (a lock and why, "Replies are closed.") in the foot's place |
| `NoteCard` | `sk-note`: avatar, who, meta, words with their line breaks, photo, `sk-linkref` chips, Reply (with the count), Link and More (`onMore`, the dots, last); `mine`, `arrived`; `onOpen` makes the words open the note (the feed); `removed` is `sk-note--removed`: "This note was removed." and Reply only with its count, no head, photo, links, Link or More; `label` names a removed card (How it will show) |
| `ReplyItem` | `sk-reply`: one reply in a thread, a tinted block |
| `LinkChip` | `sk-linkref`: "Links to <b>Altair</b>", not a button (the note being written) |
| `Row` | `sk-row`: mark (star, link, reply, station, letter) or a `person` `Avatar` in its place, title, quiet line, end; `role` adds an `sk-role` chip (Keeps it), `go` a chevron (opens a panel); `selected` ticks it and sets `aria-pressed`; mark `plain` is an icon with no tint (Settings rows); `action` puts a control in the end (Edit, Stop watching); with no `onclick` it is a plain `div`, not a button |
| `Toggle` | `sk-toggle`: a switch (`role="switch"`, `aria-checked`) with its label and a quiet hint, words on the left (Music) |
| `Tabs` | `sk-seg` as a tab list: one tab stop, arrow keys, Home and End, `aria-controls` its panel |
| `ChoiceCards` | `sk-picks` / `sk-pick`: a radio group of a few things picked by picture (a station model), three across, the chosen one gold; one tab stop, arrow keys, Home and End move and pick |
| `Segmented` | `sk-seg` as a radio group; `sk-seg--described` with `sk-seg__sub` when its options carry one quiet line each (Public / Private); one tab stop, arrow keys |
| `Select` | `sk-select` in an `sk-field`: a button with the choice (its avatar or icon, and its quiet line, the @handle) or a placeholder, opening `sk-results--float` with an `sk-select__search` combobox over a listbox of `sk-row` options; `onQuery` hands the search out (people search) instead of filtering; arrow keys, Enter, Escape, `sk-select__none` when nothing matches |
| `Faces` | `sk-faces`: a few `Avatar`s (at most five), one image named by its label; never a count |
| `LetterCard` | `sk-letter`: seal (`lock` sealed, open envelope opened), bold title, the `when` line (none when the title says it), words and photo once opened, and its actions |
| `SearchBox` | `sk-search__box` with a named search input |
| `SearchField` | `sk-search`: the top bar's combobox, `/` focuses it; arrow keys, Enter, Escape; holds the floating results |
| `SearchResults` | `sk-results` holding a listbox in groups (Places, People): place rows with a mark, people with their `Avatar`; `sk-results--float` under the field, `sk-results--flat` in a sheet; a `role=status` beside the listbox says what was found (unseen) or shows the `Empty` when nothing is |
| `Composer` | `sk-composer`: named text area, the rule and what is left (`near` turns it gold), and what goes with the words |
| `Attach` | `sk-attach`: a picked photo, its size and Take it off; `error` tints it |
| `Empty` | `sk-empty`: an icon, what is not here, what to do |
| `SettingsGroup` | `sk-set`: an `h3` heading (`sk-set__title`) over one tinted list (`sk-set__list`) of `Toggle`s, `Row`s and `sk-set__item` controls (Detail), an optional `sk-set__hint` (text or snippet; `hintDesktop` shows it on desktop only) and a quiet `sk-set__more` button (`more.danger` for Delete my account); `list={false}` for content with its own layout (`KeyList`); `label` names a group with no heading |
| `NowPlaying` | `sk-playing`: under the Music switch, the track and who made it, and Next |
| `KeyList` | `sk-keys`: a `dl` of what each key, button or gesture does on one device; keys as `sk-kbd sk-kbd--cap`, gestures as `sk-keys__gesture` |
| `Credit` | `sk-credit`: what we used, who made it and where from (a plain link), `changed` a quiet line that we converted it, and its licence (`sk-credit__licence`, a link to its text with `licenceHref`) |
| `Bullets` | `sk-bullets`: a short plain list with dots; `danger` dots for what will be removed |

Design-system classes not yet wrapped:
| Class | What it is | Wrap in |
|---|---|---|
| `sk-menu` | a few actions under the button that owns them: `sk-menu` wraps the trigger (`aria-haspopup="menu"`, `aria-expanded`) and `sk-menu__list` (`role="menu"`, under the trigger with right edges lined up; `sk-menu__list--start` lines up the left); `sk-menu__item` (`role="menuitem"`, focus ring), `sk-menu__item--danger` for Delete, last; `sk-menu--end` pushes it to the end of its row. More shows only on your own note or reply, never someone else's or a removed note; no Report yet | `Menu` (focus to the first item on open, arrow keys, Escape gives focus back to the trigger) |
