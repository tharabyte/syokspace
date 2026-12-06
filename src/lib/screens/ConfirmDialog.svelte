<script lang="ts">
	// Asks first before something that cannot be undone (Leave station, Take
	// it back): what happens, the action in danger, and the way out.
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
		onConfirm: () => void;
		onCancel: () => void;
	} = $props();
</script>

<Dialog {title} closable={!busy} onClose={onCancel}>
	<p class="sk-muted flat">{body}</p>
	{#if error}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
	{/if}
	<div class="sk-dialog__actions">
		<Button
			variant="danger"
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
