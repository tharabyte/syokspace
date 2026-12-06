<script lang="ts">
	import { messages } from '#lib/i18n/messages.ts';
</script>

<svelte:head>
	<title>{messages.brand}</title>
</svelte:head>

<main class="sk-app" style="height: 100dvh">
	<div class="sk-center">
		<div class="sk-center__inner">
			<h1 class="sk-hero">{messages.tagline}</h1>
		</div>
	</div>
</main>
