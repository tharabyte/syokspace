<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { CATALOGUE } from '#lib/catalogue.ts';
	import type { Me } from '#lib/data/account.ts';
	import type { NoteRow, ProfileRow } from '#lib/data/types.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import { suggestHandle, type ProfileInput } from '#lib/profile.ts';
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
	import { FeedView, NEAR_YOU_LY, SomewherePlaces, type FeedTab } from '#lib/state/feed.svelte.ts';
	import { SearchSession, type Found } from '#lib/state/find.svelte.ts';
	import { NotesSession } from '#lib/state/notes.svelte.ts';
	import { Panels } from '#lib/state/panels.svelte.ts';
	import { Session } from '#lib/state/session.svelte.ts';
	import { SkySession } from '#lib/state/sky.svelte.ts';
	import { TravellerView } from '#lib/state/traveller.svelte.ts';
	import { dataErrorWords } from '#lib/state/words.ts';

	let canvas: HTMLCanvasElement;
	let labels: HTMLDivElement;
	let sky = $state<SkySession>();
	const session = new Session();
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
		askSignIn: () => openSignIn()
	});
	const search = new SearchSession({ sky: () => sky });
	const panels = new Panels({ notes: () => notes, search: () => search });
	const somewherePlaces = new SomewherePlaces();
	/** The search results' listbox, under the field or in the phone's sheet. */
	const FIND_ID = 'find-results';
	/** Below the design system's tablet break (--bp-tablet): search results open in a sheet. */
	let phone = $state(false);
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

	onMount(() => {
		const engine = new SkySession({
			canvas,
			labels,
			dataBase: '/data',
			reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches
		});
		sky = engine;
		void engine.start();
		const tablet = getComputedStyle(document.documentElement)
			.getPropertyValue('--bp-tablet')
			.trim();
		const narrow = matchMedia(`(width < ${tablet})`);
		const measure = () => (phone = narrow.matches);
		measure();
		narrow.addEventListener('change', measure);
		void session.check();
		notes.start();
		const resize = () => engine.resize();
		addEventListener('resize', resize);
		return () => {
			removeEventListener('resize', resize);
			narrow.removeEventListener('change', measure);
			search.dispose();
			notes.dispose();
			engine.dispose();
		};
	});

	// a place tapped in the sky opens its notes; empty sky closes them
	$effect(() => {
		const selected = sky?.phase === 'flying' ? sky.selected : null;
		untrack(() => notes.follow(selected));
	});

	// one panel at a time: the notes panels opening put the rest away, and so do the search results
	$effect(() => {
		if (notes.view) untrack(() => panels.notesOpened());
	});
	$effect(() => {
		if (search.open) untrack(() => panels.searchOpened());
	});

	const writing = $derived(notes.view?.kind === 'write' || notes.view?.kind === 'pick');
	const side = $derived(panels.side);
	const finding = $derived(search.open && (search.items.length > 0 || search.empty));

	/** Where the autopilot is heading, by name, while it is. */
	const headingName = $derived(
		sky?.autopilot && heading ? (sky.describe(heading)?.name ?? null) : null
	);

	/**
	 * The line under the top bar: a passing message, else the autopilot with
	 * Stop, else the link you carry (not while writing).
	 */
	const toast = $derived.by(() => {
		if (notes.toast) return { text: notes.toast };
		if (sky?.toast) return { text: sky.toast.text };
		if (headingName)
			return {
				text: messages.autopilotEngaged(headingName),
				action: messages.stop,
				run: () => sky?.stop()
			};
		const carry = notes.carryText();
		if (carry && !writing)
			return {
				text: carry,
				action: messages.drop,
				variant: 'link' as const,
				run: () => notes.drop()
			};
		return undefined;
	});

	/** Flies to a place on the autopilot. */
	function go(key: string) {
		heading = key;
		sky?.flyTo(key);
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
		const code = await session.signOut();
		leaving = code ? { busy: false, error: messages.signOutFailed } : { busy: false };
		if (!code) {
			panels.closeSide();
			notes.signedOut();
		}
	}

	// Sound arrives in a later milestone.
	const later = () => {};
</script>

<svelte:head>
	<title>{messages.brand}</title>
	<meta name="description" content={messages.tagline} />
</svelte:head>

{#snippet notesPanel()}
	<NotesPanel {notes} />
{/snippet}

{#snippet youPanel()}
	{#if session.profile}
		<YouPanel
			name={session.profile.name}
			handle={session.profile.handle}
			hue={session.profile.hue}
			signingOut={leaving.busy}
			error={leaving.error}
			onClose={() => panels.closeSide()}
			onSignOut={signOut}
		/>
	{/if}
{/snippet}

{#snippet findBar()}
	<FindBar {search} {phone} listboxId={FIND_ID} onPick={found} />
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
				rows: traveller.notes.map((n) => traveller.row(n, notes.now))
			}}
			more={!!traveller.next}
			loadingMore={traveller.loadingMore}
			onClose={() => panels.closeSide()}
			onOpen={(id: string) => openNote(traveller.notes.find((n) => n.$id === id))}
			onMore={() => traveller.more()}
			onRetry={() => traveller.retry()}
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
				onSound={later}
				onYou={you}
				onToastAction={() => toast?.run?.()}
				search={findBar}
				panel={phone && finding && !notes.posting
					? findSheet
					: notes.view
						? notesPanel
						: side?.kind === 'you' && session.profile
							? youPanel
							: side?.kind === 'feed'
								? feedPanel
								: side?.kind === 'traveller'
									? travellerPanel
									: undefined}
			/>
		{/if}

		{#if skyUp && askName && session.me}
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
