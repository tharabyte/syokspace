<script lang="ts">
	// 4.1 Search, in the top bar: the field, and from tablet up the results
	// floating under it. On phone the results open in a sheet (FindSheet) and
	// stay when the field lets go of focus (the keyboard's Done): a pick,
	// Escape or the sheet's Close puts them away.
	import SearchField from '#lib/components/SearchField.svelte';
	import SearchResults from '#lib/components/SearchResults.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { Found, SearchSession } from '#lib/state/find.svelte.ts';

	let {
		search,
		phone,
		listboxId,
		allowKeys,
		onPick
	}: {
		search: SearchSession;
		/** Below tablet width: the results go in a sheet, not under the field. */
		phone: boolean;
		/** The id the results listbox takes, here or in the sheet. */
		listboxId: string;
		/** / and Cmd/Ctrl+K go to the field only while this says so (the sky is flying). */
		allowKeys?: () => boolean;
		/** True when the pick went through; the search then empties, else it stays as it was. */
		onPick: (found: Found) => boolean;
	} = $props();

	const showing = $derived(search.open && (search.items.length > 0 || search.empty));
	const activeId = $derived(search.activeItem ? `${listboxId}-${search.activeItem.id}` : undefined);

	function pick(index?: number) {
		const found = search.pick(index);
		if (found && onPick(found)) search.clear();
	}
</script>

<SearchField
	label={messages.search}
	placeholder={messages.searchPlaceholder}
	bind:value={search.query}
	{listboxId}
	{allowKeys}
	expanded={showing}
	{activeId}
	onMove={(step: number) => search.move(step)}
	onPick={() => pick()}
	onClose={() => search.close()}
	onFocus={() => search.reopen()}
	onBlur={() => {
		if (!phone) search.close();
	}}
>
	{#if showing && !phone}
		<div class="hit">
			<SearchResults
				id={listboxId}
				label={messages.searchResults}
				groups={search.groups()}
				{activeId}
				status={messages.foundSummary(search.places.length, search.people.length > 0)}
				empty={search.empty ? messages.nothingByThatName : undefined}
				onPick={(id: string) => pick(search.items.findIndex((i) => i.id === id))}
			/>
		</div>
	{/if}
</SearchField>

<style>
	.hit {
		display: contents;
		pointer-events: auto;
	}
</style>
