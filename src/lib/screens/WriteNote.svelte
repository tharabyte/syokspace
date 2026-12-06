<script lang="ts">
	// 3.2 Write a note and 3.4 a photo it cannot take. The photo is checked when
	// it is picked and uploaded only when the note is posted.
	import Attach from '#lib/components/Attach.svelte';
	import Button from '#lib/components/Button.svelte';
	import Composer from '#lib/components/Composer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import LinkChip from '#lib/components/LinkChip.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import { PHOTO_EXTENSIONS } from '#lib/limits.ts';

	/** Under this many characters left, the count turns gold. */
	const NEAR = 20;

	let {
		placeName,
		readers,
		text = $bindable(''),
		left,
		photo = null,
		link = null,
		canPost,
		posting = false,
		error = null,
		onClose,
		onLink,
		onRemoveLink,
		onPickPhoto,
		onRemovePhoto,
		onPost
	}: {
		/** Where the note goes: "Vega". */
		placeName: string;
		/** Who can read it, when not everyone who flies past: "Only the people of Rooftop watchers can read it." */
		readers?: string | null;
		text?: string;
		/** Characters left; below zero when it is too long. */
		left: number;
		/** The picked photo; `error` when it cannot go on the note. */
		photo?: { thumb: string; name: string; size: string; error: string | null } | null;
		/** What the note links to, as the chip says it in bold: "Altair". */
		link?: string | null;
		canPost: boolean;
		posting?: boolean;
		/** Why the note did not post, in words. */
		error?: string | null;
		onClose: () => void;
		onLink: () => void;
		onRemoveLink: () => void;
		onPickPhoto: (file: File) => void;
		onRemovePhoto: () => void;
		onPost: () => void;
	} = $props();

	let picker: HTMLInputElement;
	const accept = PHOTO_EXTENSIONS.map((ext) => `.${ext}`).join(',');

	function picked() {
		const file = picker.files?.[0];
		picker.value = '';
		if (file) onPickPhoto(file);
	}
</script>

<Panel label={messages.writeANote} size="full" locked={posting} {onClose}>
	{#snippet head()}
		<div class="sk-panel__titles">
			<span class="sk-eyebrow sk-eyebrow--gold">{messages.onPlaceTitle(placeName)}</span>
			<h2 class="sk-h2">{messages.writeANote}</h2>
		</div>
	{/snippet}
	<Composer
		label={messages.yourNoteLabel}
		bind:value={text}
		hint={messages.photoHint}
		count={left < 0 ? messages.charactersOver(-left) : messages.charactersLeft(left)}
		near={left < NEAR}
	>
		{#if link}
			<div class="chip">
				<LinkChip to={link} />
				<IconButton icon="close" label={messages.takeTheLinkOff} onclick={onRemoveLink} />
			</div>
		{/if}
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
		{#if error}
			<p class="sk-composer__error" role="alert">
				<Icon name="alert" size={14} /><span>{error}</span>
			</p>
		{/if}
	</Composer>
	<p class="sk-quiet flat">{readers ?? messages.everyoneCanRead(placeName)}</p>
	<input bind:this={picker} type="file" {accept} hidden onchange={picked} />
	{#snippet foot()}
		<Button onclick={onLink}><Icon name="link" size={16} />{messages.link}</Button>
		<Button onclick={() => picker.click()}><Icon name="image" size={16} />{messages.photo}</Button>
		<span class="grow"></span>
		<Button
			variant="primary"
			disabled={!canPost && !posting}
			aria-disabled={posting}
			aria-busy={posting}
			onclick={() => !posting && onPost()}
		>
			{posting ? messages.posting : messages.postNote}
		</Button>
	{/snippet}
</Panel>

<style>
	.flat {
		margin: 0;
	}
	.chip {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}
	.grow {
		flex: 1;
	}
</style>
