<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/components/types.ts';

	let {
		text,
		sub,
		icon = 'notes'
	}: {
		/** What is not here, in plain words. */
		text: string;
		/** What to do about it. */
		sub?: string;
		icon?: IconName;
	} = $props();
</script>

<div class="sk-empty">
	<Icon name={icon} size={20} />
	<span>{text}</span>
	{#if sub}<span class="sk-quiet">{sub}</span>{/if}
</div>
