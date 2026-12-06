<script lang="ts">
	// 4.1 Search on phone: what the top bar's field found, in a sheet over the
	// sky. Focus stays where it is (the field, or nowhere once the keyboard is
	// put away); the sheet's Close puts the results away, keeping the words.
	import Panel from '#lib/components/Panel.svelte';
	import SearchResults from '#lib/components/SearchResults.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { Found, SearchSession } from '#lib/state/find.svelte.ts';

	let {
		search,
		listboxId,
		onPick
	}: {
		search: SearchSession;
		listboxId: string;
		/** True when the pick went through; the search then empties, else it stays as it was. */
		onPick: (found: Found) => boolean;
	} = $props();

	const activeId = $derived(search.activeItem ? `${listboxId}-${search.activeItem.id}` : undefined);
</script>

<Panel label={messages.searchResults} size="tall" takeFocus={false} onClose={() => search.close()}>
	<SearchResults
		id={listboxId}
		label={messages.searchResults}
		groups={search.groups()}
		{activeId}
		status={messages.foundSummary(search.places.length, search.people.length > 0)}
		empty={search.empty ? messages.nothingByThatName : undefined}
		float={false}
		onPick={(id: string) => {
			const found = search.pick(search.items.findIndex((i) => i.id === id));
			if (found && onPick(found)) search.clear();
		}}
	/>
</Panel>
