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
	reports: 'reports'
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

export type FunctionId = (typeof FUNCTIONS)[keyof typeof FUNCTIONS];
