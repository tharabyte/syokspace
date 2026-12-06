<script lang="ts">
	// 9.5 Delete my account, two steps: what goes and what stays (Continue),
	// then your handle typed before Delete my account. Keep my account and
	// Escape leave it, except while it is deleting.
	import Bullets from '#lib/components/Bullets.svelte';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		step,
		handle,
		typed = $bindable(''),
		matches,
		busy = false,
		error,
		onContinue,
		onConfirm,
		onCancel
	}: {
		step: 1 | 2;
		/** Yours, stored without the @. */
		handle: string;
		typed?: string;
		/** The handle typed is yours. */
		matches: boolean;
		busy?: boolean;
		error?: string | null;
		onContinue: () => void;
		onConfirm: () => void;
		onCancel: () => void;
	} = $props();

	const uid = $props.id();
</script>

<Dialog
	title={step === 1 ? messages.deleteTitle : messages.typeHandleTitle}
	eyebrow={messages.stepOf(step, 2)}
	closable={!busy}
	closeMark={false}
	onClose={onCancel}
>
	{#if step === 1}
		<p class="sk-muted flat">{messages.cannotBeUndone}</p>
		<div class="part">
			<span class="sk-field__label" id="{uid}-goes">{messages.whatGoes}</span>
			<Bullets label={messages.whatGoes} items={messages.deleteGoes} danger />
		</div>
		<div class="part">
			<span class="sk-field__label">{messages.stationsAndLetters}</span>
			<Bullets label={messages.stationsAndLetters} items={messages.deleteStays} />
		</div>
		<div class="sk-dialog__actions">
			<Button variant="danger" block onclick={onContinue}>{messages.continue}</Button>
			<Button variant="quiet" block onclick={onCancel}>{messages.keepMyAccount}</Button>
		</div>
	{:else}
		<p class="sk-muted flat">{messages.deleteAtOnce}</p>
		<form
			class="contents"
			novalidate
			onsubmit={(e) => {
				e.preventDefault();
				if (matches && !busy) onConfirm();
			}}
		>
			<Field
				label={messages.yourHandle}
				autocomplete="off"
				autocapitalize="none"
				spellcheck={false}
				hint={messages.typeHandleHint(handle)}
				bind:value={typed}
			/>
			{#if error}
				<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
			{/if}
			<div class="sk-dialog__actions">
				<Button
					variant="danger"
					type="submit"
					block
					aria-disabled={!matches || busy}
					aria-busy={busy}
				>
					{busy ? messages.deleting : messages.deleteMyAccount}
				</Button>
				<Button variant="quiet" block onclick={() => !busy && onCancel()}>
					{messages.keepMyAccount}
				</Button>
			</div>
		</form>
	{/if}
</Dialog>

<style>
	.flat {
		margin: 0;
	}
	.part {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	/* the form groups the field and the buttons for Enter; the dialog lays them out */
	.contents {
		display: contents;
	}
</style>
