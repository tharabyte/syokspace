// Sample travellers for the develop project (decision D-021): a few people,
// their profiles, and calm notes, replies and links on well-known places, so
// Find, recent notes and places have something to show. Written by
// scripts/seed-develop.ts; held to the app's rules by scripts/seed-develop.test.ts.
// Every id here is fixed, so seeding again changes rows in place, never adds.
import { linkRowId, PUBLIC_READ } from '../appwrite/functions/notes/src/handler.ts';
import { FIRST_SHIP } from '../appwrite/functions/people/src/profiles/handler.ts';

/** The user label every sample person carries; --remove finds them by it. */
export const SAMPLE_LABEL = 'sample';

/** One row to write: its id, its columns (with $createdAt) and its permissions. */
export type PlannedRow = { id: string; data: Record<string, unknown>; permissions: string[] };

export type SamplePlan = {
	users: { id: string; name: string }[];
	profiles: PlannedRow[];
	notes: PlannedRow[];
	replies: PlannedRow[];
	links: PlannedRow[];
};

type Person = { handle: string; name: string; hue: number; daysFlying: number };

const PEOPLE: Person[] = [
	{ handle: 'aina', name: 'Aina Rahman', hue: 40, daysFlying: 48 },
	{ handle: 'meilin', name: 'Mei Lin Tan', hue: 190, daysFlying: 41 },
	{ handle: 'tomas_o', name: 'Tomas Okafor', hue: 220, daysFlying: 37 },
	{ handle: 'priya', name: 'Priya Nair', hue: 330, daysFlying: 30 },
	{ handle: 'hana', name: 'Hana Sato', hue: 150, daysFlying: 26 },
	{ handle: 'dreyes', name: 'Daniel Reyes', hue: 10, daysFlying: 22 },
	{ handle: 'siti_a', name: 'Siti Aminah', hue: 270, daysFlying: 19 },
	{ handle: 'leomarsh', name: 'Leo Marsh', hue: 90, daysFlying: 16 }
];

/** Places by key, with the name the sky shows (the test checks both against static/data). */
const PLACES = {
	sun: ['star:0', 'Sun'],
	sirius: ['star:32349', 'Sirius'],
	vega: ['star:91262', 'Vega'],
	altair: ['star:97649', 'Altair'],
	deneb: ['star:102098', 'Deneb'],
	betelgeuse: ['star:27989', 'Betelgeuse'],
	polaris: ['star:11767', 'Polaris'],
	arcturus: ['star:69673', 'Arcturus'],
	antares: ['star:80763', 'Antares'],
	rigel: ['star:24436', 'Rigel'],
	canopus: ['star:30438', 'Canopus'],
	aldebaran: ['star:21421', 'Aldebaran'],
	proxima: ['star:70890', 'Proxima Centauri'],
	fomalhaut: ['star:113368', 'Fomalhaut'],
	capella: ['star:24608', 'Capella'],
	barnard: ['star:87937', "Barnard's Star"],
	andromeda: ['gal:31', 'Andromeda Galaxy'],
	milkyWay: ['gal:mw', 'Milky Way'],
	lmc: ['gal:146', 'Large Magellanic Cloud'],
	triangulum: ['gal:64', 'Triangulum Galaxy'],
	whirlpool: ['gal:707', 'Whirlpool Galaxy']
} as const;

type PlaceName = keyof typeof PLACES;

