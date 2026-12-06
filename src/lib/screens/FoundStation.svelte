<script lang="ts">
	// 6.2 Found a station: its name, its model by picture, and who can find it,
	// beside the star you are nearest. Private unless you choose Public.
	import Button from '#lib/components/Button.svelte';
	import ChoiceCards from '#lib/components/ChoiceCards.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import { STATION_NAME_MAX_CHARS } from '#lib/limits.ts';
	import { STATION_MODELS } from '#lib/station.ts';

	let {
		beside,
		name = $bindable(''),
		model,
		visibility,
		left,
		busy = false,
		error,
		onModel,
		onVisibility,
		onFound,
		onClose
	}: {
		/** The star it will sit beside: "Vega". */
		beside: string;
		name?: string;
		model: string;
		visibility: string;
		/** Stations you can still found. */
		left: number;
		busy?: boolean;
		/** Why it was not founded, in words. */
		error?: string | null;
		onModel: (model: string) => void;
		onVisibility: (visibility: string) => void;
		onFound: () => void;
		onClose: () => void;
	} = $props();

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!busy) onFound();
	}
</script>

<Dialog title={messages.foundAStation} closable={!busy} {onClose}>
	<p class="sk-muted flat">{messages.foundItWillSit(beside)}</p>
	<form class="contents" novalidate onsubmit={submit}>
		<Field
			label={messages.name}
			hint={messages.stationNameHint}
			maxlength={STATION_NAME_MAX_CHARS}
			autocomplete="off"
			bind:value={name}
		/>
		<div class="sk-field">
			<span class="sk-field__label" aria-hidden="true">{messages.model}</span>
			<ChoiceCards
				label={messages.model}
				items={STATION_MODELS.map((m) => ({
					value: m,
					name: messages.modelName(m),
					src: `/models/stations/${m}.webp`
				}))}
				value={model}
				onChange={onModel}
			/>
		</div>
		<div class="sk-field">
			<span class="sk-field__label" aria-hidden="true">{messages.whoCanFindIt}</span>
			<Segmented
				label={messages.whoCanFindIt}
				items={[
					{ value: 'public', label: messages.public, sub: messages.publicSub },
					{ value: 'private', label: messages.private, sub: messages.privateSub }
				]}
				value={visibility}
				onChange={onVisibility}
			/>
		</div>
		<p class="sk-quiet flat">{messages.foundLeft(left)}</p>
		{#if error}
			<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
		{/if}
		<div class="sk-dialog__actions">
			<Button variant="primary" type="submit" block aria-disabled={busy} aria-busy={busy}>
				{busy ? messages.founding : messages.foundIt}
			</Button>
			<Button variant="quiet" block onclick={() => !busy && onClose()}>{messages.cancel}</Button>
		</div>
	</form>
</Dialog>

<style>
	.flat {
		margin: 0;
	}
	/* the form groups the fields and the button for Enter; the dialog lays them out */
	.contents {
		display: contents;
	}
</style>
