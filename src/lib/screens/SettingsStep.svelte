<script lang="ts">
	// A step inside Settings (Controls, Credits, Watched places): Back, the
	// Settings eyebrow over its title, and its body.
	import type { Snippet } from 'svelte';
	import Panel from '#lib/components/Panel.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		title,
		onBack,
		children
	}: {
		title: string;
		onBack: () => void;
		children: Snippet;
	} = $props();
</script>

<Panel label={title} size="tall" {onBack}>
	{#snippet head()}
		<div class="sk-panel__titles">
			<span class="sk-eyebrow">{messages.settings}</span>
			<h2 class="sk-h2">{title}</h2>
		</div>
	{/snippet}
	{@render children()}
</Panel>
