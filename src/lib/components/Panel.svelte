<script lang="ts">
	// A bottom sheet on phone and a side panel from tablet, over the sky. Not
	// modal: the sky stays flyable. It takes focus when it opens, gives it back
	// when it closes, and closes (or goes back, for a step inside another
	// panel) on Escape.
	import { onMount, type Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		label,
		size = 'auto',
		locked = false,
		takeFocus = true,
		onClose,
		onBack,
		head,
		children,
		foot,
		closed
	}: {
		/** Names the region: "You". */
		label: string;
		/** auto: as tall as it needs; tall: most of the screen on phone; full: all of it on phone. */
		size?: 'auto' | 'tall' | 'full';
		/** Something is going that must finish first (a note posting): Close, Back and Escape wait. */
		locked?: boolean;
		/** Takes focus when it opens; off for a sheet that shows what a field elsewhere is typing. */
		takeFocus?: boolean;
		/** A Close button at the end of the head. */
		onClose?: () => void;
		/** A Back button at the start of the head, for a step inside another panel. */
		onBack?: () => void;
		/** What heads it, between Back and Close; a sheet with none has no head. */
		head?: Snippet;
		children: Snippet;
		/** Actions pinned under the body. */
		foot?: Snippet;
		/** In the foot's place, why nobody can act here: "Replies are closed." with a lock. */
		closed?: string;
	} = $props();

	let panel: HTMLElement;

	// Escape anywhere inside closes it: a listener on the region, which holds no control of its own
	function keydown(e: KeyboardEvent) {
		if (e.key !== 'Escape' || locked) return;
		const leave = onBack ?? onClose;
		if (!leave) return;
		e.stopPropagation();
		leave();
	}

	onMount(() => {
		const before = document.activeElement;
		panel.addEventListener('keydown', keydown);
		if (!takeFocus) return () => panel.removeEventListener('keydown', keydown);
		panel.focus();
		return () => {
			panel.removeEventListener('keydown', keydown);
			// without scrolling: a panel under this one is still where it was left
			if (before instanceof HTMLElement && before.isConnected)
				before.focus({ preventScroll: true });
		};
	});
</script>

<section
	bind:this={panel}
	class={['sk-panel', size !== 'auto' && `sk-panel--${size}`]}
	aria-label={label}
	tabindex="-1"
>
	<div class="sk-panel__grab"></div>
	{#if head || onBack || onClose}
		<div class="sk-panel__head">
			{#if onBack}
				<span class="start">
					<IconButton icon="back" label={messages.back} disabled={locked} onclick={onBack} />
				</span>
			{/if}
			{@render head?.()}
			{#if onClose}
				<span class="end">
					<IconButton icon="close" label={messages.close} disabled={locked} onclick={onClose} />
				</span>
			{/if}
		</div>
	{/if}
	<div class={['sk-panel__body', !(head || onBack || onClose) && 'headless']}>
		{@render children()}
	</div>
	{#if foot}
		<div class="sk-panel__foot">{@render foot()}</div>
	{:else if closed}
		<div class="sk-panel__foot">
			<p class="sk-panel__closed"><Icon name="lock" size={16} />{closed}</p>
		</div>
	{/if}
</section>

<style>
	/* the back and close marks line up with the panel's edge, not its padding */
	.start {
		display: inline-flex;
		margin-left: calc(var(--space-3) * -1);
	}
	.end {
		display: inline-flex;
		margin-right: calc(var(--space-2) * -1);
	}
	/* with no head, the body keeps a little room under the grab */
	.headless {
		padding-top: var(--space-3);
	}
</style>
