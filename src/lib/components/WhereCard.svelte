<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let { near, sub }: { near: string; sub?: string } = $props();
</script>

<div class="sk-where sk-glass" role="group" aria-label={messages.whereYouAre}>
	<Icon name="ship" size={16} />
	<div class="sk-where__text">
		<span class="sk-where__place">{near}</span>
		{#if sub}<span class="sk-where__sub">{sub}</span>{/if}
	</div>
</div>
