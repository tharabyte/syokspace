<script lang="ts">
	// A centred card over the blurred sky, with the brand above it. Ark's dialog
	// traps focus, hides what is behind it from screen readers and closes on Escape.
	import type { Snippet } from 'svelte';
	import { Dialog } from '@ark-ui/svelte/dialog';
	import Icon from '#lib/components/Icon.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		title,
		closable = true,
		closeMark = true,
		eyebrow,
		onClose,
		children,
		body,
		actions
	}: {
		/** The heading, which also names the dialog. */
		title: string;
		/** A close button and Escape; off for a step that must be finished. */
		closable?: boolean;
		/** The close mark in the head; off where the dialog has its own way out (Cancel). Escape still closes. */
		closeMark?: boolean;
		/** A line over the title: "Step 1 of 2". */
		eyebrow?: string;
		onClose?: () => void;
		/** What leads, under the title (or everything, for a short dialog). */
		children?: Snippet;
		/** A long middle (sk-dialog__body) that scrolls while the title and actions stay. */
		body?: Snippet;
		/** The buttons at its foot (sk-dialog__actions), after the middle. */
		actions?: Snippet;
	} = $props();
</script>

<!-- open while it is mounted: the screen that shows it decides when -->
<Dialog.Root
	open
	closeOnEscape={closable}
	closeOnInteractOutside={false}
	onOpenChange={(details) => {
		if (!details.open) onClose?.();
	}}
>
	<div class="sk-app frame">
		<Dialog.Backdrop class="sk-scrim sk-scrim--blur" />
		<TopBar variant="arrive" />
		<Dialog.Positioner class="sk-center">
			<Dialog.Content class="sk-dialog">
				<div class="head">
					{#if eyebrow}
						<div class="titles">
							<span class="sk-eyebrow">{eyebrow}</span>
							<Dialog.Title class="sk-h2">{title}</Dialog.Title>
						</div>
					{:else}
						<Dialog.Title class="sk-h2">{title}</Dialog.Title>
					{/if}
					{#if closable && closeMark}
						<span class="end">
							<Dialog.CloseTrigger class="sk-iconbtn" aria-label={messages.close}>
								<Icon name="close" />
							</Dialog.CloseTrigger>
						</span>
					{/if}
				</div>
				{@render children?.()}
				{#if body}<div class="sk-dialog__body">{@render body()}</div>{/if}
				{#if actions}<div class="sk-dialog__actions">{@render actions()}</div>{/if}
			</Dialog.Content>
		</Dialog.Positioner>
	</div>
</Dialog.Root>

<style>
	.frame {
		position: absolute;
		inset: 0;
		height: 100%;
		background: none;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.titles {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	/* the close mark lines up with the card's edge, not its padding */
	.end {
		display: inline-flex;
		margin-right: calc(var(--space-2) * -1);
	}
</style>
