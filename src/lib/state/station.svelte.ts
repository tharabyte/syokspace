// One station's panel (6.1, 6.3): its people, your place in it, and for its
// founder (the one who keeps it) the invite search and handing it over (6.5 to 6.8). Its board is the notes at `st:<id>`, which the
// notes session reads like any place's.
import { SvelteMap } from 'svelte/reactivity';
import { DataError } from '#lib/data/errors.ts';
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
	handOver: (stationId: string, toUserId: string) => Promise<StationRow>;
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
		inviteToStation: stations.inviteToStation,
		handOver: stations.handOver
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
	/** It was handed over: your stations are read again. */
	changed?: () => void;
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

/** Hand over (6.6 to 6.8): the member search, who is picked, and a refusal. */
export class HandOver {
	/** The search over its members, by name or @handle. */
	query = $state('');
	/** Asked about (6.7): "Give Rooftop watchers to Siti?". */
	picked = $state.raw<StationPerson | null>(null);
	/** Cannot take it: they keep the most stations already (6.8). */
	refused = $state.raw<StationPerson | null>(null);
	busy = $state(false);
	/** Why it did not go, in words, shown where it asks. */
	error = $state<string | null>(null);
}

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
	/** Hand over, while it is open. */
	handing = $state<HandOver | null>(null);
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

	/** Its keeper may hand it over once another member (not someone invited) is in it. */
	get canHandOver(): boolean {
		const me = this.#options.me();
		return (
			this.role === 'founder' && this.members.some((m) => m.role === 'member' && m.userId !== me)
		);
	}

	/** Whom it can be handed to: its members, never you or someone invited, as the search narrows them. */
	get candidates(): StationPerson[] {
		const q = (this.handing?.query ?? '').trim().replace(/^@+/, '').toLocaleLowerCase();
		return this.people.filter(
			(p) =>
				p.role === 'member' &&
				!p.me &&
				(!q || p.name.toLocaleLowerCase().includes(q) || p.handle.toLocaleLowerCase().includes(q))
		);
	}

	startHandOver(): void {
		if (this.canHandOver) this.handing = new HandOver();
	}

	stopHandOver(): void {
		if (!this.handing?.busy) this.handing = null;
	}

	/** Picked: it asks first. */
	pick(person: StationPerson): void {
		const handing = this.handing;
		if (!handing || handing.busy) return;
		handing.error = null;
		handing.refused = null;
		handing.picked = person;
	}

	/** Cancel on the asking: back to the picker. */
	unpick(): void {
		if (this.handing && !this.handing.busy) {
			this.handing.picked = null;
			this.handing.error = null;
		}
	}

	/** Pick someone else, after a refusal. */
	pickAgain(): void {
		if (this.handing) this.handing.refused = null;
	}

	/**
	 * Hands it to the one picked. Done: hand over closes, its people are read
	 * again and it says who keeps it. They keep the most stations already: it
	 * says so and they can pick again. Otherwise the asking says why.
	 */
	async confirmHandOver(): Promise<void> {
		const handing = this.handing;
		const person = handing?.picked;
		if (!handing || !person || handing.busy) return;
		handing.busy = true;
		handing.error = null;
		try {
			await (await this.#ready()).handOver(this.id, person.id);
			this.handing = null;
			this.#options.say(messages.handedOver(person.name, this.station?.name ?? messages.station));
			this.#options.changed?.();
			await this.load();
		} catch (e) {
			if (e instanceof DataError && e.code === 'over-limit') {
				handing.picked = null;
				handing.refused = person;
			} else if (e instanceof DataError && e.code === 'not-allowed') {
				handing.error = messages.handOverNotAllowed;
			} else handing.error = stationErrorWords(e, messages.stationNotChanged);
		} finally {
			handing.busy = false;
		}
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
