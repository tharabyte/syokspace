<script lang="ts">
	// One row of a list: a mark, a title, a quiet line under it, and something at the end.
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/components/types.ts';

	let {
		mark,
		icon,
		title,
		sub,
		end,
		selected,
		onclick
	}: {
		/** What the row is, by colour: a place (gold), a link (cyan), a reply (blue). */
		mark: 'star' | 'link' | 'reply';
		icon: IconName;
		title: string;
		sub?: string;
		/** A short word at the end: "1w". */
		end?: string;
		/** For a pick: chosen (ticked), or not; leave it out for a row that just opens something. */
		selected?: boolean;
		onclick: () => void;
	} = $props();
</script>

<button
	type="button"
	class={['sk-row', selected && 'sk-row--active']}
	aria-pressed={selected}
	{onclick}
>
	<span class={['sk-row__mark', `sk-row__mark--${mark}`]}><Icon name={icon} size={16} /></span>
	<span class="sk-row__main">
		<span class="sk-row__title">{title}</span>
		{#if sub}<span class="sk-row__sub">{sub}</span>{/if}
	</span>
	{#if end || selected}
		<span class="sk-row__end">
			{#if end}{end}{/if}{#if selected}<Icon name="check" size={16} />{/if}
		</span>
	{/if}
</button>
