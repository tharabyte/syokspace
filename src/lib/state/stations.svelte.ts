// Stations (6.1 to 6.4): every station you may see, put in the sky; your own
// rows (stations you founded, are in, or are invited to); founding one; and
// answering an invitation or leaving. The data functions come in as deps so
// tests pass stand-ins; the real ones load on first use, in the browser.
import { DataError } from '#lib/data/errors.ts';
import type { NewStation, StationChange } from '#lib/data/stations.ts';
import type { ProfileRow, StationMemberRow, StationRow } from '#lib/data/types.ts';
import type { StationMark } from '#lib/engine/api.ts';
import { messages } from '#lib/i18n/messages.ts';
import { STATIONS_FOUNDED_MAX } from '#lib/limits.ts';
import {
	checkStation,
	STATION_MODELS,
	type StationModel,
	type StationRole,
	type StationVisibility
} from '#lib/station.ts';
import { SvelteMap } from 'svelte/reactivity';
import { moment } from './letterDays.ts';
import { ago } from './noteWords.ts';
import { stationErrorWords } from './stationWords.ts';
import type { UpdateItem } from './updateItems.ts';

/** How long after a station or member row changes the lists are read again, so a burst reads once. */
export const STATIONS_SETTLE_MS = 1000;

export type StationsDeps = {
	listVisibleStations: () => Promise<StationRow[]>;
	myMemberships: (userId: string) => Promise<StationMemberRow[]>;
	listMembers: (stationId: string) => Promise<StationMemberRow[]>;
	getProfiles: (ids: readonly string[]) => Promise<Map<string, ProfileRow>>;
	newStationId: () => string;
	foundStation: (input: NewStation) => Promise<{ station: StationRow; member: StationMemberRow }>;
	acceptInvite: (stationId: string) => Promise<StationMemberRow>;
	declineInvite: (stationId: string) => Promise<void>;
	leaveStation: (stationId: string) => Promise<void>;
	watchStations: (
		onChange: (change: StationChange) => void,
		onError?: (error: DataError) => void
	) => () => void;
};

async function loadDeps(): Promise<StationsDeps> {
	const [stations, profiles] = await Promise.all([
		import('#lib/data/stations.ts'),
		import('#lib/data/profiles.ts')
	]);
	return {
		listVisibleStations: stations.listVisibleStations,
		myMemberships: stations.myMemberships,
		listMembers: stations.listMembers,
		getProfiles: profiles.getProfiles,
		newStationId: stations.newStationId,
		foundStation: stations.foundStation,
		acceptInvite: stations.acceptInvite,
		declineInvite: stations.declineInvite,
		leaveStation: stations.leaveStation,
		watchStations: stations.watchStations
	};
}

/** The parts of the sky stations use. */
export interface StationsSky {
	showStations(stations: StationMark[]): void;
}

export type StationsOptions = {
	deps?: StationsDeps;
	/** Your user id, or null for a guest. */
	me: () => string | null;
	sky: () => StationsSky | undefined;
	/** A passing message. */
	say: (text: string) => void;
	askSignIn: () => void;
	/** A station was handed to you while you are here (6.9): its row, and who kept it before. */
	handedYou?: (station: StationRow, from: string) => void;
	now?: () => number;
};

/** A station handed to you this visit: Updates lists it. */
type Handed = { station: StationRow; from: string; at: string };

/** A station being founded (6.2), beside the star you are nearest. */
export class FoundDraft {
	readonly place: { key: string; name: string };
	/** Made once, kept across tries, so the station is never founded twice. */
	stationId: string | null = null;
	name = $state('');
	model = $state<StationModel>(STATION_MODELS[0]);
	visibility = $state<StationVisibility>('private');
	busy = $state(false);
	error = $state<string | null>(null);

	constructor(place: { key: string; name: string }) {
		this.place = place;
	}
}

/** What an invitation shows: the station, and who invited you (its founder). */
export type Invitation = { station: StationRow; member: StationMemberRow; from: string };

const outcomeUnknown = (e: unknown) => !(e instanceof DataError) || e.outcomeUnknown;

