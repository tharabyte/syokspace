<script lang="ts">
	// 3.5 Link to a note: carry it to your next note, or link a note you wrote.
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NoteCard from '#lib/components/NoteCard.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import SearchBox from '#lib/components/SearchBox.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { CardModel, RowModel } from './types.ts';

	let {
		targetName,
		card,
		query = $bindable(''),
		rows,
		loading = false,
		busy = false,
		error = null,
		onBack,
		onCarry,
		onPick
	}: {
		/** The note to link to, as a link names it: "Aina's note". */
		targetName: string;
		/** The note, quoted. */
		card: CardModel;
		query?: string;
		/** Your notes that can link to it, narrowed by the search. */
		rows: RowModel[];
		loading?: boolean;
		/** A link is being made. */
		busy?: boolean;
		error?: string | null;
		onBack: () => void;
		onCarry: () => void;
		onPick: (id: string) => void;
	} = $props();
</script>

<Panel label={messages.linkTo(targetName)} size="tall" {onBack}>
	{#snippet head()}
		<div class="sk-panel__titles">
			<span class="sk-eyebrow">{messages.link}</span>
			<h2 class="sk-h2">{messages.linkTo(targetName)}</h2>
		</div>
	{/snippet}
	<NoteCard {...card} links={[]} />
	<div class="new">
		<span class="sk-eyebrow">{messages.aNewNote}</span>
		<p class="sk-muted flat">{messages.linkNextNoteBody}</p>
		<Button variant="primary" onclick={onCarry}>
			<Icon name="link" size={16} />{messages.linkMyNextNote}
		</Button>
	</div>
	<div class="group" aria-busy={loading || busy}>
		<span class="sk-eyebrow">{messages.orANoteYouWrote}</span>
		<SearchBox label={messages.searchYourNotes} bind:value={query} />
		{#if error}
			<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
		{/if}
		{#each rows as row (row.id)}
			<Row {...row} onclick={() => !busy && onPick(row.id)} />
		{/each}
		{#if !loading && rows.length === 0}
			{#if query.trim()}
				<Empty icon="search" text={messages.nothingFound(query.trim())} />
			{:else}
				<Empty text={messages.notesYouWriteShowHere} />
			{/if}
		{/if}
	</div>
</Panel>

<style>
	.flat {
		margin: 0;
	}
	.new {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
</style>
