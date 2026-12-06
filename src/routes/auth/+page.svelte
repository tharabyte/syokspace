<script lang="ts">
	// Google and the email link both come back here with a userId and a secret.
	// Spend them on a session, then go to the sky without leaving this page in history.
	// When that fails, the secret leaves the address bar; someone who is already
	// signed in (a link opened twice) just goes to the sky.
	import { onMount } from 'svelte';
	import { goto, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { currentUser, finishSignIn } from '#lib/data/account.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import AuthScreen from '#lib/screens/AuthScreen.svelte';

	let failed = $state<'google' | 'link' | null>(null);

	const toTheSky = () => goto(resolve('/'), { replaceState: true });

	onMount(async () => {
		const query = page.url.searchParams;
		const given = query.get('failed');
		if (given === 'google' || given === 'link') {
			failed = given;
			return;
		}
		try {
			await finishSignIn(query.get('userId') ?? '', query.get('secret') ?? '');
		} catch {
			if (await currentUser().catch(() => null)) return toTheSky();
			// the reason stays out of sight: an expired, used or broken link reads the same
			failed = 'link';
			await replaceState(resolve('/auth'), {});
			return;
		}
		await toTheSky();
	});
</script>

<svelte:head>
	<title>{messages.brand}</title>
</svelte:head>

<div class="stage"><AuthScreen {failed} onBack={toTheSky} /></div>

<style>
	.stage {
		position: fixed;
		inset: 0;
		background: var(--sky-000);
	}
</style>