/** [handle, place, hours ago, text], oldest first. */
const NOTES: [string, PlaceName, number, string][] = [
	['aina', 'vega', 330, 'First stop. Vega looks almost blue from here, and very still.'],
	[
		'tomas_o',
		'sun',
		320,
		'Looked back at the Sun from the edge of the solar system. Just another bright star now.'
	],
	[
		'meilin',
		'sirius',
		300,
		'Sirius has a small white companion close by. Easy to miss if you fly past too fast.'
	],
	['priya', 'betelgeuse', 290, 'Betelgeuse is huge up close. More orange than the photos at home.'],
	[
		'hana',
		'polaris',
		280,
		'Polaris. Sailors steered by this one for centuries. Felt right to stop and say thanks.'
	],
	['dreyes', 'andromeda', 270, 'Took the long way to Andromeda. Worth every light year.'],
	['siti_a', 'altair', 260, 'Altair spins so fast it bulges at the middle. You can almost see it.'],
	['leomarsh', 'arcturus', 250, 'Arcturus, warm and orange. A good place to sit for a while.'],
	[
		'aina',
		'deneb',
		240,
		'Deneb is far brighter than it looks from Earth. It is just very far away.'
	],
	[
		'meilin',
		'milkyWay',
		230,
		'Flew up out of the disc to see the Milky Way from above. Quiet out here.'
	],
	['priya', 'antares', 220, 'Antares means rival of Mars. Red like it, too.'],
	['tomas_o', 'proxima', 210, 'Proxima Centauri. The nearest star, and still a long way to come.'],
	['hana', 'rigel', 200, 'Rigel is so bright the glass dims a little on the way in.'],
	['siti_a', 'lmc', 190, 'The Large Magellanic Cloud. A small galaxy keeping ours company.'],
	[
		'dreyes',
		'canopus',
		180,
		'Canopus, second brightest in our night sky. Left a note for whoever comes next.'
	],
	[
		'leomarsh',
		'aldebaran',
		170,
		'Aldebaran sits in front of the Hyades but is not part of them. Nice to know.'
	],
	['aina', 'altair', 160, 'Back at Altair. Read the notes here before writing mine. Good company.'],
	['meilin', 'fomalhaut', 150, 'Fomalhaut has a dusty ring around it. Slowed right down to look.'],
	[
		'priya',
		'triangulum',
		145,
		'Triangulum is softer than Andromeda. Fewer bright lights, more haze.'
	],
	[
		'tomas_o',
		'barnard',
		140,
		"Barnard's Star moves across the sky faster than any other. Watched it drift for a while."
	],
	['hana', 'capella', 130, 'Capella is really two pairs of stars. From here they blur into one.'],
	['siti_a', 'vega', 125, 'Vega again, this time on the way out. Still blue, still calm.'],
	['dreyes', 'whirlpool', 120, 'The Whirlpool, face on. The arms look painted.'],
	['leomarsh', 'sun', 110, 'Came home for a bit. The Sun is a small, steady yellow from out here.'],
	['aina', 'polaris', 100, 'Polaris is not as bright as I expected. Still easy to find.'],
	[
		'meilin',
		'betelgeuse',
		95,
		'Betelgeuse could go supernova any time in the next hundred thousand years. Not today, it seems.'
	],
	[
		'priya',
		'sirius',
		90,
		"Sirius, the brightest star in Earth's night sky. Close, and very white."
	],
	[
		'tomas_o',
		'andromeda',
		80,
		'Andromeda and the Milky Way will meet in a few billion years. Came to see it first.'
	],
	['hana', 'deneb', 75, 'Deneb, the tail of the swan. Vega and Altair are both in view from here.'],
	['siti_a', 'arcturus', 70, 'A slow pass by Arcturus on the way to nowhere in particular.'],
	[
		'dreyes',
		'proxima',
		60,
		'Proxima is small and red. Hard to believe it is our nearest neighbour.'
	],
	[
		'leomarsh',
		'lmc',
		55,
		'Spent an evening drifting through the Large Magellanic Cloud. Lots of young stars.'
	],
	['aina', 'antares', 48, 'Antares at the heart of the Scorpion. Deep red.'],
	[
		'meilin',
		'rigel',
		40,
		'Rigel and Betelgeuse sit on opposite corners of Orion. Visited both this week.'
	],
	['priya', 'milkyWay', 34, 'Somewhere above the Milky Way. Took a long breath and looked down.'],
	[
		'tomas_o',
		'vega',
		28,
		'Vega was the pole star once, and will be again in about twelve thousand years.'
	],
	['hana', 'sun', 20, 'Home for tea. Heading out again tomorrow.'],
	[
		'siti_a',
		'altair',
		14,
		'Altair, Vega and Deneb make the Summer Triangle. Did all three in one night.'
	],
	['dreyes', 'polaris', 8, 'Polaris is a family of three stars. Only saw one of them clearly.'],
	['leomarsh', 'fomalhaut', 3, 'Fomalhaut, alone in a quiet part of the sky. Good for thinking.']
];

