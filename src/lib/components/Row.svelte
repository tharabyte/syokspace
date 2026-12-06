<script lang="ts">
	// One row of a list: a mark (or a person), a title, a quiet line under it, and something at the end.
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/components/types.ts';

	let {
		mark = 'star',
		icon = 'place',
		person,
		title,
		sub,
		end,
		role,
		go = false,
		selected,
		onclick
	}: {
		/** What the row is, by colour: a place (gold), a link (cyan), a reply (blue), a station (ice), a letter (lavender). */
		mark?: 'star' | 'link' | 'reply' | 'station' | 'letter';
		icon?: IconName;
		/** A person: their letter in their colour, in place of a mark; `me` rings it. */
		person?: { name: string; hue: number; me?: boolean };
		title: string;
		sub?: string;
		/** A short word at the end: "1w". */
		end?: string;
		/** A place in a station, as a chip at the end: "Keeps it". */
		role?: string;
		/** It opens another list: a chevron at the end. */
		go?: boolean;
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
	{#if person}
		<Avatar name={person.name} hue={person.hue} me={person.me} />
	{:else}
		<span class={['sk-row__mark', `sk-row__mark--${mark}`]}><Icon name={icon} size={16} /></span>
	{/if}
	<span class="sk-row__main">
		<span class="sk-row__title">{title}</span>
		{#if sub}<span class="sk-row__sub">{sub}</span>{/if}
	</span>
	{#if end || role || go || selected}
		<span class="sk-row__end">
			{#if role}<span class="sk-role">{role}</span>{/if}{#if end}{end}{/if}{#if go}<Icon
					name="next"
					size={16}
				/>{/if}{#if selected}<Icon name="check" size={16} />{/if}
		</span>
	{/if}
</button>
