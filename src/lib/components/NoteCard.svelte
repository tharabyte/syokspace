<script lang="ts">
	// One note: who, when, the words, its photo, what it links to, and Reply,
	// Link and More. A removed note (its writer deleted it after others
	// replied) shows only that it was removed, and its replies.
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		who = '',
		hue = 0,
		mine = false,
		meta = '',
		text = '',
		photo = null,
		links = [],
		replies = 0,
		arrived = false,
		removed = false,
		label = messages.removedNote,
		onReply,
		onLink,
		onMore,
		onOpenLink,
		onOpen
	}: {
		/** The writer's name, or "You". */
		who?: string;
		hue?: number;
		/** You wrote it: tinted, your mark ringed. */
		mine?: boolean;
		/** "@aina · 2h", "on Deneb · 2h". */
		meta?: string;
		text?: string;
		photo?: { src: string; alt: string } | null;
		/** What it links to, each as the chip says it in bold: "Altair", "Aina's note". */
		links?: string[];
		/** How many replies it has; shown on Reply when there are any. */
		replies?: number;
		/** It just arrived: a soft gold fill, which fades when this goes false. */
		arrived?: boolean;
		/**
		 * A removed note (sk-note--removed): no writer, time, words, photo or
		 * links, and no Link or More; Reply shows only with its count.
		 */
		removed?: boolean;
		/** A removed note's name: "Removed note", or "How it will show" as a preview. */
		label?: string;
		/** Reply is shown when given. */
		onReply?: () => void;
		/** Link is shown when given. */
		onLink?: () => void;
		/** More (the dots) is shown when given, last. */
		onMore?: () => void;
		onOpenLink?: (index: number) => void;
		/** Shown away from its place (the feed): the words open the note at its place. */
		onOpen?: () => void;
	} = $props();

	const lines = $derived(text.split('\n'));
	// the target sits in bold inside one sentence, which stays whole for translation
	const MARK = '\u0000';
	const [linkBefore, linkAfter] = messages.linksTo(MARK).split(MARK);
	const replyOn = $derived(!!onReply && (!removed || replies > 0));
	const linkOn = $derived(!!onLink && !removed);
	const moreOn = $derived(!!onMore && !removed);
</script>

{#snippet words()}
	{#each lines as line, i (i)}{#if i > 0}<br />{/if}{line}{/each}
{/snippet}

{#snippet actions()}
	{#if replyOn || linkOn || moreOn}
		<div class="sk-note__actions">
			{#if replyOn}
				<button
					type="button"
					class="sk-note__act sk-note__act--reply"
					aria-label={replies > 0 ? messages.replyCount(replies) : undefined}
					onclick={onReply}
				>
					<Icon name="reply" size={14} />{replies > 0 ? messages.count(replies) : messages.reply}
				</button>
			{/if}
			{#if linkOn}
				<button type="button" class="sk-note__act sk-note__act--link" onclick={onLink}>
					<Icon name="link" size={14} />{messages.link}
				</button>
			{/if}
			{#if moreOn}
				<button
					type="button"
					class="sk-note__act sk-note__more"
					aria-label={messages.more}
					onclick={onMore}
				>
					<Icon name="more" size={16} />
				</button>
			{/if}
		</div>
	{/if}
{/snippet}

{#if removed}
	<article class="sk-note sk-note--removed" aria-label={label}>
		<p class="sk-note__text">
			{#if onOpen}
				<button type="button" class="open" onclick={onOpen}>{messages.noteRemoved}</button>
			{:else}
				{messages.noteRemoved}
			{/if}
		</p>
		{@render actions()}
	</article>
{:else}
	<article class={['sk-note', mine && 'sk-note--mine', arrived && 'sk-note--arrived']}>
		<div class="sk-note__head">
			<Avatar name={who} {hue} me={mine} />
			<span class="sk-note__who">{who}</span>
			<span class="sk-note__meta">{meta}</span>
		</div>
		<p class="sk-note__text">
			{#if onOpen}
				<button type="button" class="open" onclick={onOpen}>{@render words()}</button>
			{:else}
				{@render words()}
			{/if}
		</p>
		{#if photo}
			<img class="sk-note__photo" src={photo.src} alt={photo.alt} loading="lazy" />
		{/if}
		{#each links as target, i (i)}
			<div>
				<button type="button" class="sk-linkref" onclick={() => onOpenLink?.(i)}>
					<Icon name="link" size={14} /><span>{linkBefore}<b>{target}</b>{linkAfter}</span>
				</button>
			</div>
		{/each}
		{@render actions()}
	</article>
{/if}

<style>
	/* the words stay words; the whole of them opens the note */
	.open {
		display: block;
		width: 100%;
		text-align: left;
		border-radius: var(--radius-sm);
	}
</style>