/** [note number (1 = first above), handle, hours after the note, text]. */
const REPLIES: [number, string, number, string][] = [
	[1, 'meilin', 5, 'Same here. It is calmer than I thought it would be.'],
	[6, 'aina', 3, 'Which way did you go? I want to try it.'],
	[6, 'dreyes', 4, 'Out past the Large Magellanic Cloud, then straight on.'],
	[10, 'leomarsh', 2, 'Did the same last week. Hard to fly back down.'],
	[12, 'hana', 6, 'Four light years has never felt so far.'],
	[17, 'siti_a', 1, 'Thanks for stopping by.'],
	[20, 'priya', 10, 'I watched it for an hour too. You really can see it.'],
	[23, 'meilin', 2, 'Adding this to my list.'],
	[28, 'aina', 5, 'Good reason to go. I might do the same.'],
	[33, 'tomas_o', 3, 'It looks even redder next to the blue stars nearby.'],
	[36, 'hana', 4, 'I did not know that. Thank you.'],
	[38, 'leomarsh', 1, 'All three in one night is a good trip.'],
	[40, 'priya', 1, 'Agreed. Quiet here.']
];

/** [from note number, to note number or a place, minutes after the later of the two]. */
const LINKS: [number, number | PlaceName, number][] = [
	[17, 1, 2],
	[22, 'altair', 1],
	[29, 1, 3],
	[29, 'altair', 4],
	[34, 4, 2],
	[28, 'milkyWay', 1],
	[38, 29, 2],
	[38, 'vega', 3],
	[32, 6, 5],
	[36, 5, 2]
];

const HOUR = 3600 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

/** The sample, with times counted back from `now`. */
export function samplePlan(now: Date): SamplePlan {
	const ago = (hours: number) => new Date(now.getTime() - hours * HOUR).toISOString();
	const stamp = (iso: string) => ({ $createdAt: iso, $updatedAt: iso });
	const userId = (handle: string) => `sample-${handle.replace(/_/g, '')}`;
	const noteId = (n: number) => `sample-n${pad(n)}`;

	const users = PEOPLE.map((p) => ({ id: userId(p.handle), name: p.name }));
	const profiles = PEOPLE.map((p) => ({
		id: userId(p.handle),
		data: {
			handle: p.handle,
			name: p.name,
			hue: p.hue,
			ship: FIRST_SHIP,
			showPath: false,
			...stamp(ago(p.daysFlying * 24))
		},
		permissions: []
	}));

	const notes = NOTES.map(([handle, place, hours, text], i) => ({
		id: noteId(i + 1),
		data: {
			authorId: userId(handle),
			place: PLACES[place][0],
			placeName: PLACES[place][1],
			text,
			photoId: null,
			editedAt: null,
			...stamp(ago(hours))
		},
		permissions: [PUBLIC_READ]
	}));
	const hoursAgo = (n: number) => NOTES[n - 1][2];

	const replies = REPLIES.map(([n, handle, after, text], i) => ({
		id: `sample-r${pad(i + 1)}`,
		data: {
			noteId: noteId(n),
			authorId: userId(handle),
			text,
			...stamp(ago(hoursAgo(n) - after))
		},
		permissions: [PUBLIC_READ]
	}));

	const links = LINKS.map(([from, to, minutes]) => {
		const fromNoteId = noteId(from);
		const target =
			typeof to === 'number'
				? { toNoteId: noteId(to), toPlace: null }
				: { toNoteId: null, toPlace: PLACES[to][0] as string };
		const later = Math.min(hoursAgo(from), typeof to === 'number' ? hoursAgo(to) : Infinity);
		return {
			id: linkRowId(fromNoteId, target),
			data: {
				fromNoteId,
				...target,
				authorId: userId(NOTES[from - 1][0]),
				...stamp(ago(later - minutes / 60))
			},
			permissions: [PUBLIC_READ]
		};
	});

	return { users, profiles, notes, replies, links };
}
