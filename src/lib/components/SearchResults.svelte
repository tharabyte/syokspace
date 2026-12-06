<script lang="ts">
	// What a search found, as a listbox in groups (Places, People), and beside
	// it a status line that says what was found, or that nothing was. The field
	// keeps focus: it points at the active option, and a click picks one.
	import Avatar from '#lib/components/Avatar.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/components/types.ts';

	type Option = {
		id: string;
		title: string;
		sub?: string;
		/** A short word at the end: "31 notes". */
		end?: string;
		/** A place: its mark, in gold. */
		icon?: IconName;
		/** A person: their letter in their colour, in place of a mark. */
		person?: { name: string; hue: number };
	};

	let {
		id,
		label,
		groups,
		activeId,
		status,
		empty,
		float = true,
		onPick
	}: {
		/** The listbox's id; each option's is `${id}-${option.id}`. */
		id: string;
		label: string;
		/** Groups with no options are left out. */
		groups: { label: string; options: Option[] }[];
		/** The element id of the active option. */
		activeId?: string;
		/** What was found, for screen readers: "2 places, and people by that name". */
		status?: string;
		/** Shown (and said) when there are no options. */
		empty?: string;
		/** Under the field (tablet and up); flat inside a sheet on phone. */
		float?: boolean;
		onPick: (id: string) => void;
	} = $props();

	const uid = $props.id();
	const shown = $derived(groups.filter((g) => g.options.length > 0));
	const nothing = $derived(shown.length === 0 && !!empty);
</script>

<div class={['sk-results', float ? 'sk-results--float' : 'sk-results--flat']}>
	<div {id} class="list" role="listbox" aria-label={label}>
		{#each shown as group, g (group.label)}
			<div class="list" role="group" aria-labelledby="{uid}-g{g}">
				<div id="{uid}-g{g}" class="sk-results__group sk-eyebrow">{group.label}</div>
				{#each group.options as option (option.id)}
					{@const optionId = `${id}-${option.id}`}
					<!-- focus stays in the field (aria-activedescendant); the arrow keys there move -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<div
						id={optionId}
						class={['sk-row', optionId === activeId && 'sk-row--active']}
						role="option"
						tabindex="-1"
						aria-selected={optionId === activeId}
						onmousedown={(e) => e.preventDefault()}
						onclick={() => onPick(option.id)}
					>
						{#if option.person}
							<Avatar name={option.person.name} hue={option.person.hue} />
						{:else}
							<span class="sk-row__mark sk-row__mark--star">
								<Icon name={option.icon ?? 'place'} size={16} />
							</span>
						{/if}
						<span class="sk-row__main">
							<span class="sk-row__title">{option.title}</span>
							{#if option.sub}<span class="sk-row__sub">{option.sub}</span>{/if}
						</span>
						{#if option.end}<span class="sk-row__end">{option.end}</span>{/if}
					</div>
				{/each}
			</div>
		{/each}
	</div>
	<div role="status" class={[!nothing && 'unseen']}>
		{#if nothing && empty}
			<Empty icon="search" text={empty} />
		{:else if shown.length > 0 && status}
			{status}
		{/if}
	</div>
</div>

<style>
	/* the listbox and each group stack their rows as the results do */
	.list {
		display: flex;
		flex-direction: column;
		gap: inherit;
	}
	/* said, not shown */
	.unseen {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
