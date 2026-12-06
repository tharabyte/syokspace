<script lang="ts">
	// 9.4 Watched places: every place you watch, searchable (all are read at
	// once), each with Stop watching. Nothing watched says how to start.
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Row from '#lib/components/Row.svelte';
	import SearchBox from '#lib/components/SearchBox.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import SettingsStep from './SettingsStep.svelte';

	type WatchedRow = { id: string; title: string; sub: string; station: boolean };

	let {
		loading,
		error,
		none,
		rows,
		query = $bindable(''),
		onStop,
		onRetry,
		onBack
	}: {
		loading: boolean;
		error: string | null;
		/** You watch no places at all (not just none matching the search). */
		none: boolean;
		/** The places matching the search; `id` is the watch's row. */
		rows: WatchedRow[];
		query?: string;
		onStop: (id: string) => void;
		onRetry: () => void;
		onBack: () => void;
	} = $props();
</script>

<SettingsStep title={messages.watchedPlaces} {onBack}>
	{#if error}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
		<div><Button variant="quiet" onclick={onRetry}>{messages.tryAgain}</Button></div>
	{:else if loading}
		<p class="sk-quiet flat">{messages.findingWatched}</p>
	{:else if none}
		<Empty icon="bell" text={messages.notWatching} sub={messages.notWatchingBody} />
	{:else}
		<p class="sk-muted flat">{messages.watchedIntro}</p>
		<SearchBox label={messages.searchWatched} bind:value={query} />
		<div class="list">
			{#each rows as row (row.id)}
				{#snippet stop()}
					<Button
						variant="quiet"
						aria-label={messages.stopWatchingName(row.title)}
						onclick={() => onStop(row.id)}
					>
						{messages.stopWatching}
					</Button>
				{/snippet}
				<Row
					mark={row.station ? 'station' : 'star'}
					icon={row.station ? 'station' : 'spark'}
					title={row.title}
					sub={row.sub}
					action={stop}
				/>
			{:else}
				<Empty icon="search" text={messages.nothingFound(query.trim())} />
			{/each}
		</div>
	{/if}
</SettingsStep>

<style>
	.flat {
		margin: 0;
	}
	.list {
		display: flex;
		flex-direction: column;
	}
</style>
