# Stations Implementation Plan

> Built 2026-12-06. Kept as a record of how stations were put together.

**Goal:** Add stations: invitation-only community homes in the sky (public or private) with a members-only board, pins, letters between members, photos, gatherings and the members' constellation.

**Architecture:** A station is a new kind of place with key `st:<id>`, registered in the universe as a `StationBody` beside a host star. Station notes are ordinary `Note`s whose `star` is the station key, so cards, the note pop-up, replies, lights and tags work unchanged; visibility and "stays inside the station" are enforced in `canSee` and the existing feed/path/limit filters. Station data (members, roles, pins, invites, gatherings) lives in a new store module; a new `StationPanel` replaces `StarPanel` when an `st:` key is selected; a small `Stations` renderer draws the station model in the ship scene when you are at it.

**Tech Stack:** Svelte 5 (runes), TypeScript, three 0.187, bits-ui 2.24, Vite 8, browser localStorage. No unit-test framework: tests are puppeteer-core scripts driving localhost:5199 through `window.syok` (dev only), the project's established practice.

**Spec:** `docs/design/2026-12-06-stations.md`

## Global Constraints

- Station keys are `st:<id>`; nothing else may use the `st:` prefix.
- Invitation only. No join button, no public list of stations to join.
- Private stations: invisible to non-members everywhere (map, search, labels, markers, feed, paths, traveller pages, links, letters).
- Station notes stay inside the station panel: not in the Notes feed, traveller pages/paths, "tonight's note", "on this day", watched places; they do not count toward `DAILY_LIMIT` (5).
- Letters only at stations, only to a member of that station. Star composer loses "For someone". Existing star letters stay readable; no new ones.
- Replies: one level, to notes only, live with their note. Only notes link; station notes link only within the same station.
- Visitors to a public station may read and leave a light; no reply, no Link, no composer.
- Linking starts from the note you are reading (Link opens a list of your own notes). Station notes link only within their station.
- Member limit 30. Roles: founder; members; founder can grant a member `invite` and `pin`.
- Photos: station notes only, one per note, shrunk to max 640 px JPEG (quality 0.7), at most 6 photos per station in the test build.
- Gatherings: one-off or weekly; "Gathering now" lasts 60 minutes.
- UI rules: no left-border accents; each fact shown once per view; replies and links in blue shades; no streaks, points, badges or status; no em dashes in copy.
- Not a git repository: no commit steps. After each task run `npx svelte-check --tsconfig ./tsconfig.app.json` (expect 0 errors, 0 warnings) and `npm run build` (expect "built in").

## Review Focus

1. A non-member who has a link or key to a private station (shared URL `?place=st:…`, an old journey, a link line) must see nothing: no panel, no marker, no label, no note text. Test in Task 2 and Task 4.
2. A member removed from (or leaving) a station keeps letters already addressed to them, but loses the board; their own notes stay on the board under their name. Test in Task 7.
3. Switching public → private while a visitor has the panel open closes it for them and removes the marker at once. Test in Task 7.
4. Linking: the Link list on a star note never offers your station notes; on a station note (as a member) it offers only your notes in that station. Test in Task 2.
5. Storage full when adding a photo: a clear message ("This station has no room for more photos in the test build."), and the note still posts without it. Test in Task 8.

---

## File Structure

- Create `src/lib/stations.svelte.ts`: Station types, store (`stations`, persistence), membership, roles, invites, pins, gatherings, visibility helpers, body registration.
- Create `src/lib/mockStations.ts`: sample stations, members, board notes, pins; the private station that invites you.
- Create `src/engine/Stations.ts`: the station model (one of five CC BY 4.0 models in `public/models/stations`) drawn in the ship scene when near.
- Create `src/components/StationPanel.svelte`: header, About-style members dialog, board (pins first), composer (note, letter, photo), invites, settings for founder.
- Create `src/components/FoundStation.svelte`: dialog to build a station at the current star.
- Create `src/components/PhotoPick.svelte`: choose, shrink and preview one photo.
- Modify `src/universe/Universe.ts` (`Body` union, `body()` for `st:`), `src/engine/Engine.ts` (`arriveDistance`, labels, markers, ship-scene hook), `src/lib/notes.svelte.ts` (Note `photo?`, `canSee`, limits, letters, links, feed filters), `src/lib/journey.svelte.ts` (paths skip stations), `src/lib/mock.ts` (drop star letters), `src/App.svelte` (route `st:` to StationPanel, markers, constellation), `src/components/StarPanel.svelte` (remove "For someone", add "Build a station here"), `NoteCard.svelte` (photo, visitor rules, Pin), `NotePopup.svelte` (visitor rules), `Profile.svelte` (Stations tab), `WelcomeBack.svelte` (invites, gatherings), `TravellerPage.svelte` (public stations list), `NotesFeed.svelte`, `TopBar.svelte` (search finds public stations by name).
- Tests: `/private/tmp/claude-501/s/346289097616/scratchpad/drive/st-<n>.mjs`, one per task, same launch boilerplate as `letters.mjs` (signed in as `me-t`, `syok.introSeen` and `syok.demoLetter` set).

