<script lang="ts">
	import { onMount } from 'svelte';
	import { CATALOGUE } from '#lib/catalogue.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import FlyingHud from '#lib/screens/FlyingHud.svelte';
	import LoadingScreen from '#lib/screens/LoadingScreen.svelte';
	import WelcomeScreen from '#lib/screens/WelcomeScreen.svelte';
	import { SkySession } from '#lib/state/sky.svelte.ts';

	let canvas: HTMLCanvasElement;
	let labels: HTMLDivElement;
	let sky = $state<SkySession>();

	onMount(() => {
		const session = new SkySession({
			canvas,
			labels,
			dataBase: '/data',
			reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches
		});
		sky = session;
		void session.start();
		const resize = () => session.resize();
		addEventListener('resize', resize);
		return () => {
			removeEventListener('resize', resize);
			session.dispose();
		};
	});

	// Accounts arrive in M2; until then signing in starts flying as a guest.
	const later = () => {};
</script>

<svelte:head>
	<title>{messages.brand}</title>
	<meta name="description" content={messages.tagline} />
</svelte:head>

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
			<div class="cover">
				<WelcomeScreen
					stars={CATALOGUE.stars}
					galaxies={CATALOGUE.galaxies}
					onStart={() => sky?.fly()}
					onSignIn={() => sky?.fly()}
				/>
			</div>
		{:else}
			<FlyingHud
				where={sky.where}
				flight={sky.flight}
				active={sky.autopilot ? 'somewhere' : undefined}
				onSteer={(x: number, y: number) => sky?.steer(x, y)}
				onThrottle={(v: number) => sky?.setThrottle(v)}
				onStop={() => sky?.stop()}
				onSomewhere={() => sky?.somewhere()}
				onNotes={later}
				onWrite={later}
				onSound={later}
				onYou={later}
			/>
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
	   the flying HUD picks its own pieces, the loader and welcome cover everything */
	.hud,
	.labels {
		pointer-events: none;
	}

	.cover {
		height: 100%;
		pointer-events: auto;
	}
</style>
