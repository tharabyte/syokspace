<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { CATALOGUE } from '#lib/catalogue.ts';
	import type { Me } from '#lib/data/account.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import { suggestHandle, type ProfileInput } from '#lib/profile.ts';
	import FlyingHud from '#lib/screens/FlyingHud.svelte';
	import LoadingScreen from '#lib/screens/LoadingScreen.svelte';
	import NotesPanel from '#lib/screens/NotesPanel.svelte';
	import ProfileDialog from '#lib/screens/ProfileDialog.svelte';
	import SignInDialog from '#lib/screens/SignInDialog.svelte';
	import WelcomeScreen from '#lib/screens/WelcomeScreen.svelte';
	import YouPanel from '#lib/screens/YouPanel.svelte';
	import { NotesSession } from '#lib/state/notes.svelte.ts';
	import { Session } from '#lib/state/session.svelte.ts';
	import { SkySession } from '#lib/state/sky.svelte.ts';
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

	/** The sign-in dialog: closed (null), asking, or the link sent to an address. */
	let signIn = $state<{
		sentTo: string | null;
		busy: boolean;
		resent: boolean;
		error?: string;
	} | null>(null);
	let naming = $state<{ saving: boolean; taken?: string; error?: string }>({ saving: false });
	let youOpen = $state(false);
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
		void session.check();
		notes.start();
		const resize = () => engine.resize();
		addEventListener('resize', resize);
		return () => {
			removeEventListener('resize', resize);
			notes.dispose();
			engine.dispose();
		};
	});

	// a place tapped in the sky opens its notes; empty sky closes them
	$effect(() => {
		const selected = sky?.phase === 'flying' ? sky.selected : null;
		untrack(() => notes.follow(selected));
	});

	// one panel at a time: notes opening put You away
	$effect(() => {
		if (notes.view) untrack(() => (youOpen = false));
	});

	const writing = $derived(notes.view?.kind === 'write' || notes.view?.kind === 'pick');

	/** The line under the top bar: a passing message, else the link you carry (not while writing). */
	const toast = $derived.by(() => {
		if (notes.toast) return { text: notes.toast };
		if (sky?.toast) return { text: sky.toast.text };
		const carry = notes.carryText();
		if (carry && !writing) return { text: carry, action: messages.drop, variant: 'link' as const };
		return undefined;
	});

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
		if (notes.view) notes.close();
		youOpen = !youOpen;
	}

	async function signOut() {
		leaving = { busy: true };
		const code = await session.signOut();
		leaving = code ? { busy: false, error: messages.signOutFailed } : { busy: false };
		if (!code) {
			youOpen = false;
			notes.signedOut();
		}
	}

	// Notes (the feed) and Sound arrive in later milestones.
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
			onClose={() => (youOpen = false)}
			onSignOut={signOut}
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
				active={writing ? 'write' : sky.autopilot ? 'somewhere' : undefined}
				onSteer={(x: number, y: number) => sky?.steer(x, y)}
				onThrottle={(v: number) => sky?.setThrottle(v)}
				onStop={() => sky?.stop()}
				onSomewhere={() => sky?.somewhere()}
				onNotes={later}
				onWrite={() => notes.startWrite()}
				onSound={later}
				onYou={you}
				onToastAction={() => {
					if (!notes.toast && !sky?.toast) notes.drop();
				}}
				panel={notes.view ? notesPanel : youOpen && session.profile ? youPanel : undefined}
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