export class Stations {
	/** Every station you may read, newest first. */
	visible = $state.raw<StationRow[]>([]);
	/** Your own rows, newest first; null before they are read, and for a guest. */
	memberships = $state.raw<StationMemberRow[] | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);
	/** Stations whose invitation is being answered, or that you are leaving. */
	busy = $state.raw<string[]>([]);
	/** The people you share a station with, each with the stations you share; null before read. */
	fellows = $state.raw<Map<string, string[]> | null>(null);
	readonly profiles = new SvelteMap<string, ProfileRow | null>();
	/** Stations handed to you this visit, newest first. */
	#handed = $state.raw<Handed[]>([]);
	/** The people in each station you are invited to, for its faces. */
	readonly #members = new SvelteMap<string, StationMemberRow[]>();

	#deps: StationsDeps | null;
	#options: StationsOptions;
	#now: () => number;
	#stop: (() => void) | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** Bumped on clear, so an answer from before it changes nothing. */
	#era = 0;
	/** Bumped by each read and each answer written here, so only the newest read applies. */
	#seq = 0;

	constructor(options: StationsOptions) {
		this.#options = options;
		this.#deps = options.deps ?? null;
		this.#now = options.now ?? Date.now;
	}

	async #ready(): Promise<StationsDeps> {
		this.#deps ??= await loadDeps();
		return this.#deps;
	}

	/** A station you may read, by id. */
	station(id: string): StationRow | null {
		return this.visible.find((s) => s.$id === id) ?? null;
	}

	/** Your place in a station, or null when you have none there. */
	roleAt(id: string): StationRole | null {
		return this.memberships?.find((m) => m.stationId === id)?.role ?? null;
	}

	/** A person's name, as far as known. */
	nameOf(userId: string): string {
		return this.profiles.get(userId)?.name ?? messages.aTraveller;
	}

	/** A few of the people in a station you are invited to (its founder and members), as faces. */
	facesOf(id: string): { name: string; hue: number }[] {
		return (this.#members.get(id) ?? []).flatMap((m) => {
			// the inviter is named on the invitation, so their face is not shown again
			const inviter = this.station(id)?.founderId;
			const p = m.role === 'invited' || m.userId === inviter ? null : this.profiles.get(m.userId);
			return p ? [{ name: p.name, hue: p.hue }] : [];
		});
	}

	/** Invitations waiting for you, newest first. */
	get invitations(): Invitation[] {
		return (this.memberships ?? []).flatMap((member) => {
			const station = member.role === 'invited' ? this.station(member.stationId) : null;
			return station ? [{ station, member, from: this.nameOf(station.founderId) }] : [];
		});
	}

	/** The stations you founded or are in, newest first. */
	get yours(): { station: StationRow; role: StationRole }[] {
		return (this.memberships ?? []).flatMap((member) => {
			const station = member.role === 'invited' ? null : this.station(member.stationId);
			return station ? [{ station, role: member.role }] : [];
		});
	}

	/** How many stations you founded. */
	get founded(): number {
		return (this.memberships ?? []).filter((m) => m.role === 'founder').length;
	}

	/**
	 * The stations you keep, for Delete my account (9.5): those another member
	 * is in, to hand over first, and those only you are in, which close.
	 * Invited people do not count. Null until loadFellows has read who is in them.
	 */
	get kept(): { handOver: StationRow[]; closes: StationRow[] } | null {
		const fellows = this.fellows;
		if (!fellows) return null;
		const shared = [...fellows.values()].flat();
		const mine = this.yours.filter((s) => s.role === 'founder').map((s) => s.station);
		return {
			handOver: mine.filter((s) => shared.includes(s.$id)),
			closes: mine.filter((s) => !shared.includes(s.$id))
		};
	}

	/**
	 * Your invitations as updates, "Siti invited you", and the stations handed
	 * to you this visit, "Mei handed you Haze watch. You keep it now.".
	 */
	updates(placeName: (key: string) => string | null): UpdateItem[] {
		const now = this.#now();
		const sub = (station: StationRow) => {
			const beside = placeName(station.place);
			return beside ? messages.stationBesidePlace(station.name, beside) : station.name;
		};
		const invites: UpdateItem[] = this.invitations.map(({ station, member, from }) => ({
			id: `invite:${station.$id}`,
			kind: 'invite',
			title: messages.invitedYou(from),
			sub: sub(station),
			end: ago(member.$createdAt, now),
			at: member.$createdAt
		}));
		const handed: UpdateItem[] = this.#handed.map(({ station, from, at }) => {
			// the title names the station, so the line under it says only where
			const beside = placeName(station.place);
			return {
				id: `station:${station.$id}`,
				kind: 'station',
				title: messages.handedYou(from, station.name),
				sub: beside ? messages.stationBeside(beside) : messages.station,
				end: ago(at, now),
				at
			};
		});
		return [...invites, ...handed];
	}

	/**
	 * Stations you are now the keeper of that you were a member of at the last
	 * read: handed to you while you are here. Each is said once.
	 */
	async #noticeHanded(
		before: StationMemberRow[] | null,
		was: StationRow[],
		now: StationMemberRow[] | null
	): Promise<void> {
		if (!before || !now) return;
		const handed = now.flatMap((m) => {
			const prior = before.find((b) => b.stationId === m.stationId);
			const row = this.station(m.stationId);
			const from = was.find((s) => s.$id === m.stationId)?.founderId;
			return m.role === 'founder' && prior?.role === 'member' && row && from ? [{ row, from }] : [];
		});
		if (handed.length === 0) return;
		await this.#people(handed.map((h) => h.from));
		const at = moment(this.#now()).toISOString();
		for (const { row, from } of handed) {
			const name = this.nameOf(from);
			this.#handed = [
				{ station: row, from: name, at },
				...this.#handed.filter((h) => h.station.$id !== row.$id)
			];
			this.#options.handedYou?.(row, name);
		}
	}

	#show(): void {
		this.#options.sky()?.showStations(
			this.visible.map((r) => ({
				id: r.$id,
				name: r.name,
				beside: r.place,
				model: r.model,
				hue: r.hue
			}))
		);
	}

	/** Reads the names not yet known. */
	async #people(ids: readonly string[]): Promise<void> {
		const missing = ids.filter((id, i) => ids.indexOf(id) === i && !this.profiles.has(id));
		if (missing.length === 0) return;
		try {
			const found = await (await this.#ready()).getProfiles(missing);
			for (const id of missing) this.profiles.set(id, found.get(id) ?? null);
		} catch {
			// names that did not load read "A traveller"
		}
	}

	/** Reads the stations you may see (and yours, signed in) and puts them in the sky. */
	async load(): Promise<void> {
		const seq = ++this.#seq;
		const era = this.#era;
		const current = () => era === this.#era && seq === this.#seq;
		const me = this.#options.me();
		this.loading = true;
		this.error = null;
		try {
			const deps = await this.#ready();
			const [visible, memberships] = await Promise.all([
				deps.listVisibleStations(),
				me ? deps.myMemberships(me) : Promise.resolve(null)
			]);
			if (!current()) return;
			const before = this.memberships;
			const was = this.visible;
			this.visible = visible;
			this.memberships = memberships;
			this.#show();
			void this.#noticeHanded(before, was, memberships);
			const invited = (memberships ?? []).filter((m) => m.role === 'invited');
			const people = await Promise.all(
				invited.map((m) => deps.listMembers(m.stationId).catch(() => [] as StationMemberRow[]))
			);
			if (!current()) return;
			this.#members.clear();
			invited.forEach((m, i) => this.#members.set(m.stationId, people[i]));
			await this.#people([
				...invited.flatMap((m) => this.station(m.stationId)?.founderId ?? []),
				...people.flat().flatMap((m) => (m.role === 'invited' ? [] : [m.userId]))
			]);
		} catch (e) {
			if (current()) this.error = stationErrorWords(e, messages.stationsNotLoaded);
		} finally {
			if (current()) this.loading = false;
		}
	}

	/** Writes an answer here: reads started before it no longer apply. */
	#write(apply: () => void): void {
		this.#seq += 1;
		this.loading = false;
		apply();
	}

	/** Listens for stations and members changing, and reads again shortly after. */
	start(): void {
		if (this.#stop) return;
		const era = this.#era;
		void this.#ready().then((deps) => {
			if (era !== this.#era || this.#stop) return;
			this.#stop = deps.watchStations(() => {
				clearTimeout(this.#timer);
				this.#timer = setTimeout(() => void this.load(), STATIONS_SETTLE_MS);
			});
		});
	}

	/** Signed out: your rows go, and the sky shows what a guest may see. */
	clear(): Promise<void> {
		this.#era += 1;
		clearTimeout(this.#timer);
		this.#stop?.();
		this.#stop = null;
		this.memberships = null;
		this.fellows = null;
		this.#handed = [];
		this.busy = [];
		this.#members.clear();
		return this.load();
	}

	async #answer(
		id: string,
		run: (deps: StationsDeps, alive: () => boolean) => Promise<unknown>,
		refused: (words: string) => void = this.#options.say
	): Promise<boolean> {
		if (!this.#options.me()) {
			this.#options.askSignIn();
			return false;
		}
		if (this.busy.includes(id)) return false;
		const era = this.#era;
		this.busy = [...this.busy, id];
		try {
			await run(await this.#ready(), () => era === this.#era);
			if (era !== this.#era) return false;
			this.fellows = null;
			await this.load();
			return true;
		} catch (e) {
			if (era === this.#era) refused(stationErrorWords(e, messages.stationNotChanged));
			return false;
		} finally {
			if (era === this.#era) this.busy = this.busy.filter((b) => b !== id);
		}
	}

	/** Accepts an invitation: you become a member. */
	accept(id: string): Promise<boolean> {
		return this.#answer(id, async (deps, alive) => {
			const row = await deps.acceptInvite(id);
			if (alive())
				this.#write(() => {
					this.memberships = (this.memberships ?? []).map((m) => (m.stationId === id ? row : m));
				});
		});
	}

	/** Declines an invitation: it goes at once. */
	decline(id: string): Promise<boolean> {
		return this.#answer(id, async (deps, alive) => {
			await deps.declineInvite(id);
			if (alive()) this.#drop(id);
		});
	}

	/** Leaves a station you are a member of; `refused` hears why it did not go, else a passing message does. */
	leave(id: string, refused?: (words: string) => void): Promise<boolean> {
		return this.#answer(
			id,
			async (deps, alive) => {
				await deps.leaveStation(id);
				if (alive()) this.#drop(id);
			},
			refused
		);
	}

	/** Your row at a station goes. */
	#drop(id: string): void {
		this.#write(() => {
			this.memberships = (this.memberships ?? []).filter((m) => m.stationId !== id);
		});
	}

	/** A new station to found beside a place. */
	newFound(place: { key: string; name: string }): FoundDraft {
		return new FoundDraft(place);
	}

	/**
	 * Founds the draft's station under its one id and puts it in the sky. Null
	 * when refused, with the draft's error in words; when it cannot tell if the
	 * station was founded, the id stays for a try that cannot found it twice.
	 */
	async found(draft: FoundDraft): Promise<StationRow | null> {
		const me = this.#options.me();
		if (!me) {
			this.#options.askSignIn();
			return null;
		}
		if (draft.busy) return null;
		draft.error = null;
		const check = checkStation({
			name: draft.name,
			model: draft.model,
			visibility: draft.visibility
		});
		if (!check.ok) {
			draft.error =
				check.problems.name === 'name-empty'
					? messages.stationNameEmpty
					: check.problems.name === 'name-too-long'
						? messages.stationNameTooLong([...draft.name.trim()].length)
						: messages.stationNotFounded;
			return null;
		}
		if (!draft.stationId && this.founded >= STATIONS_FOUNDED_MAX) {
			draft.error = messages.foundAll;
			return null;
		}
		const era = this.#era;
		const deps = await this.#ready();
		draft.busy = true;
		try {
			const { station, member } = await deps.foundStation({
				stationId: (draft.stationId ??= deps.newStationId()),
				place: draft.place.key,
				...check.value
			});
			if (era !== this.#era) return null;
			this.#write(() => {
				this.visible = [station, ...this.visible.filter((s) => s.$id !== station.$id)];
				this.memberships = [
					member,
					...(this.memberships ?? []).filter((m) => m.$id !== member.$id)
				];
			});
			this.#show();
			return station;
		} catch (e) {
			draft.error = outcomeUnknown(e)
				? messages.stationMaybeFounded
				: stationErrorWords(e, messages.stationNotFounded, { founding: true });
			if (!outcomeUnknown(e)) draft.stationId = null;
			return null;
		} finally {
			draft.busy = false;
		}
	}

	/** Reads who is in each station you are in, to know whom you can write to. */
	async loadFellows(): Promise<void> {
		const me = this.#options.me();
		if (!me) return;
		const era = this.#era;
		const deps = await this.#ready();
		const ids = this.yours.map((s) => s.station.$id);
		try {
			const lists = await Promise.all(ids.map((id) => deps.listMembers(id)));
			if (era !== this.#era) return;
			const fellows = new SvelteMap<string, string[]>();
			for (const row of lists.flat()) {
				if (row.userId === me || row.role === 'invited') continue;
				fellows.set(row.userId, [...(fellows.get(row.userId) ?? []), row.stationId]);
			}
			this.fellows = fellows;
			await this.#people([...fellows.keys()]);
		} catch {
			// with no fellows known, nobody can be written to until it is read again
		}
	}

	/** The stations you share with someone, as founder or member both. */
	sharedWith(userId: string): string[] {
		return this.fellows?.get(userId) ?? [];
	}
}
