// What syokspace is made from, as Credits (Settings, Help) shows it: a copy of
// the rows of docs/credits/ (models.md, music.md, data.md) plus the type and
// icons. credits.test.ts fails when a row in those docs is missing here.

export type CreditItem = {
	/** The work: "HYG Database v4.4", "Space Fighter". */
	what: string;
	/** What it gives the app, first in its line: "Stars". */
	about?: string;
	/** Who made it, as the source asks to be credited. */
	by: string;
	/** Where it is from, as a plain link. */
	href?: string;
	/** The link's words: "Sketchfab". */
	site: string;
	/** Last in its line: "flown as the Kestrel". */
	note?: string;
	licence: string;
	/** We changed the work (converted for the web), as CC BY and CC BY-SA ask us to say. */
	changed?: boolean;
};

const SKETCHFAB = 'Sketchfab';
const CC_BY = 'CC BY 4.0';
const VIZIER = 'https://vizier.cds.unistra.fr/';

const sky: CreditItem[] = [
	{
		what: 'HYG Database v4.4',
		about: 'Stars',
		// docs/credits/data.md shows "HYG Database v4.4 by David Nash (astronexus)": the title, then who
		by: 'David Nash (astronexus)',
		href: 'https://codeberg.org/astronexus/hyg',
		site: 'Codeberg',
		licence: 'CC BY-SA 4.0',
		changed: true
	},
	{
		what: 'Constellation lines and names',
		about: 'Constellations',
		by: 'Stellarium contributors',
		href: 'https://github.com/Stellarium/stellarium',
		site: 'GitHub',
		licence: 'GPL-2.0 or later (data used as published)'
	},
	{
		what: 'Updated Nearby Galaxy Catalog',
		about: 'Nearby galaxies',
		by: 'Karachentsev et al. 2013; VizieR catalogue access tool, CDS, Strasbourg, France (doi:10.26093/cds/vizier)',
		href: VIZIER,
		site: 'VizieR',
		licence: 'Free access, cite the paper and VizieR'
	},
	{
		what: '2MASS Redshift Survey',
		about: 'Galaxies',
		by: 'Huchra et al. 2012; VizieR, CDS, Strasbourg',
		href: VIZIER,
		site: 'VizieR',
		licence: 'Free access, cite the paper and VizieR'
	},
	{
		what: 'Deep Star Maps 2020',
		about: 'The Milky Way',
		by: 'NASA/Goddard Space Flight Center Scientific Visualization Studio; Gaia DR2: ESA/Gaia/DPAC',
		href: 'https://svs.gsfc.nasa.gov/4851',
		site: 'NASA SVS',
		licence: 'NASA media guidelines (credit asked)'
	},
	{
		what: 'NASA Exoplanet Archive',
		about: 'Planets',
		// shown in full: "NASA Exoplanet Archive, operated by ...", the title once
		by: 'operated by Caltech under contract with NASA under the Exoplanet Exploration Program (doi:10.26133/NEA45)',
		href: 'https://exoplanetarchive.ipac.caltech.edu/',
		site: 'exoplanetarchive.ipac.caltech.edu',
		licence: 'Public, acknowledgement asked'
	}
];

const ships: CreditItem[] = [
	{
		what: 'Space Fighter',
		by: 'Comrade1280',
		href: 'https://sketchfab.com/3d-models/space-fighter-e766136d4871441289d37d44a4bbcd3b',
		site: SKETCHFAB,
		note: 'flown as the Kestrel',
		licence: CC_BY,
		changed: true
	},
	{
		what: 'Aegis Nemesis',
		by: 'Mark Bai',
		href: 'https://sketchfab.com/3d-models/aegis-nemesis-536b22f20a9c4d0ca51a97f71933bac7',
		site: SKETCHFAB,
		note: 'the Nemesis',
		licence: CC_BY,
		changed: true
	},
	{
		what: 'TMP Guardian Starfighter',
		by: 'Robin Butler',
		href: 'https://sketchfab.com/3d-models/tmp-guardian-starfighter-1feceb93b58e46f0912eb952256c349e',
		site: SKETCHFAB,
		note: 'the Guardian',
		licence: CC_BY,
		changed: true
	},
	{
		what: 'Spaceship',
		by: 'Thomas Andris',
		href: 'https://sketchfab.com/3d-models/spaceship-f0bd3aa9c49c434f988ef8a75c225170',
		site: SKETCHFAB,
		note: 'the Atlas',
		licence: CC_BY,
		changed: true
	},
	{
		what: 'Space Ship',
		by: 'Comrade1280',
		href: 'https://sketchfab.com/3d-models/space-ship-63ce372c1aa843e98bf1548109e055d8',
		site: SKETCHFAB,
		note: 'the Heron',
		licence: CC_BY,
		changed: true
	}
];

