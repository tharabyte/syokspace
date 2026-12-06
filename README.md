# syokspace

Fly a ship through the universe and leave notes on stars and galaxies. Nobody owns
one; anyone can write on any of them.

- **Replies** talk to the person who wrote a note. A reply left somewhere else is
  joined to the note by a gold dotted line with a pulse.
- **Links** say two notes belong together, without starting a conversation: a thin
  blue dotted line. Links chain into trails across the sky.
- **Finding notes:** places with notes glow warm from any distance; the Notes
  panel lists recent notes and the ones near you.
- **Sharing:** every note and place has a link (`#n/<note>` or `#at/<place>`) that
  opens syokspace right there, no flight.
- **Planets** are places to visit, not to write on: the Solar System's (with the
  Moon and five dwarf planets) at today's positions, every confirmed exoplanet
  around its real star, and a generated system for every other star in any galaxy.

See `docs/design/2026-12-06-notes-direction.md` for what was agreed and why.

Real data where it exists, generated beyond it:

- **Stars near the Sun** (about 2,000 light years) are real, from the HYG catalogue.
- **Galaxies** out to about 300 million light years are real, from two surveys.
- **Everything else** is generated from a seed, so it is the same for everyone
  and stays put: stars inside the Milky Way follow a model of its measured shape,
  stars inside other galaxies follow theirs, and past the surveys galaxies are laid
  along a generated cosmic web. Notes on generated places keep working.

**This is a test build** for trying the idea before writing proper requirements.
Notes, sign-in and replies live in the browser (localStorage). There is no backend.

## Run it

```sh
npm install
npm run dev
```

## Flying

W / S or scroll for throttle, drag or A / D / arrows to steer, Q / E to roll,
Shift to boost, Space to stop, right-drag to look around the ship, V for the next
ship, M for sound. Click a star or
galaxy to open it, F to fly there on autopilot, H to fly home. On touch: drag to
steer, + / − or pinch for throttle. Crossing a galaxy's edge, in or out, is marked
with its own moment: the view widens, a soft swell plays and the galaxy is named.

Speed follows what is around you: slow near a star, faster between stars, much
faster between galaxies. That is how one ship covers 400 AU and a billion light years.

## Other travellers

The other ships are samples, not people. They live in a bubble a couple of
kilometres around you and fly through it, because at real scale a ship would be
passed in a fraction of a frame. Signed-in pilots fly with lights in their own colour
and their handle above them; guests fly with plain white lights and a dashed "Guest"
tag. Anyone can pick any ship. Fly into one and you bump.

## Data

The files in `public/data` are generated from the raw catalogues:

```sh
node scripts/build-data.mjs <hyg_v44.csv> <stellarium modern/index.json>
node scripts/build-galaxies.mjs <ungc.tsv> <2mrs.tsv>
node scripts/build-exoplanets.mjs <pscomppars.csv>
```

(Constellation lines are no longer drawn; the Stellarium file still supplies the
constellation names shown for real stars.)

The galaxy tables come from VizieR (`J/AJ/145/101` and `J/ApJS/199/26/table3`, tab-separated).

| What | Source | Licence |
|---|---|---|
| Stars (positions, brightness, colour) | [HYG Database v4](https://codeberg.org/astronexus/hyg), astronexus | CC BY-SA 4.0 |
| Nearby galaxies (measured distances) | Updated Nearby Galaxy Catalog, Karachentsev, Makarov & Kaisina 2013, via [VizieR](https://vizier.cds.unistra.fr/) | cite the paper |
| Galaxies to ~300 Mly (distance from redshift) | 2MASS Redshift Survey, Huchra et al. 2012, via VizieR | cite the paper |
| Exoplanets (6,448, matched to HYG stars where possible) | [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/), Planetary Systems Composite Parameters | public, acknowledge the archive |
| Solar System planet and dwarf planet orbits | NASA JPL approximate Keplerian elements (Standish) and the JPL Small-Body Database | public |
| Milky Way background | [NASA/Goddard SVS Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851), Gaia DR2 (ESA/Gaia/DPAC) | NASA media guidelines |
| Ships (all five) | ["Proteron Ships"](https://opengameart.org/node/153786) by Unnamed, OpenGameArt (made for Naev); recoloured and compressed | CC BY 4.0 |
| Music | "Calm Ambient 1 (Synthwave 4k)" and "Calm Ambient 3 (Lifewave 2k)" by The Cynic Project, "Contemplation" by joth, "Somnium" by Adiutorium, all OpenGameArt; re-encoded to AAC | CC0 |
| Sound effects | made in the browser with Web Audio (`src/lib/audio.svelte.ts`) | ours |

## Stack

Vite, TypeScript, Svelte 5 for the interface, Three.js (WebGL) for the universe.

- [Bits UI](https://bits-ui.com) for dialogs, popovers and tabs (focus, Escape, outside clicks, screen readers).
- [postprocessing](https://github.com/pmndrs/postprocessing) (pmndrs) for bloom and tone mapping. The custom
  universe shaders write screen colours and convert them to linear (`premulToLinear`) so the chain treats
  them correctly.

- The universe is drawn from the ship's position with positions split into high
  and low floats, so things stay steady whether you are 400 AU from the Sun or a
  billion light years out.
- Generated stars stream in around the ship in nested grids (small cells hold
  ordinary stars, large cells only the bright ones visible from far away).
- Galaxies are oriented sprites from afar and particle models up close.
- The ship is its own small scene, rendered over the universe with a chase camera.
