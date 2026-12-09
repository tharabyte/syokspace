import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	HANDLE_MAX_CHARS,
	LETTER_MAX_CHARS,
	NAME_MAX_CHARS,
	NOTE_MAX_CHARS,
	PHOTO_EXTENSIONS,
	PHOTO_MAX_BYTES,
	PLACE_NAME_MAX_CHARS,
	STATION_NAME_MAX_CHARS
} from '../limits.ts';
import { BUCKETS, DATABASE_ID, FUNCTIONS, NO_LONGER_HERE, TABLES } from './ids.ts';
import { PLACE_KEY_MAX } from './places.ts';

// appwrite/appwrite.config.json is what `appwrite push` sends. This test holds it
// to docs/data-model.md (tables, columns, who writes, who reads) and to
// src/lib/limits.ts (sizes, photo rules), so neither can drift alone.

type Column = {
	key: string;
	type: string;
	required: boolean;
	size?: number;
	min?: number;
	max?: number;
	format?: string;
	elements?: string[];
	default?: unknown;
};
type Index = { key: string; type: string; columns: string[]; orders?: string[] };
type Table = {
	$id: string;
	databaseId: string;
	rowSecurity: boolean;
	$permissions: string[];
	columns: Column[];
	indexes: Index[];
};
type Bucket = {
	$id: string;
	$permissions: string[];
	fileSecurity: boolean;
	maximumFileSize: number;
	allowedFileExtensions: string[];
	encryption: boolean;
	antivirus: boolean;
	compression: string;
};
type AppwriteFunction = {
	$id: string;
	name: string;
	runtime: string;
	execute: string[];
	events: string[];
	schedule: string;
	timeout: number;
	logging: boolean;
	entrypoint: string;
	commands: string;
	path: string;
	ignore: string[];
	scopes: string[];
};
type Config = {
	projectId: string;
	endpoint: string;
	tablesDB: { $id: string }[];
	tables: Table[];
	buckets: Bucket[];
	teams?: unknown[];
	functions?: AppwriteFunction[];
};

const config = JSON.parse(
	readFileSync(new URL('../../../appwrite/appwrite.config.json', import.meta.url), 'utf8')
) as Config;
const doc = readFileSync(new URL('../../../docs/data-model.md', import.meta.url), 'utf8');

/** The lines of one `## ` section of the doc. */
function section(title: string): string[] {
	const lines = doc.split('\n');
	const start = lines.indexOf(`## ${title}`);
	if (start < 0) throw new Error(`docs/data-model.md has no "## ${title}" section`);
	const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
	return lines.slice(start + 1, end < 0 ? undefined : end);
}

/** Splits on ", " outside parentheses. */
function splitTop(text: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (ch === '(') depth++;
		if (ch === ')') depth--;
		if (depth === 0 && text.startsWith(', ', i)) {
			parts.push(current);
			current = '';
			i++;
			continue;
		}
		current += ch;
	}
	parts.push(current);
	return parts.map((p) => p.trim()).filter(Boolean);
}

type DocColumn = { key: string; optional: boolean; note?: string };
type DocTable = { id: string; columns: DocColumn[]; writtenBy: string; readBy: string };

const docTables: DocTable[] = section('Tables')
	.filter((l) => l.startsWith('| `'))
	.map((line) => {
		const cells = line.split('|').map((c) => c.trim());
		const id = /`([a-z_]+)`/.exec(cells[1])?.[1];
		if (!id) throw new Error(`cannot read a table name from: ${line}`);
		const columns = splitTop(cells[2])
			.flatMap((part) => part.split(' or '))
			.map((token) => {
				const m = /^(\w+)(\?)?(?: \((.*)\))?$/.exec(token.trim());
				if (!m) throw new Error(`cannot read a column from "${token}" in ${id}`);
				return { key: m[1], optional: m[2] === '?', note: m[3] };
			});
		return { id, columns, writtenBy: cells[3], readBy: cells[4] };
	});

const docFunctions = section('Functions')
	.filter((l) => l.startsWith('| `'))
	.map((l) => /`([a-z-]+)`/.exec(l)?.[1]);

const table = (id: string): Table => {
	const t = config.tables.find((x) => x.$id === id);
	if (!t) throw new Error(`appwrite.config.json has no table ${id}`);
	return t;
};
const column = (tableId: string, key: string): Column => {
	const c = table(tableId).columns.find((x) => x.key === key);
	if (!c) throw new Error(`table ${tableId} has no column ${key}`);
	return c;
};
const sorted = (xs: readonly string[]) => [...xs].sort();

