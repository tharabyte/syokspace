// Appwrite ids for the syokspace database, its tables and the photos bucket.
// The app and the schema test both read these, so a rename happens once.

export const DATABASE_ID = 'syokspace';

export const TABLES = {
	profiles: 'profiles',
	notes: 'notes',
	replies: 'replies',
	links: 'links',
	stations: 'stations',
	stationMembers: 'station_members',
	letters: 'letters',
	letterBodies: 'letter_bodies',
	watches: 'watches',
	reports: 'reports',
	/** Server-only records of when each note and letter was posted (D-046). */
	posts: 'posts'
} as const;

export type TableId = (typeof TABLES)[keyof typeof TABLES];

export const BUCKETS = {
	photos: 'photos'
} as const;

export type BucketId = (typeof BUCKETS)[keyof typeof BUCKETS];

/**
 * Appwrite Functions that make the writes with rules (docs/data-model.md),
 * grouped by area to fit the Free plan's organization-wide slots (D-043):
 * notes (notes, replies, links) and people, whose areas are picked by path.
 */
export const FUNCTIONS = {
	notes: 'notes',
	people: 'people'
} as const;

/** The paths of Fn people, one per area. */
export const PEOPLE_PATHS = {
	profiles: '/profiles',
	stations: '/stations',
	letters: '/letters',
	account: '/account'
} as const;

/**
 * The writer a kept letter (D-044) or a removed note (D-045) names once its
 * writer has gone: not an Appwrite id, so no one signing up later can be it.
 * It has no profile, so the app names it "Someone no longer here". Defined
 * once in src/lib/note.ts, which Fn notes and Fn people copy.
 */
export { NO_LONGER_HERE } from '../note.ts';

export type FunctionId = (typeof FUNCTIONS)[keyof typeof FUNCTIONS];
