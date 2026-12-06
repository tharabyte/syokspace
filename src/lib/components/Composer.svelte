<script lang="ts">
	// Where a note is written: the words, the rule under them and what is left.
	import type { Snippet } from 'svelte';

	let {
		label,
		value = $bindable(''),
		hint,
		count,
		near = false,
		children
	}: {
		/** Names the text area: "Your note". */
		label: string;
		value?: string;
		/** The rule: "One photo, up to 10 MB". */
		hint: string;
		/** "186 left". */
		count: string;
		/** Close to the limit, or past it: the count turns gold. */
		near?: boolean;
		/** What goes on the note with the words: its link, its photo, what is wrong. */
		children?: Snippet;
	} = $props();
</script>

<div class="sk-composer">
	<textarea class="sk-composer__area" aria-label={label} bind:value></textarea>
	<div class="sk-composer__bar">
		<span class="sk-field__hint">{hint}</span>
		<span class={['sk-composer__count', near && 'sk-composer__count--near']}>
			{count}
		</span>
	</div>
	{@render children?.()}
</div>
