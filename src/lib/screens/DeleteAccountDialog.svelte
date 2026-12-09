<script lang="ts">
	// 9.5 Delete my account, two steps: what goes and what stays (Continue),
	// then your handle typed before Delete my account. Keep my account and
	// Escape leave it, except while it is deleting. `finish`: a delete cut short
	// after the profile went, finished in one step with no handle; Sign out
	// leaves it for the next visit. A station you keep that others are in is
	// handed over first: step 1 lists those (each opens its hand over) and
	// those that close, and Continue waits, saying why.
	import Bullets from '#lib/components/Bullets.svelte';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Row from '#lib/components/Row.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	type KeptStation = { id: string; name: string; sub: string };

	let {
		step,
		handle,
		typed = $bindable(''),
		matches,
		busy = false,
		error,
		finish = false,
		handOver = [],
		closes = [],
		checking = false,
		onHandOver,
		onContinue,
		onConfirm,
		onCancel,
		onSignOut
	}: {
		step: 1 | 2;
		/** Yours, stored without the @. */
		handle: string;
		typed?: string;
		/** The handle typed is yours. */
		matches: boolean;
		busy?: boolean;
		error?: string | null;
		/** Finish a delete cut short: no steps, no handle. */
		finish?: boolean;
		/** Stations you keep that others are in: hand each over first. Sub: "Beside Vega". */
		handOver?: KeptStation[];
		/** Stations you keep that only you are in: they close. Sub: "Beside Sheliak · only you are in it". */
		closes?: KeptStation[];
		/** Still reading who is in your stations: Continue waits. */
		checking?: boolean;
		/** Opens that station's hand over. */
		onHandOver?: (id: string) => void;
		onContinue: () => void;
		onConfirm: () => void;
		onCancel: () => void;
		/** With `finish`: leave it for now, signed out. */
		onSignOut?: () => void;
	} = $props();

	// your stations are listed only while one waits to be handed over
	const listed = $derived(handOver.length > 0);
	const reason = $derived(
		listed ? messages.continueOpensOnce(handOver.length, handOver[0].name) : undefined
	);
</script>

{#snippet stepOneBody()}
	{#if listed}
		<div class="part">
			<span class="sk-field__label">{messages.handOverFirst}</span>
			<p class="sk-muted flat">{messages.handOverFirstBody(handOver.length)}</p>
			<div class="rows">
				{#each handOver as station (station.id)}
					<Row
						mark="station"
						icon="station"
						title={station.name}
						sub={station.sub}
						end={messages.handOver}
						go
						onclick={() => onHandOver?.(station.id)}
					/>
				{/each}
			</div>
		</div>
		{#if closes.length > 0}
			<div class="part">
				<span class="sk-field__label">{messages.closes}</span>
				<div class="rows">
					{#each closes as station (station.id)}
						<Row mark="station" icon="station" title={station.name} sub={station.sub} />
					{/each}
				</div>
			</div>
		{/if}
	{/if}
	<div class="part">
		<span class="sk-field__label">{messages.whatGoes}</span>
		<Bullets
			label={messages.whatGoes}
			items={listed ? messages.deleteGoesListed : messages.deleteGoes}
			danger
		/>
	</div>
	<div class="part">
		<span class="sk-field__label">{messages.whatStays}</span>
		<Bullets
			label={messages.whatStays}
			items={listed ? messages.deleteStaysListed : messages.deleteStays}
		/>
	</div>
{/snippet}
{#snippet stepOneActions()}
	<Button
		variant="danger"
		block
		{reason}
		aria-disabled={checking}
		aria-busy={checking}
		onclick={() => !checking && onContinue()}
	>
		{messages.continue}
	</Button>
	<Button variant="quiet" block onclick={onCancel}>{messages.keepMyAccount}</Button>
{/snippet}

<Dialog
	title={finish
		? messages.finishDeleteTitle
		: step === 1
			? messages.deleteTitle
			: messages.typeHandleTitle}
	eyebrow={finish ? undefined : messages.stepOf(step, 2)}
	closable={!busy && !finish}
	closeMark={false}
	onClose={onCancel}
	body={!finish && step === 1 ? stepOneBody : undefined}
	actions={!finish && step === 1 ? stepOneActions : undefined}
>
	{#if finish}
		<p class="sk-muted flat">{messages.finishDeleteBody}</p>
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
				{busy ? messages.deleting : messages.finishDeleting}
			</Button>
			<Button variant="quiet" block onclick={() => !busy && onSignOut?.()}>
				{messages.signOut}
			</Button>
		</div>
	{:else if step === 1}
		<p class="sk-muted flat">{messages.cannotBeUndone}</p>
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
	/* the rows line up with the text, their padding out in the margin */
	.rows {
		display: flex;
		flex-direction: column;
		margin: 0 calc(var(--space-3) * -1);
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
