// One station's panel (6.1, 6.3): its people, your place in it, and for its
// founder the invite search. Its board is the notes at `st:<id>`, which the
// notes session reads like any place's.
import { SvelteMap } from 'svelte/reactivity';
import type { ProfileRow, StationMemberRow, StationRow } from '#lib/data/types.ts';
import { messages } from '#lib/i18n/messages.ts';
import type { StationRole } from '#lib/station.ts';
import { PEOPLE_WAIT_MS } from './find.svelte.ts';
import { moment } from './letterDays.ts';
import { stationErrorWords } from './stationWords.ts';

/** People an invite search shows at most. */
export const INVITE_FOUND = 5;

export type StationTab = 'notes' | 'people';

export type StationViewDeps = {
	listMembers: (stationId: string) => Promise<StationMemberRow[]>;
	getProfiles: (ids: readonly string[]) => Promise<Map<string, ProfileRow>>;
	searchProfiles: (query: string, limit?: number) => Promise<ProfileRow[]>;
	inviteToStation: (input: { stationId: string; userId: string }) => Promise<StationMemberRow>;
};

async function loadDeps(): Promise<StationViewDeps> {
	const [stations, profiles] = await Promise.all([
		import('#lib/data/stations.ts'),
		import('#lib/data/profiles.ts')
	]);
	return {
		listMembers: stations.listMembers,
		getProfiles: profiles.getProfiles,
		searchProfiles: profiles.searchProfiles,
		inviteToStation: stations.inviteToStation
	};
}

export type StationViewOptions = {
	deps?: StationViewDeps;
	/** Your user id, or null for a guest. */
	me: () => string | null;
	/** The station's row, as far as known. */
	station: () => StationRow | null;
	/** Your place in it from your own rows, for when its rows are not yours to read. */
	roleAt: () => StationRole | null;
	/** A passing message. */
	say: (text: string) => void;
};

/** A person of the station as its People tab lists them. */
export type StationPerson = {
	id: string;
	name: string;
	handle: string;
	hue: number;
	me: boolean;
	role: StationRole;
};

const ORDER: Record<StationRole, number> = { founder: 0, member: 1, invited: 2 };

export class StationView {
	readonly id: string;
	tab = $state<StationTab>('notes');
	members = $state.raw<StationMemberRow[]>([]);
	loading = $state(true);
	error = $state<string | null>(null);
	/** People the invite search found, not in the station. */
	found = $state.raw<ProfileRow[]>([]);
	inviting = $state(false);
	inviteError = $state<string | null>(null);
	/** Leave station is asking first. */
	askingLeave = $state(false);
	/** Why leaving did not go, in words, shown in its dialog. */
	leaveError = $state<string | null>(null);
	readonly profiles = new SvelteMap<string, ProfileRow | null>();

	#query = $state('');
	#options: StationViewOptions;
	#deps: StationViewDeps | null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#searches = 0;

	constructor(id: string, options: StationViewOptions) {
		this.id = id;
		this.#options = options;
		this.#deps = options.deps ?? null;
	}

	async #ready(): Promise<StationViewDeps> {
		this.#deps ??= await loadDeps();
		return this.#deps;
	}

	get station(): StationRow | null {
		return this.#options.station();
	}

	/** Your place here: your own row among its people, else from your rows. */
	get role(): StationRole | null {
		const me = this.#options.me();
		const mine = me ? this.members.find((m) => m.userId === me) : undefined;
		return mine?.role ?? this.#options.roleAt();
	}

	/** Its people, the founder first; invited people only for the founder. */
	get people(): StationPerson[] {
		const me = this.#options.me();
		const founder = this.role === 'founder';
		return this.members
			.filter((m) => founder || m.role !== 'invited')
			.toSorted((a, b) => ORDER[a.role] - ORDER[b.role])
			.map((m) => {
				const profile = this.profiles.get(m.userId);
				return {
					id: m.userId,
					name: profile?.name ?? messages.aTraveller,
					handle: profile?.handle ?? '',
					hue: profile?.hue ?? 0,
					me: m.userId === me,
					role: m.role
				};
			});
	}

	/** The faces at its head: its founder and members, never the invited. */
	get faces(): { name: string; hue: number }[] {
		return this.people.filter((p) => p.role !== 'invited');
	}

	/** Reads its people and their names. */
	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const deps = await this.#ready();
			const rows = await deps.listMembers(this.id);
			const ids = rows.map((r) => r.userId).filter((id) => !this.profiles.has(id));
			const found = ids.length > 0 ? await deps.getProfiles(ids) : null;
			for (const id of ids) this.profiles.set(id, found?.get(id) ?? null);
			this.members = rows;
		} catch (e) {
			this.error = stationErrorWords(e, messages.peopleNotLoaded);
		} finally {
			this.loading = false;
		}
	}

	/** The invite search's words; people are looked for once the typing pauses. */
	get query(): string {
		return this.#query;
	}

	set query(value: string) {
		this.#query = value;
		clearTimeout(this.#timer);
		this.inviteError = null;
		if (!value.trim().replace(/^@+/, '')) {
			this.#searches += 1;
			this.found = [];
			return;
		}
		this.#timer = setTimeout(() => void this.#search(value), PEOPLE_WAIT_MS);
	}

	async #search(query: string): Promise<void> {
		const search = ++this.#searches;
		try {
			const deps = await this.#ready();
			// asks past the people already in, so they never crowd out the rest
			const rows = await deps.searchProfiles(query, INVITE_FOUND + this.members.length);
			if (search !== this.#searches) return;
			const inside = this.members.map((m) => m.userId);
			this.found = rows.filter((p) => !inside.includes(p.$id)).slice(0, INVITE_FOUND);
		} catch (e) {
			if (search === this.#searches)
				this.inviteError = stationErrorWords(e, messages.stationNotChanged);
		}
	}

	/** Invites someone (the founder only): they show as invited at once. */
	async invite(person: ProfileRow): Promise<void> {
		if (this.inviting) return;
		this.inviting = true;
		this.inviteError = null;
		try {
			const answer = (await (
				await this.#ready()
			).inviteToStation({
				stationId: this.id,
				userId: person.$id
			})) as StationMemberRow | null;
			// an answer with no row still invited them: their row is made here until read again
			const now = moment(Date.now()).toISOString();
			const row: StationMemberRow = answer ?? {
				...({} as StationMemberRow),
				$id: `${this.id}-${person.$id}`,
				$createdAt: now,
				$updatedAt: now,
				stationId: this.id,
				userId: person.$id,
				role: 'invited',
				joinedAt: null
			};
			this.profiles.set(person.$id, person);
			this.members = [...this.members.filter((m) => m.userId !== row.userId), row];
			this.found = this.found.filter((p) => p.$id !== person.$id);
			this.#options.say(messages.invitedName(person.name));
		} catch (e) {
			this.inviteError = stationErrorWords(e, messages.stationNotChanged);
		} finally {
			this.inviting = false;
		}
	}

	dispose(): void {
		clearTimeout(this.#timer);
		this.#searches += 1;
	}
}