---

### Task 1: Station store and place in the universe

**Files:**
- Create: `src/lib/stations.svelte.ts`, `src/lib/mockStations.ts`
- Modify: `src/universe/Universe.ts:38,195-202`, `src/App.svelte` (dev `window.syok` gets `stations`)
- Test: `st-1.mjs`

**Interfaces:**
- Produces:
  - `type StationModel = 'gangut' | 'rotor' | 'a12' | 'round' | 'colony'`
  - `type StationLook = { model: StationModel; hue: number }`
  - `interface Station { id: string; key: string /* 'st:'+id */; name: string; host: string /* star key */; founder: string; members: string[]; can: Record<string, ('invite' | 'pin')[]>; visibility: 'public' | 'private'; look: StationLook; pins: string[]; invites: { to: string; by: string; at: number }[]; gatherings: Gathering[]; createdAt: number }`
  - `interface Gathering { id: string; by: string; at: number; weekly: boolean }`
  - `interface StationBody { kind: 'station'; key: string; name: string; pos: THREE.Vector3; host: string; real: false }` added to `Body`.
  - `stations: { list: Station[] }` ($state), persisted under `syok.stations` (only stations the user founded or changed; samples rebuilt from `mockStations`).
  - `stationOf(key: string): Station | undefined`, `isStationKey(key: string): boolean`
  - `isMember(s: Station, personId?: string): boolean` (defaults to `store.me?.id`)
  - `canSeeStation(s: Station): boolean` (public, or member)
  - `myStations(): Station[]`
  - `registerStationBodies(universe: Universe): void`: puts a `StationBody` in `universe.known` for every station; position = host star pos + offset of `0.6 * arriveDistance(host)` along a direction hashed from the id.
- `Universe.body('st:…')` returns `known.get(key)`; nothing new needed beyond the union, but every `switch`/`kind ===` site must compile.

- [ ] **Step 1: Write the failing test** `st-1.mjs`: after load, `window.syok.stations.list.length >= 4`; at least one public and one private sample; `window.syok.world.universe.body(publicKey).kind === 'station'`; its distance to its host star `> 0` and `< arriveDistance(host)`.
- [ ] **Step 2: Run** `node st-1.mjs`; expect failure (`stations` undefined).
- [ ] **Step 3: Implement** types, store, persistence, `registerStationBodies`, `Body` union; samples in `mockStations.ts`: 4 public (6 to 14 sample members each, 8 to 20 board notes each, 1 to 2 pins) and 1 private, all members sample people from `sky.authors`. Call `registerStationBodies` from `initNotes` after the sky is built.
- [ ] **Step 4: Run** `node st-1.mjs`; expect all assertions true, "no errors". svelte-check 0/0.

### Task 2: Station notes, visibility and "stays inside"

**Files:**
- Modify: `src/lib/notes.svelte.ts` (`canSee`, `post`, `writtenToday`, `visibleNotes`, `tonightsNote`, `onThisDay`, `watchedPlaces`, `link`), `src/lib/journey.svelte.ts:24-26`, `src/components/NotesFeed.svelte`, `src/components/TravellerPage.svelte`, `src/components/NoteCard.svelte` (`canLink`, `linkable`)
- Test: `st-2.mjs`

