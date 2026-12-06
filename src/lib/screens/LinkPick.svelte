<script lang="ts">
	// 3.7 Link this note to, and 3.9 searching it: the note you carry, places
	// you passed or found, and your notes. One link per new note.
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import SearchBox from '#lib/components/SearchBox.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { RowModel } from './types.ts';

	type Group = { label: string; rows: RowModel[] };

	let {
		placeName,
		query = $bindable(''),
		groups,
		selected,
		onBack,
		onChoose,
		onDone,
		onNone
	}: {
		/** Where the new note goes: "Deneb". */
		placeName: string;
		query?: string;
		/** Picked up, Places you passed (or Places), Your notes; empty groups are left out. */
		groups: Group[];
		/** The id of the row chosen, if any. */
		selected: string | null;
		onBack: () => void;
		onChoose: (id: string) => void;
		onDone: () => void;
		onNone: () => void;
	} = $props();

	const shown = $derived(groups.filter((g) => g.rows.length > 0));
</script>

<Panel label={messages.linkThisNoteTo} size="full" {onBack}>
	{#snippet head()}
		<div class="sk-panel__titles">
			<span class="sk-eyebrow sk-eyebrow--gold">{messages.onPlaceTitle(placeName)}</span>
			<h2 class="sk-h2">{messages.linkThisNoteTo}</h2>
		</div>
	{/snippet}
	<SearchBox label={messages.searchPlacesAndNotes} bind:value={query} />
	{#each shown as group (group.label)}
		<div class="group" role="group" aria-label={group.label}>
			<span class="sk-eyebrow" aria-hidden="true">{group.label}</span>
			{#each group.rows as row (row.id)}
				<Row {...row} selected={row.id === selected} onclick={() => onChoose(row.id)} />
			{/each}
		</div>
	{/each}
	{#if shown.length === 0}
		{#if query.trim()}
			<Empty icon="search" text={messages.nothingFound(query.trim())} />
		{:else}
			<Empty icon="link" text={messages.nothingToLinkYet} />
		{/if}
	{/if}
	{#snippet foot()}
		<Button onclick={onNone}>{messages.noLink}</Button>
		<span class="grow"></span>
		<Button variant="primary" onclick={onDone}>{messages.done}</Button>
	{/snippet}
</Panel>

<style>
	.group {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.grow {
		flex: 1;
	}
</style>
