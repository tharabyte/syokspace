<script lang="ts">
	// A bottom sheet on phone and a side panel from tablet, over the sky. Not
	// modal: the sky stays flyable. It takes focus when it opens, gives it back
	// when it closes, and closes on Escape.
	import { onMount, type Snippet } from 'svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		label,
		onClose,
		head,
		children
	}: {
		/** Names the region: "You". */
		label: string;
		onClose: () => void;
		/** What heads it, before the close button. */
		head: Snippet;
		children: Snippet;
	} = $props();

	let panel: HTMLElement;

	// Escape anywhere inside closes it: a listener on the region, which holds no control of its own
	function keydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.stopPropagation();
		onClose();
	}

	onMount(() => {
		const before = document.activeElement;
		panel.addEventListener('keydown', keydown);
		panel.focus();
		return () => {
			panel.removeEventListener('keydown', keydown);
			if (before instanceof HTMLElement && before.isConnected) before.focus();
		};
	});
</script>

<section bind:this={panel} class="sk-panel" aria-label={label} tabindex="-1">
	<div class="sk-panel__grab"></div>
	<div class="sk-panel__head">
		{@render head()}
		<span class="end"><IconButton icon="close" label={messages.close} onclick={onClose} /></span>
	</div>
	<div class="sk-panel__body">{@render children()}</div>
</section>

<style>
	/* the close mark lines up with the panel's edge, not its padding */
	.end {
		display: inline-flex;
		margin-right: calc(var(--space-2) * -1);
	}
</style>
