<script lang="ts">
	// Asks first before something that cannot be undone (Leave station, Take
	// it back, Delete note, Hand over): what happens, the action (in danger,
	// or primary for a hand over), and the way out. `children` shows how it
	// will look, under the words (3.13).
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Icon from '#lib/components/Icon.svelte';

	let {
		title,
		body,
		confirm,
		cancel,
		busy = false,
		error,
		eyebrow,
		variant = 'danger',
		closeMark = true,
		children,
		onConfirm,
		onCancel
	}: {
		/** The question: "Leave Rooftop watchers?". */
		title: string;
		/** What it means. */
		body: string;
		/** The action, in danger: "Leave". */
		confirm: string;
		/** The way out: "Stay". */
		cancel: string;
		busy?: boolean;
		/** Why it did not go, in words. */
		error?: string | null;
		/** A line over the title: "Your note on Deneb", "Hand over". */
		eyebrow?: string;
		/** Danger for what goes for good; primary for what changes hands. */
		variant?: 'danger' | 'primary';
		/** The close mark; off where Cancel is the way out. Escape still closes. */
		closeMark?: boolean;
		/** Shown under the words: how it will look. */
		children?: Snippet;
		onConfirm: () => void;
		onCancel: () => void;
	} = $props();
</script>

<Dialog {title} {eyebrow} {closeMark} closable={!busy} onClose={onCancel}>
	<p class="sk-muted flat">{body}</p>
	{@render children?.()}
	{#if error}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
	{/if}
	<div class="sk-dialog__actions">
		<Button
			{variant}
			block
			aria-disabled={busy}
			aria-busy={busy}
			onclick={() => !busy && onConfirm()}
		>
			{confirm}
		</Button>
		<Button variant="quiet" block onclick={() => !busy && onCancel()}>{cancel}</Button>
	</div>
</Dialog>

<style>
	.flat {
		margin: 0;
	}
</style>
