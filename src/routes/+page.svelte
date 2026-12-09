<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { CATALOGUE } from '#lib/catalogue.ts';
	import type { Me } from '#lib/data/account.ts';
	import type { DetailMode } from '#lib/engine/api.ts';
	import type { LetterRow, NoteRow, ProfileRow, StationRow } from '#lib/data/types.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import { suggestHandle, type ProfileInput } from '#lib/profile.ts';
	import { canWriteAt, stationIdOf, stationPlace } from '#lib/station.ts';
	import { STATIONS_FOUNDED_MAX } from '#lib/limits.ts';
	import { SUN_KEY } from '#lib/engine/places.ts';
	import { modalOpen, shortcut } from '#lib/keys.ts';
	import ConfirmDialog from '#lib/screens/ConfirmDialog.svelte';
	import ControlsPanel from '#lib/screens/ControlsPanel.svelte';
	import CreditsPanel from '#lib/screens/CreditsPanel.svelte';
	import DeleteAccountDialog from '#lib/screens/DeleteAccountDialog.svelte';
	import SettingsPanel from '#lib/screens/SettingsPanel.svelte';
	import WatchedPanel from '#lib/screens/WatchedPanel.svelte';
	import FoundStation from '#lib/screens/FoundStation.svelte';
	import HandOverPanel from '#lib/screens/HandOverPanel.svelte';
	import NoteCard from '#lib/components/NoteCard.svelte';
	import LettersPanel from '#lib/screens/LettersPanel.svelte';
	import SentLetter from '#lib/screens/SentLetter.svelte';
	import StationPanel from '#lib/screens/StationPanel.svelte';
	import WriteLetter from '#lib/screens/WriteLetter.svelte';
	import FindBar from '#lib/screens/FindBar.svelte';
	import FindSheet from '#lib/screens/FindSheet.svelte';
	import FlyingHud from '#lib/screens/FlyingHud.svelte';
	import LoadingScreen from '#lib/screens/LoadingScreen.svelte';
	import NotesFeed from '#lib/screens/NotesFeed.svelte';
	import NotesPanel from '#lib/screens/NotesPanel.svelte';
	import ProfileDialog from '#lib/screens/ProfileDialog.svelte';
	import SignInDialog from '#lib/screens/SignInDialog.svelte';
	import TravellerPage from '#lib/screens/TravellerPage.svelte';
	import WelcomeScreen from '#lib/screens/WelcomeScreen.svelte';
	import YouPanel from '#lib/screens/YouPanel.svelte';
	import type { YouTab } from '#lib/screens/types.ts';
	import { FeedView, NEAR_YOU_LY, SomewherePlaces, type FeedTab } from '#lib/state/feed.svelte.ts';
	import { SearchSession, type Found } from '#lib/state/find.svelte.ts';
	import { NotesSession, TOAST_MS, type PlaceView } from '#lib/state/notes.svelte.ts';
	import { banner } from '#lib/state/banner.ts';
	import { Letters, type LetterDraft } from '#lib/state/letters.svelte.ts';
	import { placeEyebrow } from '#lib/state/noteWords.ts';
	import { StationView } from '#lib/state/station.svelte.ts';
	import { Stations, type FoundDraft } from '#lib/state/stations.svelte.ts';
	import { Panels } from '#lib/state/panels.svelte.ts';
	import { Session } from '#lib/state/session.svelte.ts';
	import { SkySession } from '#lib/state/sky.svelte.ts';
	import { TravellerView } from '#lib/state/traveller.svelte.ts';
	import { MyNotes } from '#lib/state/mine.svelte.ts';
	import { Travellers } from '#lib/state/travellers.svelte.ts';
	import { DeleteAccount } from '#lib/state/deleting.svelte.ts';
	import { Music, Mute } from '#lib/state/music.svelte.ts';
	import { DisplayPrefs, controlsTabFor, type ControlsTab } from '#lib/state/settings.svelte.ts';
	import { Sound } from '#lib/state/sound.svelte.ts';
	import { WatchedList } from '#lib/state/watched.svelte.ts';
	import { Updates } from '#lib/state/updates.svelte.ts';
	import { Watching } from '#lib/state/watching.svelte.ts';
	import { dataErrorWords } from '#lib/state/words.ts';

	let canvas: HTMLCanvasElement;
	let labels: HTMLDivElement;
	let sky = $state<SkySession>();
	const session = new Session();
	// one Mute (M) for the music and the sound effects
	const mute = new Mute();
	const music = new Music({ mute });
	const sound = new Sound({ mute });
	const display = new DisplayPrefs();
	const notes = new NotesSession({
		sky: () => sky,
		me: () =>
			session.status === 'ready' && session.me && session.profile
				? {
						id: session.me.id,
						name: session.profile.name,
						handle: session.profile.handle,
						hue: session.profile.hue
					}
				: null,
		askSignIn: () => openSignIn(),
		posted: () => sound.posted(),
		deleted: (id, removed) => followDeleted(id, removed)
	});
	/** Your user id once you are signed in and named, else null. */
	const myId = () => (session.status === 'ready' && session.me ? session.me.id : null);
	const watching = new Watching({
		me: myId,
		say: (text) => notes.say(text),
		askSignIn: () => openSignIn()
	});
	const stations = new Stations({
		me: myId,
		sky: () => sky,
		say: (text) => notes.say(text),
		askSignIn: () => openSignIn(),
		handedYou: (row, from) => showHanded(row, from)
	});
	const letters = new Letters({
		me: myId,
		say: (text) => notes.say(text),
		askSignIn: () => openSignIn()
	});
	/** A sky place's name, as far as the sky knows it. */
	const placeName = (key: string) => sky?.describe(key)?.name ?? null;
	const updates = new Updates({
		me: myId,
		places: () => watching.places,
		more: () => [
			...stations.updates(placeName),
			...letters.updates((id) => stations.station(id)?.name ?? null)
		]
	});
	const travellers = new Travellers({
		me: myId,
		sky: {
			showShips: (ships) => sky?.showShips(ships),
			shipState: () => sky?.shipState() ?? null
		}
	});
	/** You: which list shows, and your notes once the panel has opened. */
	let youTab = $state<YouTab>('updates');
	let mine = $state<MyNotes | null>(null);
	const search = new SearchSession({ sky: () => sky });
	const panels = new Panels({ notes: () => notes, search: () => search });
	const somewherePlaces = new SomewherePlaces();
	/** The search results' listbox, under the field or in the phone's sheet. */
	const FIND_ID = 'find-results';
	/** Below the design system's tablet break (--bp-tablet): search results open in a sheet. */
	let phone = $state(false);
	/** At or past the design system's desktop break (--bp-desktop): panels sit beside the sky. */
	let desktop = $state(false);
	/** Where the autopilot is heading, when this page sent it. */
	let heading = $state<string | null>(null);

	/** The sign-in dialog: closed (null), asking, or the link sent to an address. */
	let signIn = $state<{
		sentTo: string | null;
		busy: boolean;
		resent: boolean;
		error?: string;
	} | null>(null);
	let naming = $state<{ saving: boolean; taken?: string; error?: string }>({ saving: false });
	let leaving = $state<{ busy: boolean; error?: string }>({ busy: false });
	/** Your profile, being changed from Settings (9.3); null when not. */
	let editing = $state<{ saving: boolean; taken?: string; error?: string } | null>(null);
	/** Delete my account (9.5), while its dialog is open. */
	let deleting = $state<DeleteAccount | null>(null);
	/** Who is in your stations has been read since Delete my account opened. */
	let keptRead = $state(false);
	/** A station whose hand over opens once its panel has read its people (from 9.5). */
	let pendingHandOver = $state<string | null>(null);
	/** A station handed to you while you are here (6.9): the toast, with Open. */
	let handed = $state<{ row: StationRow; from: string } | null>(null);
	let handedTimer: ReturnType<typeof setTimeout> | undefined;
	/** Which Controls tab opens: the input used last (a pointer's type, or 'key'). */
	let lastInput: string | null = null;
	/** A coarse pointer (a phone, a tablet), for Controls before any input. */
	let coarse = false;
	let controlsTab = $state<ControlsTab>('keys');

	onMount(() => {
		const engine = new SkySession({
			canvas,
			labels,
			dataBase: '/data',
			reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches
		});
		sky = engine;
		engine.effects = sound;
		void engine.start();
		coarse = matchMedia('(pointer: coarse)').matches;
		const tablet = getComputedStyle(document.documentElement)
			.getPropertyValue('--bp-tablet')
			.trim();
		const narrow = matchMedia(`(width < ${tablet})`);
		const wide = matchMedia(
			`(width >= ${getComputedStyle(document.documentElement).getPropertyValue('--bp-desktop').trim()})`
		);
		const measure = () => {
			phone = narrow.matches;
			desktop = wide.matches;
		};
		measure();
		narrow.addEventListener('change', measure);
		wide.addEventListener('change', measure);
		void session.check();
		notes.start();
		const resize = () => engine.resize();
		addEventListener('resize', resize);
		// music remembered as on waits for a tap before it may sound; on touch
		// screens only the end of a tap counts as one, so pointerup, not pointerdown
		const tap = () => {
			music.resume();
			sound.resume();
		};
		const pointed = (e: PointerEvent) => (lastInput = e.pointerType);
		const keyed = () => (lastInput = 'key');
		addEventListener('pointerup', tap);
		addEventListener('keydown', tap);
		addEventListener('pointerdown', pointed);
		addEventListener('keydown', keyed);
		return () => {
			removeEventListener('pointerup', tap);
			removeEventListener('keydown', tap);
			removeEventListener('pointerdown', pointed);
			removeEventListener('keydown', keyed);
			music.dispose();
			sound.dispose();
			updates.clear();
			removeEventListener('resize', resize);
			narrow.removeEventListener('change', measure);
			wide.removeEventListener('change', measure);
			search.dispose();
			notes.dispose();
			engine.dispose();
		};
	});

	// a place tapped in the sky opens its notes, and lets go of a ship you follow; empty sky closes them
	$effect(() => {
		const selected = sky?.phase === 'flying' ? sky.selected : null;
		untrack(() => {
			if (selected) sky?.follow(null);
			notes.follow(selected);
		});
	});

	// others' ships in the sky, and yours to them, while you fly signed in (guests have no presence)
	$effect(() => {
		const flying = myId() !== null && sky?.phase === 'flying';
		if (!flying) return;
		untrack(() => travellers.start());
		return () => void travellers.stop();
	});

	// one panel at a time: the notes panels opening put the rest away, and so do the search results
	$effect(() => {
		if (notes.view) untrack(() => panels.notesOpened());
	});
	$effect(() => {
		if (search.open) untrack(() => panels.searchOpened());
	});

	// signed in: your watches, then Updates, which listens while you fly; signed out: none
	$effect(() => {
		const id = myId();
		untrack(() => {
			if (id) {
				void watching.load().then(() => updates.load());
				updates.start();
				void stations.load();
				stations.start();
				void letters.load();
				letters.start();
			} else {
				watching.clear();
				updates.clear();
				// a private board is its people's: it closes at once, and any board a guest cannot see once read again
				const open = openStationId;
				if (open && stations.station(open)?.visibility !== 'public') notes.close();
				void stations.clear().then(() => {
					if (openStationId && !stations.station(openStationId)) notes.close();
				});
				letters.clear();
				mine = null;
			}
		});
	});

	// You open: Updates read again and seen, so the dot goes out; your notes read once
	const youOpen = $derived(panels.side?.kind === 'you');
	$effect(() => {
		if (!youOpen) return;
		untrack(() => {
			void updates.load();
			if (!mine && session.profile) {
				mine = new MyNotes({
					me: session.profile.$id,
					prepare: (list) => notes.prepare(list)
				});
				void mine.load();
			}
		});
	});
	$effect(() => {
		if (youOpen && updates.all) untrack(() => updates.seen());
	});

	// a station's board open: its panel's own state (its people, the invite search)
	const openStationId = $derived(notes.place ? stationIdOf(notes.place.key) : null);
	let station = $state<StationView | null>(null);
	$effect(() => {
		const id = openStationId;
		if (!id) {
			station = null;
			return;
		}
		const view = untrack(
			() =>
				new StationView(id, {
					me: myId,
					station: () => stations.station(id),
					roleAt: () => stations.roleAt(id),
					say: (text) => notes.say(text),
					// handed over: who keeps it, and your stations, are read again
					changed: () => void stations.load()
				})
		);
		station = view;
		// its people's names serve its board too, so no member reads as a stranger
		void view.load().then(() => {
			for (const [id, profile] of view.profiles)
				if (profile && !notes.profiles.get(id)) notes.profiles.set(id, profile);
		});
		return () => view.dispose();
	});

	// a station opened from Delete my account: its hand over opens once its people are read
	$effect(() => {
		const id = pendingHandOver;
		const view = station;
		if (!id || !view || view.id !== id || view.loading) return;
		untrack(() => {
			pendingHandOver = null;
			view.tab = 'people';
			view.startHandOver();
		});
	});

	/** Founding a station (6.2), while its dialog is open. */
	let founding = $state<FoundDraft | null>(null);
	/** Where Found a station would put it, or why it cannot (6.4). */
	const foundHere = $derived.by(() => {
		if (stations.founded >= STATIONS_FOUNDED_MAX)
			return { line: messages.foundAll, disabled: true };
		const key = sky?.nearKey ?? null;
		if (key && stationIdOf(key)) return { line: messages.foundNotAtStation, disabled: true };
		const info = key ? sky?.describe(key) : null;
		if (!info || (info.kind !== 'star' && info.kind !== 'generated-star'))
			return { line: messages.foundNeedsAStar, disabled: true };
		return {
			line: messages.foundBeside(info.name),
			disabled: false,
			key: info.key,
			name: info.name
		};
	});

	const writing = $derived(notes.view?.kind === 'write' || notes.view?.kind === 'pick');
	const side = $derived(panels.side);
	const finding = $derived(search.open && (search.items.length > 0 || search.empty));

	/** Where the autopilot is heading, by name, while it is. */
	const headingName = $derived(
		!sky?.autopilot || !heading
			? null
			: heading === SUN_KEY
				? messages.theSun
				: (sky.describe(heading)?.name ?? null)
	);

	/**
	 * The line under the top bar: a passing message, else the autopilot with
	 * Stop, else the link you carry (not while writing).
	 */
	const toast = $derived.by(() => {
		if (handed) {
			const { row } = handed;
			const [before, after] = messages.handedYou(handed.from, '\u0000').split('\u0000');
			return {
				text: { before, strong: row.name, after },
				action: messages.open,
				variant: 'station' as const,
				run: () => {
					handed = null;
					openStation(row);
				}
			};
		}
		const line = banner({
			toast: notes.toast,
			skyToast: sky?.toast?.text ?? null,
			heading: headingName,
			carry: notes.carryText(),
			writing,
			desktop,
			panelOpen: side !== null || notes.view !== null
		});
		if (!line) return undefined;
		if (line.kind === 'text') return { text: line.text };
		if (line.kind === 'autopilot')
			return {
				text: messages.autopilotEngaged(line.name),
				action: messages.stop,
				run: () => sky?.stop()
			};
		return {
			text: line.text,
			action: messages.drop,
			variant: 'link' as const,
			run: () => notes.drop()
		};
	});

	/** Flies to a place on the autopilot. */
	function go(key: string) {
		heading = key;
		sky?.flyTo(key);
	}

	/** Home to the Sun (H, the brand). */
	function flyHome() {
		if (!sky || sky.phase !== 'flying') return;
		heading = SUN_KEY;
		sky.flyHome();
	}

	/** The place whose panel is open, when you are not beside it already (Fly here, F). */
	const flyHereKey = $derived(
		notes.view && notes.place && sky?.nearKey !== notes.place.key ? notes.place.key : null
	);

	/** F, H and M while flying (/ and Cmd/Ctrl+K are the search field's); never while typing or in a dialog. */
	function keys(e: KeyboardEvent) {
		const key = shortcut(e);
		if (!key || key === 'search' || sky?.phase !== 'flying' || modalOpen()) return;
		if (key === 'fly-here') {
			if (!flyHereKey) return;
			e.preventDefault();
			go(flyHereKey);
		} else if (key === 'home') {
			e.preventDefault();
			flyHome();
		} else {
			e.preventDefault();
			toggleMute();
		}
	}

	/** M, or Unmute: all sound off or back, said in a toast. */
	function toggleMute() {
		mute.toggle();
		notes.say(mute.muted ? messages.soundMuted : messages.soundUnmuted);
	}

	/**
	 * Take me somewhere, at once: half the time among the places of the newest
	 * notes (the feed's Recent when it is read, else the last read).
	 */
	function somewhere(recent?: readonly NoteRow[]) {
		const read =
			recent ??
			(side?.kind === 'feed' && side.feed.recent.read ? side.feed.recent.notes : undefined);
		const key = sky?.somewhere(somewherePlaces.candidates(read)) ?? null;
		if (key) heading = key;
	}

	/** A note opened from away from its place: its place and thread open, and the ship flies there. */
	function openNote(note: NoteRow | undefined) {
		if (!note) return;
		if (notes.openNote(note)) go(note.place);
	}

	/** Reply on a card away from its place: as opening it, unless a guest is asked to sign in. */
	function replyAway(note: NoteRow | undefined) {
		if (!note) return;
		notes.replyAway(note);
		if (notes.view?.kind === 'thread') go(note.place);
	}

	/** Notes: the feed, or put it away. */
	function openFeed() {
		const feed = new FeedView({
			sky: () => sky,
			me: () => notes.me,
			prepare: (list) => notes.prepare(list)
		});
		if (panels.toggle({ kind: 'feed', feed })) void feed.start();
	}

	/** Someone's page; yours is You. False when it could not open (a note posting). */
	function openTraveller(profile: ProfileRow): boolean {
		if (session.status === 'ready' && profile.$id === session.me?.id)
			return panels.show({ kind: 'you' });
		if (session.status === 'ready' && !stations.fellows) void stations.loadFellows();
		const traveller = new TravellerView(profile);
		const shown = panels.show({ kind: 'traveller', traveller });
		if (shown) void traveller.load();
		return shown;
	}

	/**
	 * On phone, a pick lets go of the search field first, so the panel it
	 * opens gives focus back to nothing (no keyboard springing up) when it closes.
	 */
	function letGoOfSearch() {
		if (phone && document.activeElement instanceof HTMLElement) document.activeElement.blur();
	}

	/**
	 * A search result picked: a place opens and the ship flies there; a person
	 * opens their page. False when refused (a note posting): the search stays.
	 */
	function found(pick: Found): boolean {
		if (notes.posting) return false;
		letGoOfSearch();
		if (pick.kind === 'person') return openTraveller(pick.profile);
		const { key, name } = pick.place;
		if (!panels.openNotes(() => notes.openPlace(key, name) !== null)) return false;
		go(key);
		return true;
	}

	// dialogs open over the sky once it is up: the welcome screen or the flying HUD
	const skyUp = $derived(sky?.phase === 'welcome' || sky?.phase === 'flying');
	const askName = $derived(session.status === 'naming' && session.me !== null);

	/** A first handle from the name, or from the address when the account has no name (email links). */
	const firstHandle = (me: Me) => suggestHandle(me.name) || suggestHandle(me.email.split('@')[0]);

	/** "Beside Vega": the place a station sits beside. */
	function besideLine(row: StationRow): string {
		const name = placeName(row.place);
		return name ? messages.besidePlace(name) : messages.station;
	}

	/** A station opened from away (You, Letters): its board opens and the ship flies there. */
	function openStation(row: StationRow): boolean {
		const key = stationPlace(row.$id);
		if (!panels.openNotes(() => notes.openPlace(key, row.name) !== null)) return false;
		go(key);
		return true;
	}

	function foundStation() {
		const here = foundHere;
		if (here.disabled || !('key' in here) || !here.key) return;
		founding = stations.newFound({ key: here.key, name: here.name });
	}

	async function foundIt() {
		const draft = founding;
		if (!draft) return;
		const row = await stations.found(draft);
		if (!row || founding !== draft) return;
		founding = null;
		openStation(row);
	}

	async function leaveStation(view: StationView) {
		const row = view.station;
		view.leaveError = null;
		const left = await stations.leave(view.id, (words) => (view.leaveError = words));
		if (!left) return;
		view.askingLeave = false;
		if (row) notes.say(messages.leftStation(row.name));
		if (!stations.station(view.id)) notes.close();
		else void view.load();
	}

	/**
	 * A letter for you as a block, in Letters or at its station: sealed before
	 * its day, ready once it has come, opened. A letter at a station you can no
	 * longer reach (left, or private and gone) is `away`: it opens in Letters.
	 */
	function letterModel(l: LetterRow, where: 'letters' | 'station' = 'letters') {
		const state = letters.state(l);
		const body = letters.bodies.get(l.$id);
		const row = stations.station(l.stationId);
		const away = !row || !stations.roleAt(l.stationId);
		return {
			id: l.$id,
			state,
			seal: state === 'opened' ? ('opened' as const) : ('sealed' as const),
			title: letters.title(l, where),
			when:
				where === 'letters' && away && state === 'ready'
					? messages.atStationDayCame(messages.aStationYouLeft)
					: letters.when(l, where),
			text: body?.text,
			photo: body?.photoId
				? { src: letters.photoUrl(body.photoId), alt: messages.photoBy(letters.nameOf(l.fromId)) }
				: null,
			station: row?.name ?? messages.aStationYouLeft,
			away,
			opening: letters.opening.includes(l.$id),
			error: letters.openError.get(l.$id) ?? null
		};
	}

	/** Letters: the panel, read again. */
	function openLetters() {
		if (session.status !== 'ready') return openSignIn();
		panels.show({ kind: 'letters' });
		void letters.load();
	}

	/** Write a letter; Write back and a traveller's page say to whom, and where. */
	function writeLetter(prefill: { to?: string; at?: string } = {}) {
		if (session.status !== 'ready') return openSignIn();
		const draft = letters.newDraft(prefill);
		if (!panels.show({ kind: 'write-letter', draft })) return;
		const settle = () => {
			const shared = draft.to ? stations.sharedWith(draft.to) : [];
			if (!draft.at && shared.length === 1) draft.at = shared[0];
		};
		settle();
		void stations.loadFellows().then(settle);
	}

	function pickTo(draft: LetterDraft, userId: string) {
		draft.to = userId;
		const shared = stations.sharedWith(userId);
		if (!draft.at || !shared.includes(draft.at)) draft.at = shared.length === 1 ? shared[0] : null;
	}

	async function seal(draft: LetterDraft) {
		const sent = await letters.send(draft, {
			name: draft.to ? stations.nameOf(draft.to) : messages.aTraveller,
			station: (draft.at && stations.station(draft.at)?.name) || messages.station
		});
		if (sent && side?.kind === 'write-letter' && side.draft === draft)
			panels.show({ kind: 'letters' });
	}

	function closeWriteLetter(draft: LetterDraft) {
		letters.removePhoto(draft);
		panels.closeSide();
	}

	/** Settings: the panel, or put it away; for guests too. */
	function openSettings() {
		panels.toggle({ kind: 'settings', step: 'main' });
	}

	/** Watched places, read afresh each time it opens. */
	function openWatched() {
		const watched = new WatchedList({
			nameOf: (key) => placeName(key),
			say: (text) => notes.say(text),
			onStopped: (place) => watching.forget(place)
		});
		if (panels.show({ kind: 'settings', step: 'watched', watched })) void watched.load();
	}

	function openControls() {
		controlsTab = controlsTabFor(lastInput, coarse);
		panels.show({ kind: 'settings', step: 'controls' });
	}

	/** A watched place's name, or the station's, as far as either is known. */
	function watchedName(key: string): string | null {
		const id = stationIdOf(key);
		return id ? (stations.station(id)?.name ?? null) : placeName(key);
	}

	/** Under a watched place's name: "Star in Lyra", "Station beside Vega". */
	function watchedSub(key: string): string {
		const id = stationIdOf(key);
		if (id) {
			const row = stations.station(id);
			return placeEyebrow(
				{ kind: 'station', constellation: null },
				row ? placeName(row.place) : null
			);
		}
		const info = sky?.describe(key);
		return info ? placeEyebrow(info) : messages.star;
	}

	async function saveEdit(input: ProfileInput) {
		if (!editing || editing.saving) return;
		editing = { saving: true };
		const code = await session.saveProfile(input);
		if (!code) {
			editing = null;
			if (session.profile) notes.profiles.set(session.profile.$id, session.profile);
			notes.say(messages.profileSaved);
		} else if (code === 'taken') editing = { saving: false, taken: input.handle };
		else editing = { saving: false, error: dataErrorWords(code, messages.profileNotSaved) };
	}

	/**
	 * The stations you keep, for Delete my account: those others are in (to
	 * hand over first) and those only you are in (they close). A station the
	 * server named when it refused is handed over first too, while you keep it.
	 */
	const kept = $derived.by(() => {
		const read = stations.kept;
		const named = session.handOverFirst
			.filter((id) => stations.roleAt(id) === 'founder')
			.flatMap((id) => {
				const row = stations.station(id);
				return row && !read?.handOver.some((s) => s.$id === id) ? [row] : [];
			});
		const handOver = [...(read?.handOver ?? []), ...named];
		return {
			handOver,
			closes: (read?.closes ?? []).filter((s) => !handOver.includes(s))
		};
	});

	function askDelete() {
		const profile = session.profile;
		if (!profile) return;
		keptRead = false;
		// who is in your stations, read fresh: a station others are in is handed over first
		void stations.loadFellows().finally(() => (keptRead = true));
		deleting = new DeleteAccount(
			profile.handle,
			async () => {
				// your ship leaves the sky while the session can still say so
				await travellers.stop();
				const code = await session.deleteAccount();
				if (code && sky?.phase === 'flying') travellers.start();
				return code;
			},
			{ blocked: () => (keptRead ? kept.handOver.map((s) => s.$id) : null) }
		);
	}

	/** From Delete my account: that station's board opens, at People, with its hand over. */
	function handOverFromDelete(id: string) {
		const row = stations.station(id);
		if (!row) return;
		deleting = null;
		panels.closeSide();
		if (openStation(row)) pendingHandOver = id;
	}

	/** A station handed to you while you are here: said once, with Open. */
	function showHanded(row: StationRow, from: string) {
		handed = { row, from };
		clearTimeout(handedTimer);
		handedTimer = setTimeout(() => (handed = null), TOAST_MS);
	}

	/** A note of yours deleted, or now a removed note: the feed and Your notes follow. */
	function followDeleted(id: string, removed: NoteRow | null) {
		const follow = (list: NoteRow[]) =>
			removed ? list.map((n) => (n.$id === id ? removed : n)) : list.filter((n) => n.$id !== id);
		mine?.forget(id, removed);
		const open = panels.side;
		if (open?.kind === 'feed')
			for (const list of [open.feed.recent, open.feed.near, open.feed.yours])
				list.notes = follow(list.notes);
	}

	/** A delete cut short after your profile went: finished in one step, in place of naming. */
	const finishing = $derived(
		session.unfinishedDelete
			? new DeleteAccount('', () => session.deleteAccount(), { finish: true })
			: null
	);

	async function confirmDelete(flow: DeleteAccount) {
		const done = await flow.confirm();
		// signed out part way: a guest now, told to sign in again to finish
		if (!done && session.status !== 'guest') return;
		deleting = null;
		panels.closeSide();
		notes.signedOut();
		notes.say(done ? messages.accountDeleted : (flow.error ?? messages.deleteSignedOut));
	}

	function openSignIn() {
		signIn = { sentTo: null, busy: false, resent: false };
	}

	async function continueWithGoogle() {
		const code = await session.continueWithGoogle(location.origin);
		if (code && signIn) signIn.error = dataErrorWords(code, messages.googleNotOpened);
	}

	async function sendLink(email: string) {
		if (!signIn || signIn.busy) return;
		const again = signIn.sentTo === email;
		signIn.busy = true;
		signIn.error = undefined;
		const code = await session.sendLink(email, location.origin);
		if (!signIn) return;
		signIn.busy = false;
		if (code) signIn.error = dataErrorWords(code, messages.linkNotSent);
		else {
			signIn.sentTo = email;
			signIn.resent = again;
		}
	}

	async function saveProfile(input: ProfileInput) {
		naming = { saving: true };
		const code = await session.saveProfile(input);
		if (!code) {
			naming = { saving: false };
			sky?.fly();
		} else if (code === 'taken') naming = { saving: false, taken: input.handle };
		else naming = { saving: false, error: dataErrorWords(code, messages.profileNotSaved) };
	}

	/** You: your panel when signed in, the way to sign in for a guest. */
	function you() {
		if (session.status !== 'ready') return openSignIn();
		panels.toggle({ kind: 'you' });
	}

	async function signOut() {
		leaving = { busy: true };
		// your ship leaves the sky while the session can still say so
		await travellers.stop();
		const code = await session.signOut();
		leaving = code ? { busy: false, error: messages.signOutFailed } : { busy: false };
		// still signed in: back in the sky
		if (code && sky?.phase === 'flying') travellers.start();
		if (!code) {
			panels.closeSide();
			notes.signedOut();
		}
	}

	/**
	 * An update opens the note it is about, at its place; an invitation
	 * Stations; a letter Letters; a station handed to you that station.
	 */
	function openUpdate(id: string) {
		const item = updates.all.find((i) => i.id === id);
		if (item?.kind === 'invite') youTab = 'stations';
		else if (item?.kind === 'letter') openLetters();
		else if (item?.kind === 'station') {
			const row = stations.station(id.slice('station:'.length));
			if (row) openStation(row);
		} else openNote(item?.note);
	}