**Interfaces:**
- Consumes: `stationOf`, `canSeeStation`, `isMember`, `isStationKey` (Task 1)
- Produces:
  - `canSee(n)`: also false when `isStationKey(n.star)` and the station is missing or `!canSeeStation`.
  - `inSky(n: Note): boolean`: true when `!isStationKey(n.star)`; used by feed, paths, tonight, on this day, watched, daily limit.
  - `canWriteAt(key: string): boolean`: stars: signed in; stations: member.
  - `post()` refuses `'Only members can write here.'` when `!canWriteAt(star)`; daily limit counts only `inSky` notes.
  - `link()` refuses `'Station notes link only within their station.'` when exactly one side is a station note or they are different stations.

- [ ] **Step 1: Write the failing test** `st-2.mjs` asserting:
  - signed out: no note of the private sample station in `visibleNotes()`; `.notes-feed` shows none of the public station's note ids;
  - `pathOf(member)` contains no `st:` notes;
  - posting 5 notes to your own station leaves `writtenToday()` at 0 for stars (seed via `window.syok`);
  - Review Focus 1: `ui.selected = privateKey` while not a member renders no `.panel` text from that station;
  - Review Focus 4: with a star note and a station note of yours, the Link list on someone's star note shows only the star note; as a member, the Link list on a station note shows only your notes in that station; visitors get no Link.
- [ ] **Step 2: Run**; expect failures.
- [ ] **Step 3: Implement** the interfaces above; expose `inSky` and `canWriteAt` on `window.syok` for tests.
- [ ] **Step 4: Run**; all pass; svelte-check 0/0.

### Task 3: Station in the sky: marker, label, arrival, model

**Files:**
- Create: `src/engine/Stations.ts`
- Modify: `src/engine/Engine.ts` (`arriveDistance` station case, `bodyLabel` station case, ship-scene update hook, `setStations(list)`), `src/App.svelte` (feed visible stations to the engine; markers for stations with a "station" state)
- Test: `st-3.mjs`

**Interfaces:**
- Produces:
  - `Engine.setStations(list: { key: string; name: string; hue: number; model: StationModel }[]): void`; only stations the user can see are passed.
  - `arriveDistance(station) = 4e-14` pc (about 1.2 km); `isAt`/`flyTo`/`jumpTo` work unchanged.
  - `class Stations { constructor(scene: THREE.Scene); set(list); update(ship: THREE.Vector3, toShip: THREE.Quaternion): void }`: when the ship is within `40 * arriveDistance` of a station, draw its model in the ship scene at `dir * clamp(trueDistance / arrive * 900, 300, 2000)` ship units, fading out from `10×` to `40×` arrive distance. Model loaded from `public/models/stations/<file>.glb` (gangut-space-hub, rotor-nexus, station-a12, giant-round-spacestation, ancient-colony-ship; meshopt, so the loader needs `MeshoptDecoder`), scaled to about 120 ship units across, turning slowly; its lit parts take `look.hue`.
  - Label text: the station's name (public, or member); marker uses state 5 "station" (new colour in the marker shader: the station hue).
- Model choice: the five Set B stations, credited in the Controls and credits panel next to the ships (authors in `docs/models/CREDITS.md`).

- [ ] **Step 1: Write the failing test** `st-3.mjs`: `engine.setStations` exists; after `jumpTo(publicKey)`, `engine.isAt(publicKey)` is true, a `.label` with the station name is on screen, and the ship scene contains an object named `station:<id>` that is visible; signed out, the private station has no label and no object. Screenshot `shots/st-3.png` for a look.
- [ ] **Step 2: Run**; expect failure.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**; pass; look at the screenshot (model readable, not huge, not clipping the ship); svelte-check 0/0.

### Task 4: Station panel: board, visitors, members

**Files:**
- Create: `src/components/StationPanel.svelte`
- Modify: `src/App.svelte` (render `StationPanel` instead of `StarPanel` for `st:` keys; Escape and inset as for the place panel), `src/components/NoteCard.svelte`, `src/components/NotePopup.svelte`, `src/components/TopBar.svelte` (search finds visible stations by name)
- Test: `st-4.mjs`

**Interfaces:**
- Consumes: Task 1 and 2 helpers.
- Produces: `StationPanel` props `{ key: string }`. Layout, top to bottom:
  - eyebrow "STATION" + pill "You are here" / "Flying there" (as StarPanel), name, line "Public · near {host name}" or "Private · near {host name}"; buttons: Members (opens a dialog listing members with avatar, name, @handle, "founder"; founder sees Remove and the invite/pin toggles), Fly here (if not here).
  - "Gathering now" line or "Next gathering: Sunday 9pm" (Task 7) shown once.
  - Board: pinned notes first under a small "Pinned" heading, then the rest newest first; compact cards open the note pop-up.
  - Composer (members only): note, "For someone" (members only list), photo (Task 8). Visitors see no composer and one line: "Only members write here."
