// Letters (7.1 to 7.4): the letters for you and from you, opening one at its
// station once its day has come, changing or taking back one you sent before
// it opens, and writing one. The data functions come in as deps so tests pass
// stand-ins; the real ones load on first use, in the browser.
import { SvelteMap } from 'svelte/reactivity';
import { DataError } from '#lib/data/errors.ts';
import type { LetterChange, NewLetter } from '#lib/data/letters.ts';
import type { PhotoProblem } from '#lib/data/photos.ts';
import type { LetterBodyRow, LetterRow, ProfileRow } from '#lib/data/types.ts';
import { messages } from '#lib/i18n/messages.ts';
import { canOpen, checkLetter, checkLetterText } from '#lib/letter.ts';
import { LETTER_MAX_CHARS } from '#lib/limits.ts';
import { moment, opensRange, startOfDay } from './letterDays.ts';
import { ago, photoProblemWords } from './noteWords.ts';
import { day, letterErrorWords } from './stationWords.ts';
import type { UpdateItem } from './updateItems.ts';

/** How often the letters' clock reads the time, so a letter's day comes on screen. */
export const CLOCK_MS = 60_000;

/** How long after a letter changes the lists are read again, so a burst reads once. */
export const LETTERS_SETTLE_MS = 1000;

export type LettersDeps = {
	lettersFor: (userId: string) => Promise<LetterRow[]>;
	lettersFrom: (userId: string) => Promise<LetterRow[]>;
	letterBody: (letterId: string) => Promise<LetterBodyRow | null>;
	openLetter: (letterId: string) => Promise<{ letter: LetterRow; body: LetterBodyRow }>;
	sendLetter: (input: NewLetter) => Promise<{ letter: LetterRow; body: LetterBodyRow }>;
	changeLetter: (input: { letterId: string; text: string }) => Promise<LetterBodyRow>;
	takeBackLetter: (letterId: string) => Promise<void>;
	newLetterId: () => string;
	watchLetters: (
		onChange: (change: LetterChange) => void,
		onError?: (error: DataError) => void
	) => () => void;
	getProfiles: (ids: readonly string[]) => Promise<Map<string, ProfileRow>>;
	checkPhoto: (file: { name: string; size: number; type: string }) => PhotoProblem | null;
	shrinkPhoto: (file: Blob) => Promise<Blob>;
	uploadPhoto: (blob: Blob) => Promise<string>;
	deletePhoto: (fileId: string) => Promise<void>;
	photoUrl: (fileId: string) => string;
};

async function loadDeps(): Promise<LettersDeps> {
	const [letters, photos, profiles] = await Promise.all([
		import('#lib/data/letters.ts'),
		import('#lib/data/photos.ts'),
		import('#lib/data/profiles.ts')
	]);
	return {
		lettersFor: letters.lettersFor,
		lettersFrom: letters.lettersFrom,
		letterBody: letters.letterBody,
		openLetter: letters.openLetter,
		sendLetter: letters.sendLetter,
		changeLetter: letters.changeLetter,
		takeBackLetter: letters.takeBackLetter,
		newLetterId: letters.newLetterId,
		watchLetters: letters.watchLetters,
		getProfiles: profiles.getProfiles,
		checkPhoto: photos.checkPhoto,
		shrinkPhoto: photos.shrinkPhoto,
		uploadPhoto: photos.uploadPhoto,
		deletePhoto: photos.deletePhoto,
		photoUrl: photos.photoUrl
	};
}

export type LettersOptions = {
	deps?: LettersDeps;
	/** Your user id, or null for a guest. */
	me: () => string | null;
	/** A passing message. */
	say: (text: string) => void;
	askSignIn: () => void;
	now?: () => number;
};

export { dateInput } from './letterDays.ts';

export type PickedPhoto = { file: File; url: string; problem: PhotoProblem | null };

