// npm run seed:develop: writes the sample travellers (scripts/sample-travellers.ts)
// into the develop project. npm run seed:develop -- --remove takes them out again.
// Uses the server key from the gitignored .env.develop (loaded as
// vitest.permissions.config.ts loads it; a value set in the shell wins) and
// never prints it. Refuses any endpoint or project but develop's, and any
// user or row with a sample id that a sample did not make.
// Run again, it changes the same rows in place (fixed ids), so nothing doubles.
import { Client, Query, TablesDB, Users } from 'node-appwrite';
import { loadEnv } from 'vite';
import { DATABASE_ID, TABLES } from '../src/lib/data/ids.ts';
import { SAMPLE_LABEL, samplePlan, type PlannedRow, type SamplePlan } from './sample-travellers.ts';

/** The develop project and its region (src/env.ts defaults): the only place this script writes. */
export const DEVELOP_PROJECT = '6b14b7ea001781a2325a';
export const DEVELOP_ENDPOINT = 'https://sgp.cloud.appwrite.io/v1';
/** Values in one equal query, as src/lib/data/byIds.ts. */
const PER_QUERY = 50;

/** Throws unless the endpoint and project are exactly develop's. */
export function checkTarget(endpoint: string, projectId: string): void {
	if (endpoint !== DEVELOP_ENDPOINT)
		throw new Error(`seed: refusing endpoint "${endpoint}"; this script only writes to develop.`);
	if (projectId !== DEVELOP_PROJECT)
		throw new Error(`seed: refusing project "${projectId}"; this script only writes to develop.`);
}

/** What the seed needs from Appwrite, so the steps can be tested without it. */
export interface SeedApi {
	/** The user with this id, or null. */
	getUser(id: string): Promise<{ labels: string[] } | null>;
	/** A user with no email, phone or password: nobody can sign in as them. */
	createUser(id: string, name: string): Promise<void>;
	setLabels(id: string, labels: string[]): Promise<void>;
	/** The row with this id ($id and its columns), or null. */
	getRow(tableId: string, id: string): Promise<Record<string, unknown> | null>;
	/** The ids of the profiles holding this handle (one at most: it is unique). */
	profileIdsWithHandle(handle: string): Promise<string[]>;
	/** Creates the row, or changes it in place when its id is there. */
	upsertRow(tableId: string, row: PlannedRow): Promise<void>;
	/** The ids of every user labelled SAMPLE_LABEL. */
	sampleUserIds(): Promise<string[]>;
	/** Deletes every row of the table whose `column` holds one of `values`. */
	deleteRowsWhere(tableId: string, column: string, values: string[]): Promise<void>;
	deleteUser(id: string): Promise<void>;
}

const tablesOf = (plan: SamplePlan): [string, PlannedRow[]][] => [
	[TABLES.profiles, plan.profiles],
	[TABLES.notes, plan.notes],
	[TABLES.replies, plan.replies],
	[TABLES.links, plan.links]
];

/**
 * Throws, naming what it found, unless everything the plan would write is
 * free or already the sample's own: a user with a sample id must carry the
 * sample label, each handle must be free or held by that sample, and each row
 * id must be free or a row a sample user wrote (profiles: under a sample id).
 */
async function checkFree(api: SeedApi, plan: SamplePlan): Promise<void> {
	const ours = new Set(plan.users.map((u) => u.id));
	for (const user of plan.users) {
		const there = await api.getUser(user.id);
		if (there && !there.labels.includes(SAMPLE_LABEL))
			throw new Error(
				`seed: user ${user.id} is there without the "${SAMPLE_LABEL}" label, so it is not a sample; nothing was written.`
			);
	}
	for (const profile of plan.profiles) {
		const handle = profile.data.handle as string;
		const holders = await api.profileIdsWithHandle(handle);
		if (holders.some((id) => id !== profile.id))
			throw new Error(`seed: the handle @${handle} belongs to someone else; nothing was written.`);
	}
	for (const [tableId, rows] of tablesOf(plan))
		for (const row of rows) {
			const there = await api.getRow(tableId, row.id);
			if (!there) continue;
			const owner = tableId === TABLES.profiles ? there.$id : there.authorId;
			if (typeof owner !== 'string' || !ours.has(owner))
				throw new Error(
					`seed: ${tableId} row ${row.id} is there and was not written by a sample; nothing was written.`
				);
		}
}

/**
 * Makes the sample users (labelled) and writes their rows, oldest tables
 * first, after checking that nothing it would touch belongs to anyone else.
 */
export async function seedSample(api: SeedApi, plan: SamplePlan): Promise<void> {
	await checkFree(api, plan);
	for (const user of plan.users) {
		const there = await api.getUser(user.id);
		if (!there) {
			await api.createUser(user.id, user.name);
			await api.setLabels(user.id, [SAMPLE_LABEL]);
		}
	}
	for (const [tableId, rows] of tablesOf(plan))
		for (const row of rows) await api.upsertRow(tableId, row);
}