</script>

<svelte:window onkeydown={keys} />

<svelte:head>
	<title>{messages.brand}</title>
	<meta name="description" content={messages.tagline} />
</svelte:head>

{#snippet notesPanel()}
	<NotesPanel
		{notes}
		{watching}
		station={stationPanel}
		nearKey={sky?.nearKey ?? null}
		onFlyTo={go}
		readers={(key: string) => {
			const id = stationIdOf(key);
			const row = id ? stations.station(id) : null;
			return row?.visibility === 'private' ? messages.onlyItsPeopleRead(row.name) : null;
		}}
	/>
{/snippet}

{#snippet stationPanel(place: PlaceView)}
	{#if station && station.id === stationIdOf(place.key)}
		{@const view = station}
		{@const row = view.station}
		{@const role = view.role}
		{@const byId = (id: string) => place.notes.find((n) => n.$id === id) ?? notes.known.get(id)}
		{@const handing = view.handing}
		{#if handing && !handing.picked && !handing.refused}
			<HandOverPanel
				station={row?.name ?? place.name}
				members={view.candidates}
				bind:query={handing.query}
				onBack={() => view.stopHandOver()}
				onPick={(id: string) => {
					const person = view.candidates.find((p) => p.id === id);
					if (person) view.pick(person);
				}}
			/>
		{:else}
			<StationPanel
				name={row?.name ?? place.name}
				eyebrow={placeEyebrow(
					{ kind: 'station', constellation: null },
					row ? placeName(row.place) : null
				)}
				faces={view.faces}
				youKeepIt={role === 'founder'}
				tab={view.tab}
				letters={letters.atStation(view.id).map((l) => ({
					...letterModel(l, 'station'),
					ready: letters.state(l) !== 'sealed',
					// it opens only beside its station
					here: sky?.nearKey === place.key
				}))}
				board={{
					loading: place.loading,
					error: place.error,
					cards: place.notes.map((n) => notes.card(n, { place }))
				}}
				more={!!place.next}
				loadingMore={place.loadingMore}
				people={{ loading: view.loading, error: view.error, rows: view.people }}
				invite={role === 'founder'
					? {
							options: view.found.map((p) => ({
								id: p.$id,
								title: p.name,
								sub: messages.handleOf(p.handle),
								person: { name: p.name, hue: p.hue }
							})),
							error: view.inviteError,
							busy: view.inviting
						}
					: null}
				canWrite={canWriteAt(role)}
				canLeave={role === 'member'}
				onTab={(tab: 'notes' | 'people') => (view.tab = tab)}
				onInviteQuery={(query: string) => (view.query = query)}
				onInvitePick={(id: string) => {
					const person = view.found.find((p) => p.$id === id);
					if (person) void view.invite(person);
				}}
				onOpenLetter={(id: string) => void letters.open(id)}
				onWriteBack={(id: string) => {
					const l = letters.received.find((r) => r.$id === id);
					if (l) writeLetter({ to: l.fromId, at: l.stationId });
				}}
				onMore={() => notes.moreNotes()}
				onRetry={() => (view.tab === 'notes' ? notes.retry() : view.load())}
				onClose={() => notes.close()}
				onWrite={() => notes.write({ key: place.key, name: row?.name ?? place.name })}
				onReply={(id: string) => {
					const note = byId(id);
					if (note) notes.reply(note);
				}}
				onLink={(id: string) => {
					const note = notes.known.get(id);
					if (note) notes.link(note);
				}}
				onOpenLink={(id: string, i: number) => {
					const note = notes.known.get(id);
					if (note) notes.openLink(note, i);
				}}
				onOpenPerson={(id: string) => {
					const profile = view.profiles.get(id);
					if (profile) openTraveller(profile);
				}}
				onNoteMore={(id: string) => {
					const note = byId(id);
					if (note) void notes.askDelete(note);
				}}
				onLeave={() => (view.askingLeave = true)}
				onHandOver={view.canHandOver ? () => view.startHandOver() : undefined}
				onFlyHere={sky?.nearKey !== place.key ? () => go(place.key) : undefined}
			/>
		{/if}
	{/if}
{/snippet}

{#snippet lettersPanel()}
	<LettersPanel
		received={{
			loading: letters.loading,
			error: letters.error,
			letters: letters.received.map((l) => letterModel(l))
		}}
		sent={letters.sent.map((l) => ({
			id: l.$id,
			title: messages.toName(letters.nameOf(l.toId)),
			sub: l.openedAt
				? messages.openedOn(letters.day(l.openedAt))
				: messages.opensOn(letters.day(l.opensAt))
		}))}
		onFlyTo={(id: string) => {
			const l = letters.received.find((r) => r.$id === id);
			const row = l ? stations.station(l.stationId) : null;
			if (row) openStation(row);
		}}
		onOpen={(id: string) => void letters.open(id)}
		onWriteBack={(id: string) => {
			const l = letters.received.find((r) => r.$id === id);
			if (l) writeLetter({ to: l.fromId, at: l.stationId });
		}}
		onOpenSent={(id: string) => {
			const view = letters.view(id);
			if (view) panels.show({ kind: 'letter', view });
		}}
		onWrite={() => writeLetter()}
		onRetry={() => letters.load()}
		onClose={() => panels.closeSide()}
	/>
{/snippet}

{#snippet sentPanel()}
	{#if side?.kind === 'letter'}
		{@const view = side.view}
		{@const l = view.letter}
		<SentLetter
			to={letters.nameOf(l.toId)}
			when={l.openedAt
				? messages.sealedOpened(letters.day(l.$createdAt), letters.day(l.openedAt))
				: messages.opensOn(letters.day(l.opensAt))}
			text={view.body?.text ?? ''}
			photo={view.body?.photoId
				? { src: letters.photoUrl(view.body.photoId), alt: messages.photo }
				: null}
			opened={!!l.openedAt}
			bind:editing={view.editing}
			busy={view.busy}
			error={view.error}
			onBack={() => panels.show({ kind: 'letters' })}
			onEdit={() => (view.editing = view.body?.text ?? '')}
			onSave={() => void letters.change(view)}
			onCancelEdit={() => (view.editing = null)}
			onTakeBack={() => (view.askingTakeBack = true)}
		/>
	{/if}
{/snippet}

{#snippet writeLetterPanel()}
	{#if side?.kind === 'write-letter'}
		{@const draft = side.draft}
		<WriteLetter
			people={[...(stations.fellows?.keys() ?? [])].map((id) => {
				const profile = stations.profiles.get(id);
				const name = profile?.name ?? messages.aTraveller;
				return {
					id,
					title: name,
					sub: profile ? messages.handleOf(profile.handle) : undefined,
					person: { name, hue: profile?.hue ?? 0 }
				};
			})}
			stations={(draft.to ? stations.sharedWith(draft.to) : []).flatMap((id) => {
				const row = stations.station(id);
				return row ? [{ id, title: row.name, sub: besideLine(row), icon: 'station' as const }] : [];
			})}
			to={draft.to}
			at={draft.at}
			bind:text={draft.text}
			left={draft.left}
			bind:opensOn={draft.opensOn}
			min={draft.min}
			max={draft.max}
			photo={draft.photo
				? {
						thumb: draft.photo.url,
						name: draft.photo.file.name,
						size: messages.megabytes(draft.photo.file.size),
						error: letters.photoError(draft)
					}
				: null}
			sending={draft.sending}
			error={draft.error}
			onTo={(id: string) => pickTo(draft, id)}
			onAt={(id: string) => (draft.at = id)}
			onPickPhoto={(file: File) => void letters.pickPhoto(draft, file)}
			onRemovePhoto={() => letters.removePhoto(draft)}
			onSeal={() => void seal(draft)}
			onClose={() => closeWriteLetter(draft)}
		/>
	{/if}
{/snippet}

{#snippet youPanel()}
	{#if session.profile}
		<YouPanel
			name={session.profile.name}
			handle={session.profile.handle}
			hue={session.profile.hue}
			tab={youTab}
			updates={{
				loading: updates.loading,
				error: updates.error,
				rows: updates.all.map(({ id, kind, title, sub, end }) => ({ id, kind, title, sub, end }))
			}}
			notes={{
				loading: mine?.loading ?? true,
				error: mine?.error ?? null,
				rows: (mine?.items ?? []).map((i) => mine!.row(i, notes.now, (id) => notes.nameOf(id)))
			}}
			moreNotes={!!mine?.more}
			loadingMore={mine?.loadingMore ?? false}
			stations={{
				loading: stations.loading,
				error: stations.error,
				invitations: stations.invitations.map(({ station: row, from }) => ({
					id: row.$id,
					from,
					fromHue: stations.profiles.get(row.founderId)?.hue ?? 0,
					name: row.name,
					sub: besideLine(row),
					faces: stations.facesOf(row.$id),
					busy: stations.busy.includes(row.$id)
				})),
				rows: stations.yours.map(({ station: row, role }) => ({
					id: row.$id,
					name: row.name,
					sub: besideLine(row),
					keeps: role === 'founder'
				}))
			}}
			found={foundHere}
			onAccept={(id: string) => void stations.accept(id)}
			onDecline={(id: string) => void stations.decline(id)}
			onOpenStation={(id: string) => {
				const row = stations.station(id);
				if (row) openStation(row);
			}}
			onLetters={openLetters}
			onFound={foundStation}
			onTab={(tab: YouTab) => (youTab = tab)}
			onOpenUpdate={openUpdate}
			onOpenNote={(id: string) => openNote(mine?.noteOf(id) ?? undefined)}
			onMoreNotes={() => mine?.readMore()}
			onRetry={() =>
				youTab === 'updates'
					? updates.load()
					: youTab === 'stations'
						? stations.load()
						: mine?.retry()}
			onClose={() => panels.closeSide()}
		/>
	{/if}
{/snippet}

{#snippet settingsPanel()}
	{#if side?.kind === 'settings'}
		{#if side.step === 'controls'}
			<ControlsPanel
				tab={controlsTab}
				onTab={(tab: ControlsTab) => (controlsTab = tab)}
				onBack={() => panels.show({ kind: 'settings', step: 'main' })}
			/>
		{:else if side.step === 'credits'}
			<CreditsPanel onBack={() => panels.show({ kind: 'settings', step: 'main' })} />
		{:else if side.step === 'watched'}
			{@const watched = side.watched}
			<WatchedPanel
				loading={watched.loading}
				error={watched.error}
				none={watched.places.length === 0}
				rows={watched.shown.map((p) => ({
					id: p.rowId,
					title: p.name ?? watchedName(p.place) ?? messages.placeGone,
					sub: watchedSub(p.place),
					station: !!stationIdOf(p.place)
				}))}
				bind:query={watched.query}
				onStop={(id: string) => void watched.stop(id)}
				onRetry={() => watched.load()}
				onBack={() => panels.show({ kind: 'settings', step: 'main' })}
			/>
		{:else}
			{@const profile = session.status === 'ready' ? session.profile : null}
			<SettingsPanel
				music={{ on: music.on, title: music.title, author: music.author }}
				effects={sound.on}
				muted={mute.muted}
				onUnmute={toggleMute}
				me={profile
					? {
							name: profile.name,
							handle: profile.handle,
							hue: profile.hue,
							ship: messages.shipName(profile.ship),
							watched: watching.places
								.map(watchedName)
								.filter((n): n is string => !!n)
								.join(', ')
						}
					: null}
				detail={sky?.detail ?? 'auto'}
				software={sky?.software ?? false}
				linksOnArrive={display.linksOnArrive}
				mineOnArrive={display.mineOnArrive}
				signingOut={leaving.busy}
				error={leaving.error}
				onMusic={() => music.toggle()}
				onNext={() => music.next()}
				onEffects={() => sound.toggle()}
				onEdit={() => (editing = { saving: false })}
				onWatched={openWatched}
				onSignOut={signOut}
				onDelete={askDelete}
				onSignIn={openSignIn}
				onDetail={(mode: DetailMode) => sky?.setDetail(mode)}
				onLinks={(on: boolean) => display.setLinks(on)}
				onMine={(on: boolean) => display.setMine(on)}
				onControls={openControls}
				onCredits={() => panels.show({ kind: 'settings', step: 'credits' })}
				onClose={() => panels.closeSide()}
			/>
		{/if}
	{/if}
{/snippet}

{#snippet findBar()}
	<FindBar
		{search}
		{phone}
		listboxId={FIND_ID}
		allowKeys={() => sky?.phase === 'flying'}
		onPick={found}
	/>
{/snippet}

{#snippet findSheet()}
	<FindSheet {search} listboxId={FIND_ID} onPick={found} />
{/snippet}

{#snippet feedPanel()}
	{#if side?.kind === 'feed'}
		{@const feed = side.feed}
		{@const list = feed.list}
		{@const byId = (id: string) => list.notes.find((n) => n.$id === id)}
		<NotesFeed
			tab={feed.tab}
			list={{
				loading: list.loading,
				error: list.error,
				cards: list.notes.map((n) => notes.card(n, { quote: true }))
			}}
			more={!!list.next}
			loadingMore={list.loadingMore}
			noneMore={list.moreFound === 0}
			guest={feed.guest}
			nearLy={NEAR_YOU_LY}
			onTab={(tab: FeedTab) => feed.setTab(tab)}
			onMore={() => feed.more()}
			onRetry={() => feed.retry()}
			onClose={() => panels.closeSide()}
			onOpen={(id: string) => openNote(byId(id))}
			onReply={(id: string) => replyAway(byId(id))}
			onLink={(id: string) => {
				const note = byId(id);
				if (note) notes.link(note);
			}}
			onOpenLink={(id: string, i: number) => {
				const note = byId(id);
				if (note) notes.openLink(note, i);
			}}
			onNoteMore={(id: string) => {
				const note = byId(id);
				if (note) void notes.askDelete(note);
			}}
			onSomewhere={() => {
				const recent = feed.recent.read ? feed.recent.notes : undefined;
				panels.closeSide();
				somewhere(recent);
			}}
			onSignIn={openSignIn}
		/>
	{/if}
{/snippet}

{#snippet travellerPanel()}
	{#if side?.kind === 'traveller'}
		{@const traveller = side.traveller}
		<TravellerPage
			name={traveller.profile.name}
			hue={traveller.profile.hue}
			line={traveller.line}
			notes={{
				loading: traveller.loading,
				error: traveller.error,
				rows: traveller.notes.map((n) =>
					traveller.row(n, notes.now, (id) => {
						const row = stations.station(id);
						return row ? placeName(row.place) : null;
					})
				)
			}}
			more={!!traveller.next}
			loadingMore={traveller.loadingMore}
			onClose={() => panels.closeSide()}
			onOpen={(id: string) => openNote(traveller.notes.find((n) => n.$id === id))}
			onMore={() => traveller.more()}
			onRetry={() => traveller.retry()}
			onWriteLetter={stations.sharedWith(traveller.profile.$id).length > 0
				? () => writeLetter({ to: traveller.profile.$id })
				: undefined}
			onFollow={travellers.isFlying(traveller.profile.$id)
				? () => {
						sky?.follow(traveller.profile.$id);
						panels.closeSide();
					}
				: undefined}
		/>
	{/if}
{/snippet}

<div class="stage">
	<canvas bind:this={canvas} class="layer"></canvas>
	<div bind:this={labels} class="layer labels"></div>

	<div class="layer hud">
		{#if !sky || sky.phase === 'loading' || sky.phase === 'failed'}
			<div class="cover">
				<LoadingScreen
					step={sky?.step ?? 0}
					progress={sky?.progress ?? 0}
					failed={sky?.phase === 'failed'}
					onRetry={() => sky?.start()}
				/>
			</div>
		{:else if sky.phase === 'welcome'}
			<!-- a dialog on arrival takes the welcome's place over the sky -->
			{#if !askName && !signIn}
				<div class="cover">
					<WelcomeScreen
						stars={CATALOGUE.stars}
						galaxies={CATALOGUE.galaxies}
						onStart={() => sky?.fly()}
						onSignIn={session.status === 'ready' ? undefined : openSignIn}
					/>
				</div>
			{/if}
		{:else}
			<FlyingHud
				where={sky.where}
				flight={sky.flight}
				{toast}
				active={writing
					? 'write'
					: side?.kind === 'feed'
						? 'notes'
						: sky.autopilot
							? 'somewhere'
							: undefined}
				onSteer={(x: number, y: number) => sky?.steer(x, y)}
				onThrottle={(v: number) => sky?.setThrottle(v)}
				onStop={() => sky?.stop()}
				onSomewhere={() => somewhere()}
				onNotes={openFeed}
				onWrite={() => notes.startWrite()}
				youNew={updates.fresh}
				soundOn={music.on}
				muted={mute.muted}
				onSound={() => (mute.muted ? toggleMute() : music.toggle())}
				onSettings={openSettings}
				onYou={you}
				onHome={flyHome}
				onToastAction={() => toast?.run?.()}
				search={findBar}
				panel={phone && finding && !notes.posting
					? findSheet
					: notes.view
						? notesPanel
						: side?.kind === 'you' && session.profile
							? youPanel
							: side?.kind === 'settings'
								? settingsPanel
								: side?.kind === 'feed'
									? feedPanel
									: side?.kind === 'traveller'
										? travellerPanel
										: side?.kind === 'letters'
											? lettersPanel
											: side?.kind === 'letter'
												? sentPanel
												: side?.kind === 'write-letter'
													? writeLetterPanel
													: undefined}
			/>
		{/if}

		{#if skyUp && askName && finishing}
			{@const flow = finishing}
			<div class="cover over">
				<DeleteAccountDialog
					finish
					step={2}
					handle=""
					matches
					busy={flow.busy || leaving.busy}
					error={flow.error ?? leaving.error}
					onContinue={() => {}}
					onConfirm={() => void confirmDelete(flow)}
					onCancel={() => {}}
					onSignOut={signOut}
				/>
			</div>
		{:else if skyUp && askName && session.me}
			<div class="cover over">
				<ProfileDialog
					name={session.me.name}
					handle={firstHandle(session.me)}
					saving={naming.saving}
					taken={naming.taken}
					error={naming.error}
					onSave={saveProfile}
				/>
			</div>
		{:else if skyUp && editing && session.profile}
			{@const edit = editing}
			<div class="cover over">
				<ProfileDialog
					edit
					name={session.profile.name}
					handle={session.profile.handle}
					hue={session.profile.hue}
					saving={edit.saving}
					taken={edit.taken}
					error={edit.error}
					onSave={saveEdit}
					onCancel={() => (editing = null)}
				/>
			</div>
		{:else if skyUp && deleting}
			{@const flow = deleting}
			<div class="cover over">
				<DeleteAccountDialog
					step={flow.step}
					handle={flow.handle}
					bind:typed={flow.typed}
					matches={flow.matches}
					busy={flow.busy}
					error={flow.error}
					checking={!keptRead}
					handOver={kept.handOver.map((row) => ({
						id: row.$id,
						name: row.name,
						sub: besideLine(row)
					}))}
					closes={kept.closes.map((row) => ({
						id: row.$id,
						name: row.name,
						sub: messages.facts([besideLine(row), messages.onlyYouAreIn])
					}))}
					onHandOver={handOverFromDelete}
					onContinue={() => flow.next()}
					onConfirm={() => void confirmDelete(flow)}
					onCancel={() => (deleting = null)}
				/>
			</div>
		{:else if skyUp && founding}
			{@const draft = founding}
			<div class="cover over">
				<FoundStation
					beside={draft.place.name}
					bind:name={draft.name}
					model={draft.model}
					visibility={draft.visibility}
					left={Math.max(0, STATIONS_FOUNDED_MAX - stations.founded)}
					busy={draft.busy}
					error={draft.error}
					onModel={(model: string) => (draft.model = model as typeof draft.model)}
					onVisibility={(v: string) => (draft.visibility = v as typeof draft.visibility)}
					onFound={foundIt}
					onClose={() => (founding = null)}
				/>
			</div>
		{:else if skyUp && station?.askingLeave}
			{@const view = station}
			<div class="cover over">
				<ConfirmDialog
					title={messages.leaveTitle(view.station?.name ?? messages.station)}
					body={messages.leaveBody}
					confirm={messages.leave}
					cancel={messages.stay}
					busy={stations.busy.includes(view.id)}
					error={view.leaveError}
					onConfirm={() => void leaveStation(view)}
					onCancel={() => (view.askingLeave = false)}
				/>
			</div>
		{:else if skyUp && station?.handing?.picked}
			{@const view = station}
			{@const handing = station.handing}
			{@const person = station.handing.picked}
			<div class="cover over">
				<ConfirmDialog
					eyebrow={messages.handOver}
					title={messages.handOverTitle(view.station?.name ?? messages.station, person.name)}
					body={messages.handOverBody(person.name)}
					confirm={messages.handOver}
					cancel={messages.cancel}
					variant="primary"
					closeMark={false}
					busy={handing.busy}
					error={handing.error}
					onConfirm={() => void view.confirmHandOver()}
					onCancel={() => view.unpick()}
				/>
			</div>
		{:else if skyUp && station?.handing?.refused}
			{@const view = station}
			{@const person = station.handing.refused}
			<div class="cover over">
				<ConfirmDialog
					eyebrow={messages.handOver}
					title={messages.cantTakeIt(person.name)}
					body={messages.keepsTheMost(person.name)}
					confirm={messages.pickSomeoneElse}
					cancel={messages.cancel}
					variant="primary"
					closeMark={false}
					onConfirm={() => view.pickAgain()}
					onCancel={() => view.stopHandOver()}
				/>
			</div>
		{:else if skyUp && notes.deleting && notes.deleting.answered !== null}
			{@const asking = notes.deleting}
			<div class="cover over">
				<ConfirmDialog
					eyebrow={messages.yourNoteOn(asking.note.placeName)}
					title={messages.deleteNoteTitle}
					body={asking.answered
						? messages.deleteNoteKept(!!asking.note.photoId)
						: messages.deleteNoteBody}
					confirm={messages.deleteNote}
					cancel={messages.keepIt}
					closeMark={false}
					busy={asking.busy}
					error={asking.error}
					onConfirm={() => void notes.confirmDelete()}
					onCancel={() => notes.cancelDelete()}
				>
					{#if asking.answered}
						<NoteCard removed label={messages.howItWillShow} />
					{/if}
				</ConfirmDialog>
			</div>
		{:else if skyUp && side?.kind === 'letter' && side.view.askingTakeBack}
			{@const view = side.view}
			<div class="cover over">
				<ConfirmDialog
					title={messages.takeBackTitle}
					body={messages.takeBackBody(letters.nameOf(view.letter.toId))}
					confirm={messages.takeItBack}
					cancel={messages.keepIt}
					busy={view.busy}
					error={view.error}
					onConfirm={async () => {
						if (await letters.takeBack(view)) panels.show({ kind: 'letters' });
					}}
					onCancel={() => (view.askingTakeBack = false)}
				/>
			</div>
		{:else if skyUp && signIn}
			<div class="cover over">
				<SignInDialog
					sentTo={signIn.sentTo}
					busy={signIn.busy}
					resent={signIn.resent}
					error={signIn.error}
					onGoogle={continueWithGoogle}
					onSend={sendLink}
					onDifferentEmail={() => openSignIn()}
					onClose={() => (signIn = null)}
				/>
			</div>
		{/if}
	</div>
</div>

<style>
	.stage {
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: var(--sky-000);
	}

	.layer {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	/* pointers reach the sky unless a piece of the screen takes them;
	   the flying HUD picks its own pieces, the loader, welcome and dialogs cover everything */
	.hud,
	.labels {
		pointer-events: none;
	}

	.cover {
		height: 100%;
		pointer-events: auto;
	}

	/* a dialog over the flying HUD */
	.over {
		position: absolute;
		inset: 0;
	}
</style>
