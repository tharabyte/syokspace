<script lang="ts">
	// 7.2 Write a letter: to someone you share a station with, at a station you
	// both are in (asked only when there is more than one), its words, one
	// photo, and the day it opens, from tomorrow on. Sealed until then.
	import Attach from '#lib/components/Attach.svelte';
	import Button from '#lib/components/Button.svelte';
	import Composer from '#lib/components/Composer.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Select from '#lib/components/Select.svelte';
	import type { IconName } from '#lib/components/types.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import { PHOTO_EXTENSIONS } from '#lib/limits.ts';

	/** Under this many characters left, the count turns gold. */
	const NEAR = 50;

	type Option = {
		id: string;
		title: string;
		sub?: string;
		person?: { name: string; hue: number };
		icon?: IconName;
	};

	let {
		people,
		stations,
		to,
		at,
		text = $bindable(''),
		left,
		opensOn = $bindable(''),
		min,
		max,
		photo = null,
		sending = false,
		error = null,
		onTo,
		onAt,
		onPickPhoto,
		onRemovePhoto,
		onSeal,
		onClose
	}: {
		/** The people you share a station with. */
		people: Option[];
		/** The stations you share with whom it is to. */
		stations: Option[];
		to: string | null;
		at: string | null;
		text?: string;
		/** Characters left; below zero when it is too long. */
		left: number;
		/** The day it opens, as a date input holds it. */
		opensOn?: string;
		min: string;
		max: string;
		photo?: { thumb: string; name: string; size: string; error: string | null } | null;
		sending?: boolean;
		error?: string | null;
		onTo: (userId: string) => void;
		onAt: (stationId: string) => void;
		onPickPhoto: (file: File) => void;
		onRemovePhoto: () => void;
		onSeal: () => void;
		onClose: () => void;
	} = $props();

	let picker: HTMLInputElement;
	const accept = PHOTO_EXTENSIONS.map((ext) => `.${ext}`).join(',');

	function picked() {
		const file = picker.files?.[0];
		picker.value = '';
		if (file) onPickPhoto(file);
	}
</script>

{#snippet actions()}
	<Button onclick={() => picker.click()}><Icon name="image" size={16} />{messages.photo}</Button>
	<span class="grow"></span>
	<Button
		variant="primary"
		aria-disabled={sending}
		aria-busy={sending}
		onclick={() => !sending && onSeal()}
	>
		<Icon name="letter" size={16} />{sending ? messages.sealing : messages.sealAndLeave}
	</Button>
{/snippet}

<Panel
	label={messages.writeALetter}
	size="full"
	locked={sending}
	{onClose}
	foot={people.length > 0 ? actions : undefined}
>
	{#snippet head()}
		<div class="sk-panel__titles">
			<h2 class="sk-h2">{messages.writeALetter}</h2>
		</div>
	{/snippet}
	{#if people.length === 0}
		<Empty icon="letter" text={messages.nobodyToWriteTo} />
	{:else}
		<Select
			label={messages.to}
			placeholder={messages.pickSomeone}
			searchLabel={messages.searchPeople}
			empty={messages.nobodyByThatName}
			options={people}
			value={to}
			onPick={onTo}
		/>
		{#if stations.length > 1}
			<Select
				label={messages.at}
				placeholder={messages.pickAStation}
				searchLabel={messages.searchStations}
				empty={messages.noStationByThatName}
				options={stations}
				value={at}
				onPick={onAt}
			/>
		{/if}
		<div class="sk-field">
			<!-- the area is named by aria-label; this is its label for the eye -->
			<span class="sk-field__label" aria-hidden="true">{messages.letter}</span>
			<Composer
				label={messages.letter}
				bind:value={text}
				hint={messages.photoHint}
				count={left < 0 ? messages.charactersOver(-left) : messages.charactersLeft(left)}
				near={left < NEAR}
			>
				{#if photo}
					<Attach
						thumb={photo.thumb}
						name={photo.name}
						size={photo.size}
						error={!!photo.error}
						removeLabel={messages.takeThePhotoOff}
						onRemove={onRemovePhoto}
					/>
					{#if photo.error}
						<p class="sk-composer__error" role="alert">
							<Icon name="alert" size={14} /><span>{photo.error}</span>
						</p>
					{/if}
				{/if}
			</Composer>
		</div>
		<Field
			label={messages.opensOnLabel}
			type="date"
			{min}
			{max}
			hint={messages.sealedHint}
			bind:value={opensOn}
		/>
		{#if error}
			<p class="sk-composer__error" role="alert">
				<Icon name="alert" size={14} /><span>{error}</span>
			</p>
		{/if}
	{/if}
	<input bind:this={picker} type="file" {accept} hidden onchange={picked} />
</Panel>

<style>
	.grow {
		flex: 1;
	}
</style>