- NoteCard/NotePopup: on a station note, visitors get Light only (no Reply, no Link, no Share of private).

- [ ] **Step 1: Write the failing test** `st-4.mjs`: as visitor of a public station: panel shows its name, board cards, no textarea, "Only members write here."; pop-up of a board note has no reply box; leaving a light works. As member (add `me-t` to a sample station through `window.syok`): textarea present, posting adds a card at the top of the non-pinned list; search "{station name}" in TopBar finds it; search the private station's name signed out finds nothing.
- [ ] **Step 2: Run**; expect failure.
- [ ] **Step 3: Implement.** Sample members of stations you can see leave a board note or a reply now and then (reuse the live-notes timer in `initNotes`, about one in four live notes goes to a station board you are a member of).
- [ ] **Step 4: Run**; pass; screenshot the panel; check no left borders and no repeated facts; svelte-check 0/0.

### Task 5: Founding a station and invites

**Files:**
- Create: `src/components/FoundStation.svelte`
- Modify: `src/components/StarPanel.svelte` (a "Build a station here" button in the About area, signed in only), `src/lib/stations.svelte.ts`, `src/components/Profile.svelte` (Stations tab after Letters), `src/components/WelcomeBack.svelte`, `src/components/Hud.svelte` (badge adds pending invites)
- Test: `st-5.mjs`

**Interfaces:**
- Produces:
  - `foundStation(host: string, name: string, visibility: 'public' | 'private', look: StationLook): Station` (name 2 to 40 chars, trimmed; founder = me; key registered; panel opens on it).
  - `invite(s: Station, personId: string): { ok: true } | { ok: false; reason: string }` (needs founder or `can.invite`; refuses at 30 members, existing members, pending invites).
  - `acceptInvite(stationId: string)`, `declineInvite(stationId: string)`, `pendingInvites(): Station[]` (invites to me).
  - Sample people accept an invite after 20 to 60 s (`setTimeout`, toast "@x joined {name}.").
- FoundStation dialog fields: name, Public / Private chips with one line each explaining who sees it, model (5 choices, each with a small still image), colour (6 hues). Button "Build station".
- Profile "Stations" tab: invites first (Accept / Decline), then your stations (name, public/private, member count) opening the station.

- [ ] **Step 1: Write the failing test** `st-5.mjs`: build a private station at the current star; it appears in Profile > Stations and opens its panel; invite `@` a sample person via the members dialog's invite field (uses `findPeople`); after up to 70 s they are a member; a sample invite to me shows in Welcome back and the badge; Accept makes the board writable.
- [ ] **Step 2: Run**; expect failure.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**; pass; svelte-check 0/0.

### Task 6: Letters move to stations

**Files:**
- Modify: `src/components/StarPanel.svelte` (remove "For someone" and its state), `src/components/StationPanel.svelte` (letter option: To picker limited to members except me), `src/lib/notes.svelte.ts` (`post` refuses letters not at a station or to a non-member: "Letters can only be left at a station, for one of its members."; remove `scheduleDemoLetter`), `src/lib/mock.ts` (remove sample star letters), `src/lib/mockStations.ts` (the private sample station invites you 45 s after sign-in and, once you accept, a member leaves you a letter there)
- Test: `st-6.mjs`

**Interfaces:**
- Consumes: Task 1, 2, 4, 5.
- Produces: letters keep `to`, `private`, `opensAt`, `openLetter`, Letters tab, envelope block; only where they can be written changes.

- [ ] **Step 1: Write the failing test** `st-6.mjs`: star panel has no "For someone"; an old star letter saved in `syok.notes` before load is still readable by its recipient; in your station, write "Only them" to a member: card says "To @x · private"; `post` of a letter to a non-member returns the refusal; the sample private station's invite arrives, accept, then a letter for you is in Profile > Letters with "Fly there" until you are at the station.
- [ ] **Step 2: Run**; expect failure.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**; pass; svelte-check 0/0.

### Task 7: Pins, gatherings, station settings, leaving