const stations: CreditItem[] = [
	{
		what: 'Gangut space hub',
		by: 'Comrade1280',
		href: 'https://sketchfab.com/3d-models/gangut-space-hub-db9e338f04ae402c82f8ebdf12b55f9e',
		site: SKETCHFAB,
		licence: CC_BY,
		changed: true
	},
	{
		what: 'Sci-Fi Space Station: Rotor Nexus',
		by: 'Harri Snellman',
		href: 'https://sketchfab.com/3d-models/sci-fi-space-station-rotor-nexus-bed59d60b4c24c528737e3a505e124c5',
		site: SKETCHFAB,
		licence: CC_BY,
		changed: true
	},
	{
		what: 'STATION - A12',
		by: 'Portal.Studio',
		href: 'https://sketchfab.com/3d-models/station-a12-1f511e5482bf481191544ebc132696bb',
		site: SKETCHFAB,
		licence: CC_BY,
		changed: true
	},
	{
		what: 'Giant Round Spacestation by Jungle Jim',
		by: 'Jungle Jim',
		href: 'https://sketchfab.com/3d-models/giant-round-spacestation-by-jungle-jim-9ab0fb8c18cd484a97abdce2e6aab0ba',
		site: SKETCHFAB,
		licence: CC_BY,
		changed: true
	},
	{
		what: 'Ancient Colony Ship',
		by: 'Vaportrash',
		href: 'https://sketchfab.com/3d-models/ancient-colony-ship-956d09cb2e53483f90c24c72ab69bb0d',
		site: SKETCHFAB,
		licence: CC_BY,
		changed: true
	}
];

// docs/credits/music.md: the Cynic Project's two are CC0; Somnium is free to
// use with no licence code seen; Contemplation's licence is not yet confirmed.
const music: CreditItem[] = [
	{
		what: 'Calm Ambient 1 (Synthwave 4k)',
		by: 'The Cynic Project',
		site: 'OpenGameArt',
		licence: 'CC0'
	},
	{
		what: 'Contemplation',
		by: 'joth',
		href: 'https://opengameart.org/content/contemplation-0',
		site: 'OpenGameArt',
		licence: 'Licence to confirm'
	},
	{
		what: 'Calm Ambient 3 (Lifewave 2k)',
		by: 'The Cynic Project',
		site: 'OpenGameArt',
		licence: 'CC0'
	},
	{ what: 'Somnium', by: 'Adiutorium', site: 'OpenGameArt', licence: 'Free to use' }
];

const type: CreditItem[] = [
	{
		what: 'Space Mono',
		by: 'Colophon Foundry',
		href: 'https://fontsource.org/fonts/space-mono',
		site: 'Fontsource',
		licence: 'SIL Open Font License 1.1'
	},
	{
		what: 'Lucide icons',
		by: 'Lucide contributors',
		href: 'https://lucide.dev/',
		site: 'lucide.dev',
		licence: 'ISC'
	}
];

export const CREDITS = { sky, ships, stations, music, type } as const;

/** A credit's line, in order: what it gives, who made it, where from (a link when there is one), a note. */
export function creditParts(c: CreditItem): (string | { href: string; label: string })[] {
	return [
		...(c.about ? [c.about] : []),
		c.by,
		c.href ? { href: c.href, label: c.site } : c.site,
		...(c.note ? [c.note] : [])
	];
}

/** Where each licence's text is, by the start of its name; none for terms with no text to link. */
const LICENCES: [string, string][] = [
	['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
	['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
	['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
	['GPL-2.0', 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.html'],
	['SIL Open Font License 1.1', 'https://openfontlicense.org/'],
	['ISC', 'https://opensource.org/license/isc-license-txt']
];

/** The licence's text, to link its name to. */
export function licenceHref(licence: string): string | undefined {
	return LICENCES.find(([name]) => licence.startsWith(name))?.[1];
}
