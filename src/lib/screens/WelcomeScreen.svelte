<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import { NOTE_MAX_CHARS } from '#lib/limits.ts';

	let {
		stars,
		galaxies,
		onStart,
		onSignIn
	}: {
		/** Real stars in the catalogue. */
		stars: number;
		/** Real galaxies in the surveys. */
		galaxies: number;
		onStart: () => void;
		/** Left out once you are signed in: no Sign in then. */
		onSignIn?: () => void;
	} = $props();
</script>

<!-- the sky shows through, blurred by the scrim -->
<div class="sk-app screen">
	<div class="sk-scrim sk-scrim--blur"></div>
	<TopBar variant="arrive" {onSignIn} />
	<div class="sk-center">
		<div class="sk-center__inner">
			<span class="sk-eyebrow sk-eyebrow--gold">{messages.welcomeEyebrow}</span>
			<h1 class="sk-hero">{messages.tagline}</h1>
			<p class="sk-muted body">{messages.welcomeBody}</p>
			<div class="sk-stats">
				<div class="sk-stat">
					<span class="sk-stat__n">{messages.count(stars)}</span>
					<span class="sk-stat__l">{messages.realStars}</span>
				</div>
				<div class="sk-stat">
					<span class="sk-stat__n">{messages.count(galaxies)}</span>
					<span class="sk-stat__l">{messages.realGalaxies}</span>
				</div>
				<div class="sk-stat">
					<span class="sk-stat__n">{NOTE_MAX_CHARS}</span>
					<span class="sk-stat__l">{messages.charactersANote}</span>
				</div>
			</div>
			<div class="start">
				<Button variant="primary" size="lg" onclick={onStart}>{messages.startFlying}</Button>
			</div>
			<span class="sk-quiet sk-touch-only">{messages.hintTouch}</span>
			<span class="sk-quiet sk-desktop-only">{messages.hintDesktop}</span>
		</div>
	</div>
</div>

<style>
	.screen {
		height: 100%;
		background: none;
	}
	.body {
		margin: 0;
		/* 480: the reading width less its margins */
		max-width: calc(var(--reading-w) - var(--space-12) - var(--space-8));
	}
	.start {
		padding-top: var(--space-2);
	}
</style>
