<script lang="ts">
	// Where Google and the email link come back to: a moment while the session
	// is made, or a plain word that it did not work and a way back to the sky.
	import Button from '#lib/components/Button.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		failed,
		onBack
	}: {
		/** What did not finish; null while signing in. */
		failed: 'google' | 'link' | null;
		onBack: () => void;
	} = $props();
</script>

<div class="sk-app screen">
	<TopBar variant="arrive" />
	<div class="sk-center">
		<div class="sk-center__inner">
			{#if !failed}
				<p class="sk-muted flat" role="status">{messages.signingYouIn}</p>
			{:else}
				<h1 class="sk-h2">
					{failed === 'google' ? messages.googleDidNotFinish : messages.signInDidNotFinish}
				</h1>
				<p class="sk-muted flat">
					{failed === 'google' ? messages.googleTryAgain : messages.linkDidNotWork}
				</p>
				<Button variant="primary" onclick={onBack}>{messages.backToTheSky}</Button>
			{/if}
		</div>
	</div>
</div>

<style>
	.screen {
		height: 100%;
	}
	.flat {
		margin: 0;
	}
</style>
