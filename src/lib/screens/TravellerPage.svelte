<script lang="ts">
	// 5.1 A traveller: who they are, since when they fly, Follow ship while
	// they fly, and their notes, newest first. A note opens at its place.
	// Write a letter (M6) comes later; profiles have no bio.
	import Avatar from '#lib/components/Avatar.svelte';
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { Loading } from './types.ts';

	let {
		name,
		hue,
		line,
		notes,
		more = false,
		loadingMore = false,
		onClose,
		onOpen,
		onMore,
		onRetry,
		onFollow
	}: {
		name: string;
		hue: number;
		/** "@aina · flying since Nov 2026". */
		line: string;
		notes: Loading & { rows: { id: string; title: string; sub: string; end: string }[] };
		more?: boolean;
		loadingMore?: boolean;
		onClose: () => void;
		onOpen: (id: string) => void;
		onMore: () => void;
		onRetry: () => void;
		/** Given only while their ship is in the sky. */
		onFollow?: () => void;
	} = $props();
</script>

<Panel label={name} size="tall" {onClose}>
	{#snippet head()}
		<Avatar {name} {hue} size="lg" />
		<div class="sk-panel__titles centre">
			<h2 class="sk-name">{name}</h2>
			<span class="sk-quiet">{line}</span>
		</div>
	{/snippet}
	{#if onFollow}
		<Button variant="primary" block onclick={onFollow}>
			<Icon name="ship" size={16} />{messages.followShip}
		</Button>
	{/if}
	<section class="list" aria-label={messages.notesBy(name)} aria-busy={notes.loading}>
		<span class="sk-eyebrow" aria-hidden="true">{messages.notesBy(name)}</span>
		{#each notes.rows as row (row.id)}
			<Row
				mark="star"
				icon="place"
				title={row.title}
				sub={row.sub}
				end={row.end}
				onclick={() => onOpen(row.id)}
			/>
		{/each}
		{#if notes.error}
			<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{notes.error}</p>
			<div><Button variant="quiet" onclick={onRetry}>{messages.tryAgain}</Button></div>
		{:else if notes.rows.length === 0 && notes.loading}
			<p class="sk-quiet flat">{messages.findingNotes}</p>
		{:else if notes.rows.length === 0}
			<Empty text={messages.noNotesYet} />
		{:else if more}
			<div>
				<Button variant="quiet" aria-busy={loadingMore} onclick={() => !loadingMore && onMore()}>
					{messages.moreNotes}
				</Button>
			</div>
		{/if}
	</section>
</Panel>

<style>
	.centre {
		align-self: center;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.list > .sk-eyebrow {
		margin-bottom: var(--space-2);
	}
	.flat {
		margin: 0;
	}
</style>
