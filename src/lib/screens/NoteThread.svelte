<script lang="ts">
	// 3.3 A note and its replies, oldest first, and the notes that link to it.
	// 3.10 A removed note: titled by its place, its replies, and replying closed.
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NoteCard from '#lib/components/NoteCard.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import ReplyItem from '#lib/components/ReplyItem.svelte';
	import Row from '#lib/components/Row.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { CardModel, RowModel } from './types.ts';

	type ReplyModel = {
		id: string;
		who: string;
		hue: number;
		mine: boolean;
		when: string;
		text: string;
	};

	let {
		placeName,
		card,
		replies,
		moreReplies = false,
		linkedFrom,
		loading = false,
		error = null,
		text = $bindable(''),
		sending = false,
		sendError = null,
		onBack,
		onLink,
		onOpenLink,
		onMoreReplies,
		onOpenLinked,
		onSend,
		onMore
	}: {
		/** Where the note was left: "Vega". */
		placeName: string;
		/** The note; null while it loads or when it is gone. */
		card: CardModel | null;
		replies: ReplyModel[];
		moreReplies?: boolean;
		linkedFrom: RowModel[];
		loading?: boolean;
		error?: string | null;
		/** The reply being written. */
		text?: string;
		sending?: boolean;
		sendError?: string | null;
		onBack: () => void;
		onLink: () => void;
		onOpenLink: (index: number) => void;
		onMoreReplies: () => void;
		onOpenLinked: (id: string) => void;
		onSend: () => void;
		/** More on your own note: asks to delete it. */
		onMore?: () => void;
	} = $props();

	const removed = $derived(!!card?.removed);

	const replyLabel = $derived(!card || card.mine ? messages.addAReply : messages.replyTo(card.who));

	function send(e: SubmitEvent) {
		e.preventDefault();
		if (!sending) onSend();
	}
</script>

{#snippet replyFoot()}
	<form class="reply" novalidate onsubmit={send}>
		<input
			class="sk-field__input"
			type="text"
			enterkeyhint="send"
			aria-label={replyLabel}
			placeholder={replyLabel}
			aria-invalid={sendError ? 'true' : undefined}
			bind:value={text}
		/>
		<Button
			variant="primary"
			type="submit"
			aria-disabled={sending || !text.trim()}
			aria-busy={sending}
		>
			{messages.reply}
		</Button>
	</form>
{/snippet}

<Panel
	label={messages.aNoteOn(placeName)}
	size="tall"
	{onBack}
	closed={removed ? messages.repliesClosed : undefined}
	foot={removed ? undefined : replyFoot}
>
	{#snippet head()}
		<div class="sk-panel__titles">
			{#if removed}
				<h2 class="sk-h2">{messages.noteOn(placeName)}</h2>
			{:else}
				<span class="sk-eyebrow">{messages.noteOn(placeName)}</span>
				<h2 class="sk-h2">{card?.who ?? ''}</h2>
			{/if}
		</div>
	{/snippet}
	{#if error}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
	{/if}
	{#if card}
		<NoteCard {...card} {onLink} {onOpenLink} onMore={card.mine ? onMore : undefined} />
	{:else if loading}
		<p class="sk-quiet flat" aria-busy="true">{messages.loadingNotes}</p>
	{/if}
	{#if replies.length > 0}
		<div class="sk-replies">
			{#each replies as reply (reply.id)}
				<ReplyItem {...reply} />
			{/each}
		</div>
	{/if}
	{#if moreReplies}
		<div><Button variant="quiet" onclick={onMoreReplies}>{messages.moreReplies}</Button></div>
	{/if}
	{#if linkedFrom.length > 0}
		<div class="group">
			<span class="sk-eyebrow">{messages.linkedFrom}</span>
			{#each linkedFrom as row (row.id)}
				<Row {...row} onclick={() => onOpenLinked(row.id)} />
			{/each}
		</div>
	{/if}
	{#if sendError}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{sendError}</p>
	{/if}
</Panel>

<style>
	.flat {
		margin: 0;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.reply {
		display: flex;
		flex: 1;
		min-width: 0;
		gap: var(--space-2);
	}
</style>