/** A letter being written (7.2). */
export class LetterDraft {
	/** The letter's id: made once, kept across tries, so it never goes twice. */
	letterId: string | null = null;
	/** The photo once uploaded, kept across tries until a definite refusal takes it down. */
	photoId: string | null = null;
	to = $state<string | null>(null);
	at = $state<string | null>(null);
	text = $state('');
	photo = $state.raw<PickedPhoto | null>(null);
	/** The day it opens, as the date input holds it. */
	opensOn = $state('');
	sending = $state(false);
	error = $state<string | null>(null);
	#clock: () => number;

	/** `clock` is the time now, read reactively, so the days below move with it. */
	constructor(clock: () => number, prefill: { to?: string | null; at?: string | null } = {}) {
		this.#clock = clock;
		this.to = prefill.to ?? null;
		this.at = prefill.at ?? null;
	}

	/** The first day it may open: tomorrow. */
	get min(): string {
		return opensRange(this.#clock()).min;
	}

	/** The last day it may open. */
	get max(): string {
		return opensRange(this.#clock()).max;
	}

	/** Characters left; below zero when it is too long. */
	get left(): number {
		return LETTER_MAX_CHARS - [...this.text].length;
	}
}

/** A letter you sent, opened from Sent to read, change or take back before it opens. */
export class SentView {
	readonly letter: LetterRow;
	body = $state.raw<LetterBodyRow | null>(null);
	/** The words while changing them; null while not changing. */
	editing = $state<string | null>(null);
	busy = $state(false);
	error = $state<string | null>(null);
	/** Take it back is asking first. */
	askingTakeBack = $state(false);
	loaded: Promise<void> = Promise.resolve();

	constructor(letter: LetterRow) {
		this.letter = letter;
	}

	get text(): string {
		return this.editing ?? this.body?.text ?? '';
	}

	set text(value: string) {
		this.editing = value;
	}
}

/** Where a letter for you stands. */
export type LetterState = 'sealed' | 'ready' | 'opened';

const outcomeUnknown = (e: unknown) => !(e instanceof DataError) || e.outcomeUnknown;

export class Letters {
	/** Letters for you, newest first. */
	received = $state.raw<LetterRow[]>([]);
	/** Letters you wrote, newest first. */
	sent = $state.raw<LetterRow[]>([]);
	/** The lists have been read once. */
	read = $state(false);
	loading = $state(false);
	error = $state<string | null>(null);
	/** Words of letters you may read: opened ones for you, yours you looked at. */
	readonly bodies = new SvelteMap<string, LetterBodyRow>();
	readonly profiles = new SvelteMap<string, ProfileRow | null>();
	/** Letters being opened. */
	opening = $state.raw<string[]>([]);
	/** Why a letter did not open, in words, by letter. */
	readonly openError = new SvelteMap<string, string>();

	#deps: LettersDeps | null;
	#options: LettersOptions;
	#now: () => number;
	#stop: (() => void) | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** Letters opened this visit: they stay on their station's board, opened. */
	#openedHere: string[] = $state([]);
	#era = 0;
	/** Bumped by each read, so only the newest read applies. */
	#seq = 0;
	/** The time, moved on each minute while listening, so letters reach their day on screen. */
	#clock = $state(0);
	#ticker: ReturnType<typeof setInterval> | undefined;

	constructor(options: LettersOptions) {
		this.#options = options;
		this.#deps = options.deps ?? null;
		this.#now = options.now ?? Date.now;
		this.#clock = this.#now();
	}

	/** Reads the time again: a letter whose day came turns ready. */
	tick(): void {
		this.#clock = this.#now();
	}

	async #ready(): Promise<LettersDeps> {
		this.#deps ??= await loadDeps();
		return this.#deps;
	}

	/** A day as people read it: "1 Jan 2027", or "today". */
	day(iso: string): string {
		return day(iso, this.#clock);
	}

	/** Their name; a person read and found to have no profile left (an account deleted) is no longer here. */
	nameOf(userId: string): string {
		const profile = this.profiles.get(userId);
		if (profile === null) return messages.noLongerHere;
		return profile?.name ?? messages.aTraveller;
	}

	hueOf(userId: string): number {
		return this.profiles.get(userId)?.hue ?? 0;
	}

	photoUrl(fileId: string): string {
		return this.#deps?.photoUrl(fileId) ?? '';
	}

	/** Sealed before its day, ready once it has come, opened once read. */
	state(letter: LetterRow): LetterState {
		if (letter.openedAt || this.bodies.has(letter.$id)) return 'opened';
		return canOpen(letter, moment(this.#clock)) ? 'ready' : 'sealed';
	}

	/**
	 * When a letter for you opens, in words. In Letters: "Opens 1 Jan 2027",
	 * "Its day has come". At its station: "From Siti · opens 1 Jan 2027", then
	 * "Sealed 6 Dec 2026 · opens today" or "· its day has come". Opened, both:
	 * "Sealed … · opened …".
	 */
	when(letter: LetterRow, where: 'letters' | 'station'): string {
		const state = this.state(letter);
		const sealed = this.day(letter.$createdAt);
		if (state === 'opened')
			return messages.sealedOpened(sealed, this.day(letter.openedAt ?? letter.opensAt));
		const opens = this.day(letter.opensAt);
		if (where === 'letters')
			return state === 'ready' ? messages.itsDayHasCome : messages.opensOn(opens);
		if (state === 'sealed') return messages.fromOpens(this.nameOf(letter.fromId), opens);
		if (opens === messages.today) return messages.sealedOpens(sealed, opens);
		return messages.sealedDayCame(sealed);
	}

	/**
	 * A letter for you, titled. In Letters: "From Siti". At its station: "A
	 * letter for you" before its day (the line under it says from whom), "A
	 * letter for you from Siti" once it has come, "From Siti" opened.
	 */
	title(letter: LetterRow, where: 'letters' | 'station'): string {
		const from = this.nameOf(letter.fromId);
		const state = this.state(letter);
		if (where === 'letters' || state === 'opened') return messages.fromName(from);
		return state === 'sealed' ? messages.aLetterForYou : messages.aLetterForYouFrom(from);
	}

	/** Letters for you at a station: those not opened, and those opened there this visit. */
	atStation(stationId: string): LetterRow[] {
		return this.received.filter(
			(l) =>
				l.stationId === stationId &&
				(this.state(l) !== 'opened' || this.#openedHere.includes(l.$id))
		);
	}

	/** Letters for you not opened yet, as updates. */
	updates(stationName: (id: string) => string | null): UpdateItem[] {
		const now = this.#clock;
		return this.received.flatMap((l) => {
			const state = this.state(l);
			if (state === 'opened') return [];
			const at = state === 'ready' ? l.opensAt : l.$createdAt;
			return [
				{
					id: `letter:${l.$id}`,
					kind: 'letter' as const,
					title: messages.aLetterFrom(this.nameOf(l.fromId)),
					sub:
						state === 'ready'
							? messages.atStationDayCame(stationName(l.stationId) ?? messages.aStationYouLeft)
							: messages.atStationOpens(
									stationName(l.stationId) ?? messages.aStationYouLeft,
									this.day(l.opensAt)
								),
					end: ago(at, now),
					at
				}
			];
		});
	}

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

	/** Reads your letters, both ways, and the words of the ones opened for you. */
	async load(): Promise<void> {
		const me = this.#options.me();
		if (!me) return;
		const era = this.#era;
		const seq = ++this.#seq;
		const current = () => era === this.#era && seq === this.#seq;
		this.loading = true;
		this.error = null;
		try {
			const deps = await this.#ready();
			const [received, sent] = await Promise.all([deps.lettersFor(me), deps.lettersFrom(me)]);
			const unread = received.filter((l) => l.openedAt && !this.bodies.has(l.$id));
			const bodies = await Promise.all(unread.map((l) => deps.letterBody(l.$id)));
			if (!current()) return;
			for (const body of bodies) if (body) this.bodies.set(body.$id, body);
			this.received = received;
			this.sent = sent;
			this.read = true;
			await this.#people([...received.map((l) => l.fromId), ...sent.map((l) => l.toId)]);
		} catch (e) {
			if (current()) this.error = letterErrorWords(e, messages.lettersNotLoaded);
		} finally {
			if (current()) this.loading = false;
		}
	}

	/** Listens for letters changing, and reads again shortly after. */
	start(): void {
		if (this.#stop) return;
		const era = this.#era;
		void this.#ready().then((deps) => {
			if (era !== this.#era || this.#stop) return;
			this.#stop = deps.watchLetters(() => {
				clearTimeout(this.#timer);
				this.#timer = setTimeout(() => void this.load(), LETTERS_SETTLE_MS);
			});
		});
		clearInterval(this.#ticker);
		this.#ticker = setInterval(() => this.tick(), CLOCK_MS);
	}

	/** Signed out: nothing listed, nothing listening. */
	clear(): void {
		this.#era += 1;
		clearTimeout(this.#timer);
		clearInterval(this.#ticker);
		this.#ticker = undefined;
		this.#stop?.();
		this.#stop = null;
		this.received = [];
		this.sent = [];
		this.read = false;
		this.error = null;
		this.loading = false;
		this.bodies.clear();
		this.openError.clear();
		this.opening = [];
		this.#openedHere = [];
	}

	/** Opens a letter for you, once its day has come, and keeps its words. */
	async open(letterId: string): Promise<void> {
		if (!this.#options.me()) return this.#options.askSignIn();
		if (this.opening.includes(letterId)) return;
		const era = this.#era;
		this.opening = [...this.opening, letterId];
		this.openError.delete(letterId);
		try {
			const { letter, body } = await (await this.#ready()).openLetter(letterId);
			if (era !== this.#era) return;
			this.bodies.set(letterId, body);
			this.received = this.received.map((l) => (l.$id === letterId ? letter : l));
			this.#openedHere = [...this.#openedHere, letterId];
		} catch (e) {
			if (era === this.#era)
				this.openError.set(letterId, letterErrorWords(e, messages.letterNotOpened));
		} finally {
			if (era === this.#era) this.opening = this.opening.filter((id) => id !== letterId);
		}
	}

	/** A letter you sent, to read, change or take back; null when it is not yours. */
	view(letterId: string): SentView | null {
		const letter = this.sent.find((l) => l.$id === letterId);
		if (!letter) return null;
		const view = new SentView(letter);
		const known = this.bodies.get(letterId);
		const era = this.#era;
		if (known) view.body = known;
		else
			view.loaded = (async () => {
				try {
					const body = await (await this.#ready()).letterBody(letterId);
					if (era !== this.#era) return;
					if (body) {
						this.bodies.set(letterId, body);
						view.body = body;
					}
				} catch (e) {
					view.error = letterErrorWords(e, messages.lettersNotLoaded);
				}
			})();
		return view;
	}

	/** Saves the changed words of a letter you sent, before it opens. */
	async change(view: SentView): Promise<boolean> {
		if (view.busy || view.editing === null) return false;
		const check = checkLetterText(view.editing);
		if (!check.ok) {
			view.error =
				check.problem === 'text-empty'
					? messages.letterTextEmpty
					: messages.letterTooLong([...view.editing.trim()].length);
			return false;
		}
		view.busy = true;
		view.error = null;
		const era = this.#era;
		try {
			const body = await (
				await this.#ready()
			).changeLetter({
				letterId: view.letter.$id,
				text: check.value
			});
			if (era !== this.#era) return false;
			this.bodies.set(body.$id, body);
			view.body = body;
			view.editing = null;
			this.#options.say(messages.wordsChanged);
			return true;
		} catch (e) {
			view.error = letterErrorWords(e, messages.letterNotChanged);
			return false;
		} finally {
			view.busy = false;
		}
	}

	/** Takes back a letter you sent, before it opens: it leaves Sent. */
	async takeBack(view: SentView): Promise<boolean> {
		if (view.busy) return false;
		view.busy = true;
		view.error = null;
		const era = this.#era;
		try {
			await (await this.#ready()).takeBackLetter(view.letter.$id);
			if (era !== this.#era) return false;
			this.sent = this.sent.filter((l) => l.$id !== view.letter.$id);
			this.bodies.delete(view.letter.$id);
			this.#options.say(messages.letterTakenBack);
			return true;
		} catch (e) {
			view.error = letterErrorWords(e, messages.letterNotChanged);
			return false;
		} finally {
			view.busy = false;
			view.askingTakeBack = false;
		}
	}

	/** A new letter; Write back gives who it is to and where. */
	newDraft(prefill: { to?: string | null; at?: string | null } = {}): LetterDraft {
		return new LetterDraft(() => this.#clock, prefill);
	}

	/** A photo picked for the letter: checked at once, never uploaded before it is sealed. */
	async pickPhoto(draft: LetterDraft, file: File): Promise<void> {
		const deps = await this.#ready();
		this.removePhoto(draft);
		draft.photo = { file, url: URL.createObjectURL(file), problem: deps.checkPhoto(file) };
		draft.error = null;
	}

	removePhoto(draft: LetterDraft): void {
		if (draft.photo) URL.revokeObjectURL(draft.photo.url);
		draft.photo = null;
		draft.photoId = null;
	}

	/** What is wrong with the picked photo, in words. */
	photoError(draft: LetterDraft): string | null {
		return draft.photo?.problem ? photoProblemWords(draft.photo.problem) : null;
	}

	/**
	 * Seals the letter under the draft's one id, with its photo shrunk and
	 * uploaded once. When it cannot tell if the letter went, the id and photo
	 * stay for another try that cannot send it twice; only a definite refusal
	 * takes the photo down.
	 */
	async send(
		draft: LetterDraft,
		names: { name: string; station: string }
	): Promise<LetterRow | null> {
		if (!this.#options.me()) {
			this.#options.askSignIn();
			return null;
		}
		if (draft.sending || draft.photo?.problem) return null;
		draft.error = null;
		if (!draft.to) {
			draft.error = messages.pickWhoFor;
			return null;
		}
		if (!draft.at) {
			draft.error = messages.pickWhere;
			return null;
		}
		const era = this.#era;
		const check = checkLetter(
			{ text: draft.text, opensAt: startOfDay(draft.opensOn) },
			moment(this.#now())
		);
		if (!check.ok) {
			const { text, opensAt } = check.problems;
			draft.error =
				text === 'text-empty'
					? messages.letterTextEmpty
					: text === 'text-too-long'
						? messages.letterTooLong([...draft.text.trim()].length)
						: opensAt === 'opens-past'
							? messages.opensPast
							: opensAt === 'opens-too-far'
								? messages.opensTooFar
								: messages.opensInvalid;
			return null;
		}
		const deps = await this.#ready();
		draft.sending = true;
		const letterId = (draft.letterId ??= deps.newLetterId());
		try {
			if (draft.photo && !draft.photoId)
				draft.photoId = await deps.uploadPhoto(await deps.shrinkPhoto(draft.photo.file));
		} catch (e) {
			draft.sending = false;
			draft.error = letterErrorWords(e, messages.letterNotSent);
			return null;
		}
		const photoId = draft.photo ? draft.photoId : null;
		try {
			const { letter, body } = await deps.sendLetter({
				letterId,
				stationId: draft.at,
				toId: draft.to,
				text: check.value.text,
				opensAt: check.value.opensAt,
				...(photoId ? { photoId } : {})
			});
			if (era !== this.#era) return null;
			this.sent = [letter, ...this.sent.filter((l) => l.$id !== letter.$id)];
			this.bodies.set(body.$id, body);
			this.removePhoto(draft);
			this.#options.say(messages.letterLeftFor(names.name, names.station));
			// Sent names whom it is for, the first letter to them too
			await this.#people([letter.toId]);
			return letter;
		} catch (e) {
			if (outcomeUnknown(e)) {
				draft.error = messages.letterMaybeSent;
				return null;
			}
			if (draft.photoId) {
				await deps.deletePhoto(draft.photoId).catch(() => undefined);
				draft.photoId = null;
			}
			draft.letterId = null;
			draft.error = letterErrorWords(e, messages.letterNotSent, { sending: true });
			return null;
		} finally {
			draft.sending = false;
		}
	}
}