**Files:**
- Modify: `src/lib/stations.svelte.ts`, `src/components/StationPanel.svelte`, `src/components/NoteCard.svelte` (Pin / Unpin in the "⋯" menu for founder or `can.pin`), `src/components/WelcomeBack.svelte`, `src/engine/Travellers.ts` (spawn given members' ships near the station during a gathering)
- Test: `st-7.mjs`

**Interfaces:**
- Produces:
  - `pin(s, noteId)`, `unpin(s, noteId)` (max 3 pins; refusal "Unpin one first: a station keeps 3 pins.")
  - `setGathering(s, at: number, weekly: boolean)`, `cancelGathering(s, id)`, `gatheringNow(s, now?): Gathering | undefined` (within 60 min after `at`, weekly repeats every 7 days), `nextGathering(s, now?)`.
  - `leave(s)`, `removeMember(s, personId)`, `handOver(s, personId)`, `closeStation(s)` (founder; confirm dialog), `setVisibility(s, v)` (private → public asks to confirm: "Anyone will be able to read this board."), `rename(s, name)`, `moveTo(s, hostKey)`.
  - `Travellers.gather(people: { name: string; handle: string; hue: number }[], around: THREE.Vector3)`.
  - `hereNow(s): Person[]`: members at the station now (you when `isAt`, sample members chosen per 10-minute window from a hash); the panel shows their avatars in one row "Here now".
- A toast "Gathering now at {name}" when one starts while the app is open (checked every 30 s).

- [ ] **Step 1: Write the failing test** `st-7.mjs`: pin 3 notes, the 4th is refused; set a gathering 1 minute ago: panel shows "Gathering now", Welcome back lists it, member ships appear near the station when you are there; Review Focus 2: remove a member who has a letter: the letter stays in their (simulated) letters list, their board notes remain; Review Focus 3: switch public → private as founder while signed in as a visitor in a second page context: visitor's panel closes and marker goes.
- [ ] **Step 2: Run**; expect failure.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**; pass; svelte-check 0/0.

### Task 8: Photos on station notes

**Files:**
- Create: `src/components/PhotoPick.svelte`
- Modify: `src/lib/notes.svelte.ts` (`Note.photo?: string` data URL; `post(..., photo?)` only at stations; storage key `syok.photos` keyed by note id so notes stay small), `src/components/StationPanel.svelte`, `src/components/NoteCard.svelte` (photo shown in full cards and the pop-up; compact cards show a small thumbnail), `src/lib/mockStations.ts` (a few sample photos made in code on a canvas: soft gradients, no external images)
- Test: `st-8.mjs`

**Interfaces:**
- Produces: `shrinkPhoto(file: File): Promise<string>` (max side 640, JPEG 0.7); `photoOf(noteId: string): string | undefined`; refusal at 6 photos per station: "This station holds 6 photos in the test build."

- [ ] **Step 1: Write the failing test** `st-8.mjs`: upload a generated 2000×1500 PNG through the file input; preview shows; posted note's photo is ≤ 640 px on its long side; star composer has no photo button; 7th photo refused; Review Focus 5: fill localStorage, then post with a photo: message "This station has no room for more photos in the test build." and the note posts without it.
- [ ] **Step 2: Run**; expect failure.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**; pass; svelte-check 0/0.

### Task 9: The station's constellation and traveller pages

**Files:**
- Modify: `src/App.svelte` (constellation effect: when a station panel is open, draw each member's open path in their hue, max 30), `src/engine/Engine.ts` (`setConstellations(list: { hue: number; keys: string[] }[])`, replacing the single path line when given), `src/components/TravellerPage.svelte` (a "Stations" line listing public stations they belong to, plus private ones you share), `docs/design/2026-12-06-stations.md` (mark built), memory `syokspace-reset.md`
- Test: `st-9.mjs`

**Interfaces:**
- Consumes: `pathOf`, `pathOpen` (journey), `pilotHue`.
- Produces: `Engine.setConstellations`.

- [ ] **Step 1: Write the failing test** `st-9.mjs`: open a public station: engine reports one constellation per member whose path is open, none for members with it off; traveller page of a member lists the station; of a private-station member (signed out) lists nothing private.
- [ ] **Step 2: Run**; expect failure.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all** `st-1.mjs` to `st-9.mjs` plus `letters.mjs`, `linknew.mjs`, `replyhome.mjs`, `ships2.mjs`; all pass, "no errors"; `npm run build` passes.
