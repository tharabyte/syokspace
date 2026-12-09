<script lang="ts">
	// 4.2 Notes: the newest notes anywhere, the notes near the ship, and yours.
	// Each card says where its note is; its words open it at its place.
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NoteCard from '#lib/components/NoteCard.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { CardModel, Loading } from './types.ts';

	type Tab = 'recent' | 'near' | 'yours';

	let {
		tab,
		list,
		more = false,
		loadingMore = false,
		noneMore = false,
		guest = false,
		nearLy,
		onTab,
		onMore,
		onRetry,
		onClose,
		onOpen,
		onReply,
		onLink,
		onNoteMore,
		onOpenLink,
		onSomewhere,
		onSignIn
	}: {
		tab: Tab;
		/** What the tab shows. */
		list: Loading & { cards: CardModel[] };
		/** More notes are there to read. */
		more?: boolean;
		loadingMore?: boolean;
		/** The last More on Near you found nothing near. */
		noneMore?: boolean;
		/** A guest is flying: Yours asks them to sign in. */
		guest?: boolean;
		/** How near Near you means, light years. */
		nearLy: number;
		onTab: (tab: Tab) => void;
		onMore: () => void;
		onRetry: () => void;
		onClose: () => void;
		onOpen: (id: string) => void;
		onReply: (id: string) => void;
		onLink: (id: string) => void;
		/** More on a note of yours: asks to delete it. */
		onNoteMore?: (id: string) => void;
		onOpenLink: (id: string, index: number) => void;
		onSomewhere: () => void;
		onSignIn: () => void;
	} = $props();

	const uid = $props.id();
	const panelId = `${uid}-notes`;
	const items = [
		{ value: 'recent', label: messages.recent },
		{ value: 'near', label: messages.nearYou },
		{ value: 'yours', label: messages.yours }
	];
	const tabName = $derived(items.find((i) => i.value === tab)?.label ?? '');
</script>

<Panel label={messages.notes} size="tall" {onClose}>
	{#snippet head()}
		<div class="sk-panel__titles"><h2 class="sk-h2">{messages.notes}</h2></div>
	{/snippet}
	<Tabs
		label={messages.whichNotes}
		{items}
		value={tab}
		{panelId}
		onChange={(value) => onTab(value as Tab)}
	/>
	<div class="list" id={panelId} role="tabpanel" aria-label={tabName} aria-busy={list.loading}>
		{#if tab === 'yours' && guest}
			<Empty icon="user" text={messages.signInToSeeYourNotes} />
			<div class="centre"><Button onclick={onSignIn}>{messages.signIn}</Button></div>
		{:else}
			{#each list.cards as card (card.id)}
				<NoteCard
					{...card}
					onOpen={() => onOpen(card.id)}
					onReply={() => onReply(card.id)}
					onLink={() => onLink(card.id)}
					onMore={onNoteMore && card.mine ? () => onNoteMore(card.id) : undefined}
					onOpenLink={(i: number) => onOpenLink(card.id, i)}
				/>
			{/each}
			{#if list.error}
				<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{list.error}</p>
				<div><Button variant="quiet" onclick={onRetry}>{messages.tryAgain}</Button></div>
			{:else if list.cards.length === 0 && list.loading}
				<p class="sk-quiet flat">{messages.findingNotes}</p>
			{:else if list.cards.length === 0}
				{#if tab === 'near'}
					<Empty icon="ship" text={messages.noNotesNear(nearLy)} />
					<div class="centre">
						<Button onclick={onSomewhere}>
							<span class="gold"><Icon name="spark" size={14} /></span>{messages.takeMeSomewhere}
						</Button>
					</div>
				{:else if tab === 'yours'}
					<Empty icon="pen" text={messages.notesYouWriteShowHere} />
				{:else}
					<Empty text={messages.noNotesYet} sub={messages.noNotesYetBody} />
				{/if}
			{:else if tab === 'near' && noneMore && !loadingMore}
				<p class="sk-quiet flat" role="status">{messages.noMoreNear}</p>
			{/if}
			{#if more && !list.error && !list.loading}
				<div>
					<Button variant="quiet" aria-busy={loadingMore} onclick={() => !loadingMore && onMore()}>
						{messages.moreNotes}
					</Button>
				</div>
			{/if}
		{/if}
	</div>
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
	.centre {
		display: flex;
		justify-content: center;
	}
	.gold {
		display: inline-flex;
		color: var(--gold);
	}
</style>