/**
 * Deletes what the sample users wrote (links, replies, notes), their profiles,
 * then the users. A sample user is one labelled SAMPLE_LABEL whose id starts
 * with `sample-` and is in the plan; nobody else is touched. Returns how many
 * there were.
 */
export async function removeSample(api: SeedApi, plan: SamplePlan): Promise<number> {
	const planned = new Set(plan.users.map((u) => u.id));
	const ids = (await api.sampleUserIds()).filter(
		(id) => id.startsWith('sample-') && planned.has(id)
	);
	if (!ids.length) return 0;
	for (let i = 0; i < ids.length; i += PER_QUERY) {
		const chunk = ids.slice(i, i + PER_QUERY);
		for (const tableId of [TABLES.links, TABLES.replies, TABLES.notes])
			await api.deleteRowsWhere(tableId, 'authorId', chunk);
		await api.deleteRowsWhere(TABLES.profiles, '$id', chunk);
	}
	for (const id of ids) await api.deleteUser(id);
	return ids.length;
}

/** SeedApi over a server client (the key never leaves it). */
function appwriteApi(client: Client): SeedApi {
	const users = new Users(client);
	const tables = new TablesDB(client);
	return {
		async getUser(id) {
			try {
				return await users.get({ userId: id });
			} catch (e) {
				if ((e as { code?: number }).code === 404) return null;
				throw e;
			}
		},
		async createUser(id, name) {
			await users.create({ userId: id, name });
		},
		async setLabels(id, labels) {
			await users.updateLabels({ userId: id, labels });
		},
		async getRow(tableId, id) {
			try {
				return await tables.getRow({ databaseId: DATABASE_ID, tableId, rowId: id });
			} catch (e) {
				if ((e as { code?: number }).code === 404) return null;
				throw e;
			}
		},
		async profileIdsWithHandle(handle) {
			const list = await tables.listRows({
				databaseId: DATABASE_ID,
				tableId: TABLES.profiles,
				queries: [Query.equal('handle', handle), Query.select(['$id']), Query.limit(5)]
			});
			return list.rows.map((r) => r.$id);
		},
		async upsertRow(tableId, row) {
			await tables.upsertRow({
				databaseId: DATABASE_ID,
				tableId,
				rowId: row.id,
				data: row.data,
				permissions: row.permissions
			});
		},
		async sampleUserIds() {
			const list = await users.list({
				queries: [Query.contains('labels', [SAMPLE_LABEL]), Query.limit(100)]
			});
			return list.users.map((u) => u.$id);
		},
		async deleteRowsWhere(tableId, column, values) {
			await tables.deleteRows({
				databaseId: DATABASE_ID,
				tableId,
				queries: [Query.equal(column, values)]
			});
		},
		async deleteUser(id) {
			await users.delete({ userId: id });
		}
	};
}

const say = (line: string) => process.stdout.write(`${line}\n`);

async function main(args: string[]): Promise<void> {
	const root = new URL('..', import.meta.url).pathname;
	for (const [name, value] of Object.entries(
		loadEnv('develop', root, ['APPWRITE_', 'PUBLIC_APPWRITE_'])
	))
		process.env[name] ??= value;
	const project = process.env.PUBLIC_APPWRITE_PROJECT_ID || DEVELOP_PROJECT;
	const endpoint = process.env.PUBLIC_APPWRITE_ENDPOINT || DEVELOP_ENDPOINT;
	const key = process.env.APPWRITE_API_KEY ?? '';
	checkTarget(endpoint, project);
	if (!key)
		throw new Error(
			'seed: APPWRITE_API_KEY is not set. Put a develop key (users.read, users.write, rows.read, rows.write) in .env.develop.'
		);
	const api = appwriteApi(new Client().setEndpoint(endpoint).setProject(project).setKey(key));

	const plan = samplePlan(new Date());
	if (args.includes('--remove')) {
		const n = await removeSample(api, plan);
		say(`seed: removed ${n} sample users, their profiles, notes, replies and links.`);
		return;
	}
	await seedSample(api, plan);
	say(
		`seed: ${plan.users.length} sample users (label "${SAMPLE_LABEL}"), ` +
			`${plan.profiles.length} profiles, ${plan.notes.length} notes, ` +
			`${plan.replies.length} replies, ${plan.links.length} links in ${project}.`
	);
}

if (import.meta.main) {
	main(process.argv.slice(2)).catch((e: unknown) => {
		// Appwrite's error text names the request, never the key.
		console.error(e instanceof Error ? e.message : 'seed: failed.');
		process.exitCode = 1;
	});
}
