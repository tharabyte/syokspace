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
