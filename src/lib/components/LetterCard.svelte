<script lang="ts">
	// A letter as a block in lavender: its seal (a lock until it is opened, an
	// open envelope after), who it is from or for, when it opens, and once
	// opened its words and photo.
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';

	let {
		seal,
		title,
		when,
		text,
		photo = null,
		children
	}: {
		/** sealed: not yet opened (a lock); opened: read (an open envelope). */
		seal: 'sealed' | 'opened';
		/** "From Siti", "A letter for you from Siti". */
		title: string;
		/** "Opens 1 Jan 2027", "Its day has come"; none when the title says it. */
		when?: string;
		/** Its words, once opened. */
		text?: string;
		photo?: { src: string; alt: string } | null;
		/** Its actions: Open it, Fly to, Write back. */
		children?: Snippet;
	} = $props();

	const uid = $props.id();
</script>

<article class="sk-letter" aria-labelledby="{uid}-title">
	<div class="sk-letter__head">
		<span class="sk-letter__seal">
			<Icon name={seal === 'opened' ? 'letterOpen' : 'lock'} size={16} />
		</span>
		<div>
			<b id="{uid}-title">{title}</b>
			{#if when}<div class="sk-letter__when">{when}</div>{/if}
		</div>
	</div>
	{#if text}<p class="sk-letter__text">{text}</p>{/if}
	{#if photo}<img class="sk-note__photo" src={photo.src} alt={photo.alt} />{/if}
	{@render children?.()}
</article>