describe('appwrite.config.json against docs/data-model.md', () => {
	it('has one database, syokspace, holding every table', () => {
		expect(config.tablesDB.map((d) => d.$id)).toEqual([DATABASE_ID]);
		for (const t of config.tables) expect(t.databaseId, t.$id).toBe(DATABASE_ID);
	});

	it('has exactly the tables the doc lists, and ids.ts names them all', () => {
		const inDoc = sorted(docTables.map((t) => t.id));
		expect(sorted(config.tables.map((t) => t.$id))).toEqual(inDoc);
		expect(sorted(Object.values(TABLES))).toEqual(inDoc);
	});

	it.each(docTables)('$id has exactly the columns the doc lists', ({ id, columns }) => {
		expect(sorted(table(id).columns.map((c) => c.key))).toEqual(sorted(columns.map((c) => c.key)));
	});

	it.each(docTables)(
		'$id: a "?" column is optional, any other is required or has a default',
		({ id, columns }) => {
			for (const dc of columns) {
				const c = column(id, dc.key);
				if (dc.optional) {
					expect(c.required, `${id}.${dc.key}`).toBe(false);
					expect(c.default ?? null, `${id}.${dc.key}`).toBeNull();
				} else {
					expect(c.required || (c.default ?? null) !== null, `${id}.${dc.key}`).toBe(true);
				}
			}
		}
	);

	it.each(docTables)('$id: column sizes and enum values match the doc', ({ id, columns }) => {
		for (const dc of columns) {
			const c = column(id, dc.key);
			const name = `${id}.${dc.key}`;
			if (c.type === 'varchar') {
				// Ids are Appwrite ids; every other text column states its size in the doc.
				// "(3 to 20, ...)" gives a range; the column holds its top.
				const stated = dc.note?.replace(/^\d+ to (\d+).*$/, '$1');
				const size = dc.key.endsWith('Id') ? '36' : stated;
				expect(String(c.size), name).toBe(size);
			}
			if (c.format === 'enum') expect(c.elements, name).toEqual(dc.note?.split(', '));
		}
	});

	it.each(config.tables)('$$id has row security on', (t) => {
		expect(t.rowSecurity).toBe(true);
	});

	it.each(docTables)(
		'$id: table permissions follow who writes and who reads',
		({ id, writtenBy, readBy }) => {
			const perms = table(id).$permissions;
			// Table-level update or delete would reach every row; those live on rows.
			expect(perms.filter((p) => /^(update|delete|write)\(/.test(p))).toEqual([]);
			const creates = perms.filter((p) => p.startsWith('create('));
			if (writtenBy.startsWith('Fn ')) expect(creates).toEqual([]);
			else if (writtenBy === 'the person') expect(creates).toEqual(['create("users")']);
			else throw new Error(`unknown writer "${writtenBy}" for ${id}`);
			// Only a table everyone may read opens reads at table level; the rest decide per row.
			const reads = perms.filter((p) => p.startsWith('read('));
			expect(reads).toEqual(readBy === 'any' ? ['read("any")'] : []);
		}
	);

	it('names only functions the doc lists, at most 5 (Free plan)', () => {
		expect(docFunctions.length).toBeLessThanOrEqual(5);
		const named = docTables.flatMap((t) =>
			[...`${t.writtenBy} ${t.readBy}`.matchAll(/Fn `([a-z-]+)`/g)].map((m) => m[1])
		);
		for (const fn of named) expect(docFunctions).toContain(fn);
	});

	it('holds no teams: station members are rows, admins are a label', () => {
		expect(config.teams ?? []).toEqual([]);
	});

	it('stays inside the Free plan: 1 database, at most 3 buckets and 5 functions', () => {
		expect(config.tablesDB).toHaveLength(1);
		expect(config.buckets.length).toBeLessThanOrEqual(3);
		expect((config.functions ?? []).length).toBeLessThanOrEqual(5);
	});
});

describe('appwrite.config.json against src/lib/limits.ts', () => {
	it('note, reply and letter text sizes are the limits', () => {
		expect(column(TABLES.notes, 'text').size).toBe(NOTE_MAX_CHARS);
		expect(column(TABLES.replies, 'text').size).toBe(NOTE_MAX_CHARS);
		expect(column(TABLES.letterBodies, 'text').size).toBe(LETTER_MAX_CHARS);
	});

	it('every place column holds a full place key', () => {
		for (const t of config.tables)
			for (const c of t.columns.filter((x) => x.key === 'place' || x.key === 'toPlace'))
				expect(c.size, `${t.$id}.${c.key}`).toBe(PLACE_KEY_MAX);
	});

	it('a note holds a place name of PLACE_NAME_MAX_CHARS', () => {
		expect(column(TABLES.notes, 'placeName').size).toBe(PLACE_NAME_MAX_CHARS);
	});

	it('profile name and handle sizes are the limits', () => {
		expect(column(TABLES.profiles, 'name').size).toBe(NAME_MAX_CHARS);
		expect(column(TABLES.profiles, 'handle').size).toBe(HANDLE_MAX_CHARS);
	});

	it('a station member is a founder, a member or invited, and has no joinedAt until they accept', () => {
		expect(column(TABLES.stationMembers, 'role').elements).toEqual([
			'founder',
			'member',
			'invited'
		]);
		expect(column(TABLES.stationMembers, 'joinedAt').required).toBe(false);
	});

	it('a station name holds STATION_NAME_MAX_CHARS', () => {
		expect(column(TABLES.stations, 'name').size).toBe(STATION_NAME_MAX_CHARS);
	});

	// D-045: a removed note keeps its row, so a removed flag every old note reads as false,
	// and a writer column wide enough for NO_LONGER_HERE.
	it('a note carries removed, a boolean false unless set, and a writer that can be NO_LONGER_HERE', () => {
		expect(column(TABLES.notes, 'removed')).toMatchObject({
			type: 'boolean',
			required: false,
			default: false
		});
		expect(column(TABLES.notes, 'authorId').size).toBeGreaterThanOrEqual(NO_LONGER_HERE.length);
		expect(column(TABLES.notes, 'photoId').required).toBe(false);
	});

	// D-046: notes and letters a day count records a delete cannot take back.
	it('posts are read and written by no client, a writer and a kind per note or letter', () => {
		const posts = table(TABLES.posts);
		expect(posts.$permissions).toEqual([]);
		expect(posts.rowSecurity).toBe(true);
		expect(column(TABLES.posts, 'kind').elements).toEqual(['note', 'letter']);
		expect(posts.columns.map((c) => c.key).sort()).toEqual(['kind', 'writerId']);
	});

	it('replies carry no photo', () => {
		expect(table(TABLES.replies).columns.filter((c) => /photo/i.test(c.key))).toEqual([]);
	});

	it('hues run 0 to 359', () => {
		for (const id of [TABLES.profiles, TABLES.stations]) {
			const hue = column(id, 'hue');
			expect([hue.type, hue.min, hue.max], id).toEqual(['integer', 0, 359]);
		}
	});
});

describe('indexes', () => {
	it.each(config.tables)('$$id indexes only its own columns', (t) => {
		const keys = new Set(t.columns.map((c) => c.key));
		for (const ix of t.indexes) for (const col of ix.columns) expect(keys, ix.key).toContain(col);
	});

	it.each([
		[TABLES.notes, 'place'],
		[TABLES.notes, 'authorId'],
		[TABLES.posts, 'writerId'],
		[TABLES.replies, 'noteId'],
		[TABLES.links, 'fromNoteId'],
		[TABLES.stations, 'place'],
		[TABLES.stationMembers, 'userId'],
		[TABLES.letters, 'toId'],
		[TABLES.letters, 'fromId'],
		// your own watches come back through row permissions; place finds one you already have
		[TABLES.watches, 'place'],
		// Fn people /account (D-044) finds everything a person left by these
		[TABLES.replies, 'authorId'],
		[TABLES.links, 'toNoteId'],
		[TABLES.links, 'toPlace'],
		[TABLES.links, 'authorId'],
		[TABLES.reports, 'reporterId'],
		[TABLES.stations, 'founderId']
	])('%s can be read by %s', (id, col) => {
		expect(table(id).indexes.some((ix) => ix.columns[0] === col)).toBe(true);
	});

	// Fails if Find's name search (Query.search on name) has no full-text index: Appwrite refuses it.
	it('profiles can be searched by name, full text', () => {
		const fulltext = table(TABLES.profiles).indexes.filter((ix) => ix.type === 'fulltext');
		expect(fulltext.map((ix) => ix.columns)).toContainEqual(['name']);
	});

	it.each([
		[TABLES.profiles, ['handle']],
		[TABLES.stationMembers, ['stationId', 'userId']],
		[TABLES.letterBodies, ['letterId']]
	])('%s is unique on %j', (id, cols) => {
		const unique = table(id).indexes.filter((ix) => ix.type === 'unique');
		expect(unique.map((ix) => ix.columns)).toContainEqual(cols);
	});
});

describe('photos bucket', () => {
	const bucket = () => {
		const b = config.buckets.find((x) => x.$id === BUCKETS.photos);
		if (!b) throw new Error('appwrite.config.json has no photos bucket');
		return b;
	};

	it('is the only bucket', () => {
		expect(config.buckets.map((b) => b.$id)).toEqual(Object.values(BUCKETS));
	});

	it('takes at most PHOTO_MAX_BYTES', () => {
		expect(bucket().maximumFileSize).toBe(PHOTO_MAX_BYTES);
	});

	it('allows exactly PHOTO_EXTENSIONS', () => {
		expect(bucket().allowedFileExtensions).toEqual([...PHOTO_EXTENSIONS]);
	});

	it('is encrypted and scanned, with read decided per file', () => {
		const b = bucket();
		expect([b.encryption, b.antivirus, b.fileSecurity]).toEqual([true, true, true]);
		expect(b.$permissions).toEqual(['create("users")']);
	});
});

describe('functions', () => {
	const functions = config.functions ?? [];
	const fn = (id: string) => {
		const f = functions.find((x) => x.$id === id);
		if (!f) throw new Error(`appwrite.config.json has no function ${id}`);
		return f;
	};

	it('are at most 5 (Free plan), each one the doc lists and ids.ts names', () => {
		expect(functions.length).toBeLessThanOrEqual(5);
		for (const f of functions) {
			expect(docFunctions, f.$id).toContain(f.$id);
			expect(Object.values(FUNCTIONS), f.$id).toContain(f.$id);
		}
	});

	it.each(functions)('$$id runs only for signed-in people, on no event and no schedule', (f) => {
		expect(f.execute).toEqual(['users']);
		expect(f.events).toEqual([]);
		expect(f.schedule).toBe('');
	});

	it.each(functions)('$$id has its code where the config points', (f) => {
		const dir = new URL(`../../../appwrite/${f.path}/`, import.meta.url);
		expect(existsSync(new URL(f.entrypoint, dir)), `${f.path}/${f.entrypoint}`).toBe(true);
		expect(existsSync(new URL('package.json', dir)), `${f.path}/package.json`).toBe(true);
	});

	it.each(functions)(
		'$$id installs only what it runs and never uploads its tests or node_modules',
		(f) => {
			expect(f.commands).toBe('npm install --omit=dev');
			expect(f.ignore).toEqual(['node_modules', '**/*.test.ts']);
		}
	);

	it('notes runs its TypeScript on node-24, short and logged, reading and writing rows and photos only', () => {
		const f = fn(FUNCTIONS.notes);
		expect(f.runtime).toBe('node-24');
		expect(f.entrypoint).toBe('src/main.ts');
		expect(f.path).toBe('functions/notes');
		expect(f.logging).toBe(true);
		expect(f.timeout).toBeLessThanOrEqual(15);
		expect(sorted(f.scopes)).toEqual(['files.read', 'files.write', 'rows.read', 'rows.write']);
	});

	it('people runs its TypeScript on node-24, logged, with time to rewrite reads of rows and photos', () => {
		const f = fn(FUNCTIONS.people);
		expect(f.runtime).toBe('node-24');
		expect(f.entrypoint).toBe('src/main.ts');
		expect(f.path).toBe('functions/people');
		expect(f.logging).toBe(true);
		// D-034: a private station's notes are rewritten a page at a time.
		expect(f.timeout).toBe(60);
		// D-044: /account deletes the caller's own Appwrite account, so people alone may write users.
		expect(sorted(f.scopes)).toEqual([
			'files.read',
			'files.write',
			'rows.read',
			'rows.write',
			'users.write'
		]);
	});

	it('are notes and people, grouped by area to fit the Free plan (D-043)', () => {
		expect(sorted(functions.map((f) => f.$id))).toEqual(
			sorted([FUNCTIONS.notes, FUNCTIONS.people])
		);
	});
});
