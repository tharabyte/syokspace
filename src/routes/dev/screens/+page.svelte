<script lang="ts">
	// Every screen with sample props, one per frame, for screenshots at 390, 820 and 1440 wide.
	// ?screen=<name> shows one screen alone, filling the window.
	import { page } from '$app/state';
	import { formatSpeed } from '#lib/engine/units.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import LoadingScreen from '#lib/screens/LoadingScreen.svelte';
	import WelcomeScreen from '#lib/screens/WelcomeScreen.svelte';
	import FlyingHud from '#lib/screens/FlyingHud.svelte';
	import ProfileDialog from '#lib/screens/ProfileDialog.svelte';
	import SignInDialog from '#lib/screens/SignInDialog.svelte';
	import YouPanel from '#lib/screens/YouPanel.svelte';

	const NAMES = [
		'loading',
		'failed',
		'welcome',
		'sky',
		'autopilot',
		'signin',
		'sent',
		'name',
		'you'
	] as const;
	type Name = (typeof NAMES)[number];

	const only = $derived(page.url.searchParams.get('screen'));
	const shown = $derived(NAMES.filter((n) => !only || n === only));

	const loadingSteps = messages.loaderSteps.map((s, i) =>
		i === 2 ? messages.placingNotes(4812) : s
	);
	const noop = () => {};
	const hud = {
		onSteer: noop,
		onThrottle: noop,
		onStop: noop,
		onSomewhere: noop,
		onNotes: noop,
		onWrite: noop,
		onSound: noop,
		onYou: noop
	};
</script>

<svelte:head><title>{messages.brand} screens</title></svelte:head>

{#snippet you()}
	<YouPanel
		name="Rin"
		handle="rin"
		hue={40}
		tab="updates"
		updates={{
			loading: false,
			error: null,
			rows: [
				{
					id: 'r',
					kind: 'reply',
					title: 'Mei replied on Vega',
					sub: '\u201cTry Cameron Highlands if you ever can.\u201d',
					end: '40m'
				},
				{
					id: 'n',
					kind: 'note',
					title: 'Aina wrote on Vega',
					sub: '\u201cSaw this one from a rooftop in Ipoh.\u201d',
					end: '2h'
				},
				{
					id: 'l',
					kind: 'link',
					title: 'Daniel linked your note',
					sub: 'From a note on Altair',
					end: '5h'
				}
			]
		}}
		notes={{ loading: false, error: null, rows: [] }}
		music={true}
		stations={{
			loading: false,
			error: null,
			invitations: [
				{
					id: 'roof',
					from: 'Siti',
					fromHue: 270,
					name: 'Rooftop watchers',
					sub: 'Beside Vega',
					faces: [
						{ name: 'Siti', hue: 270 },
						{ name: 'Mei', hue: 150 }
					],
					busy: false
				}
			],
			rows: [{ id: 'night', name: 'Night shift', sub: 'Beside Deneb', keeps: true }]
		}}
		found={{ line: messages.foundBeside('Vega'), disabled: false }}
		onAccept={noop}
		onDecline={noop}
		onOpenStation={noop}
		onLetters={noop}
		onFound={noop}
		onTab={noop}
		onOpenUpdate={noop}
		onOpenNote={noop}
		onMoreNotes={noop}
		onRetry={noop}
		onMusic={noop}
		onClose={noop}
		onSignOut={noop}
	/>
{/snippet}

{#snippet screen(name: Name)}
	{#if name === 'loading'}
		<LoadingScreen steps={loadingSteps} step={2} progress={0.58} onRetry={noop} />
	{:else if name === 'failed'}
		<LoadingScreen step={2} progress={0.58} failed onRetry={noop} />
	{:else if name === 'welcome'}
		<WelcomeScreen stars={109390} galaxies={44052} onStart={noop} onSignIn={noop} />
	{:else if name === 'sky'}
		<FlyingHud
			{...hud}
			youNew
			where={{
				near: messages.near('Vega'),
				sub: messages.facts([messages.fromTheSun('25 ly'), messages.othersNearby])
			}}
			flight={{ mode: 'cruising', reading: formatSpeed(0.6), throttle: 0.6 }}
		/>
	{:else if name === 'signin' || name === 'sent'}
		<SignInDialog
			sentTo={name === 'sent' ? 'rin@example.com' : null}
			onGoogle={noop}
			onSend={noop}
			onDifferentEmail={noop}
			onClose={noop}
		/>
	{:else if name === 'name'}
		<ProfileDialog name="Rin" hue={220} onSave={noop} />
	{:else if name === 'you'}
		<FlyingHud
			{...hud}
			where={{ near: messages.near('Vega'), sub: messages.fromTheSun('25 ly') }}
			flight={{ mode: 'still', reading: formatSpeed(0), throttle: 0 }}
			panel={you}
		/>
	{:else}
		<FlyingHud
			{...hud}
			youNew
			active="somewhere"
			where={{ near: messages.between('Vega', 'Altair'), sub: messages.toGo('14 ly') }}
			flight={{ mode: 'autopilot', reading: messages.toGo('14 ly'), throttle: 1 }}
			toast={{ text: messages.autopilotEngaged('Altair'), action: messages.stop }}
			onToastAction={noop}
		/>
	{/if}
{/snippet}

{#each shown as name (name)}
	<section class="frame" data-screen={name}>{@render screen(name)}</section>
{/each}

<style>
	.frame {
		position: relative;
		height: 100dvh;
		background: var(--sky-000);
	}
	.frame + .frame {
		border-top: 1px solid var(--line-strong);
	}
</style>
