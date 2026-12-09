<script lang="ts">
	// 3.1 A place's notes and 3.8 Linked here: the notes left on a star or a
	// galaxy, newest first, and the notes elsewhere that link to it. Fly here
	// sits beside Write until you are there.
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import NoteCard from '#lib/components/NoteCard.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { CardModel, Loading } from './types.ts';

	type Tab = 'recent' | 'linked';

	let {
		name,
		eyebrow,
		line,
		tab,
		recent,
		linked,
		more = false,
		loadingMore = false,
		watched = false,
		onTab,
		onMore,
		onRetry,
		onClose,
		onWrite,
		onReply,
		onLink,
		onNoteMore,
		onOpenLink,
		onWatch,
		onFlyHere
	}: {
		name: string;
		/** "Star in Lyra". */
		eyebrow: string;
		/** "25 ly from the Sun · 12 notes". */
		line: string;
		tab: Tab;
		recent: Loading & { cards: CardModel[] };
		linked: Loading & { cards: CardModel[] };
		/** More notes are there to load. */
		more?: boolean;
		loadingMore?: boolean;
		/** You watch this place: the bell shows pressed. */
		watched?: boolean;
		onTab: (tab: Tab) => void;
		onMore: () => void;
		onRetry: () => void;
		onClose: () => void;
		onWrite: () => void;
		onReply: (id: string) => void;
		onLink: (id: string) => void;
		/** More on a note of yours: asks to delete it. */
		onNoteMore?: (id: string) => void;
		onOpenLink: (id: string, index: number) => void;
		/** Watch the place, or stop; left out, there is no bell. */
		onWatch?: () => void;
		/** Flies to it; left out once you are there, and there is no Fly here. */
		onFlyHere?: () => void;
	} = $props();

	const uid = $props.id();
	const panelId = `${uid}-notes`;
	const shown = $derived(tab === 'recent' ? recent : linked);
</script>

<Panel label={name} size="tall" {onClose}>
	{#snippet head()}
		<div class="sk-panel__titles">
			<span class="sk-eyebrow">{eyebrow}</span>
			<h2 class="sk-name">{name}</h2>
			{#if line}<span class="sk-quiet">{line}</span>{/if}
		</div>
	{/snippet}
	<Tabs
		label={messages.whichNotes}
		items={[
			{ value: 'recent', label: messages.recent },
			{ value: 'linked', label: messages.linkedHere }
		]}
		value={tab}
		{panelId}
		onChange={(value) => onTab(value as Tab)}
	/>
	<div
		class="list"
		id={panelId}
		role="tabpanel"
		aria-label={tab === 'recent' ? messages.recent : messages.linkedHere}
		aria-busy={shown.loading}
	>
		{#if shown.error}
			<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{shown.error}</p>
			<div><Button variant="quiet" onclick={onRetry}>{messages.tryAgain}</Button></div>
		{:else if shown.cards.length === 0 && shown.loading}
			<p class="sk-quiet flat">{messages.loadingNotes}</p>
		{:else if shown.cards.length === 0}
			{#if tab === 'recent'}
				<Empty text={messages.noNotesHere} sub={messages.noNotesHereBody} />
			{:else}
				<Empty icon="link" text={messages.nothingLinkedHere} />
			{/if}
		{/if}
		{#each shown.cards as card (card.id)}
			<NoteCard
				{...card}
				onReply={() => onReply(card.id)}
				onLink={() => onLink(card.id)}
				onMore={onNoteMore && card.mine ? () => onNoteMore(card.id) : undefined}
				onOpenLink={(i: number) => onOpenLink(card.id, i)}
			/>
		{/each}
		{#if tab === 'recent' && more}
			<div>
				<Button variant="quiet" aria-busy={loadingMore} onclick={() => !loadingMore && onMore()}>
					{messages.moreNotes}
				</Button>
			</div>
		{/if}
	</div>
	{#snippet foot()}
		<Button variant="primary" block onclick={onWrite}>
			<Icon name="pen" size={16} />{messages.writeANote}
		</Button>
		{#if onFlyHere}
			<Button aria-label={messages.flyHere} onclick={onFlyHere}>
				<Icon name="ship" size={16} /><span class="sk-tablet-up">{messages.flyHere}</span>
			</Button>
		{/if}
		{#if onWatch}
			<IconButton
				icon="bell"
				size={16}
				label={messages.watchPlace(name)}
				pressed={watched}
				onclick={onWatch}
			/>
		{/if}
	{/snippet}
</Panel>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.flat {
		margin: 0;
	}
</style>
