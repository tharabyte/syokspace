<script lang="ts">
	// A segmented control that switches what a panel shows: one tab stop; the arrow keys, Home and End move.
	type Item = { value: string; label: string };

	let {
		label,
		items,
		value,
		panelId,
		onChange
	}: {
		/** Names the tab list. */
		label: string;
		items: Item[];
		value: string;
		/** The id of the region the tabs switch. */
		panelId: string;
		onChange: (value: string) => void;
	} = $props();

	let list: HTMLElement;

	function keydown(e: KeyboardEvent) {
		const at = items.findIndex((item) => item.value === value);
		const last = items.length - 1;
		const index =
			e.key === 'ArrowRight'
				? (at + 1) % items.length
				: e.key === 'ArrowLeft'
					? (at - 1 + items.length) % items.length
					: e.key === 'Home'
						? 0
						: e.key === 'End'
							? last
							: -1;
		if (index === -1) return;
		e.preventDefault();
		onChange(items[index].value);
		(list.querySelectorAll('[role="tab"]')[index] as HTMLElement | undefined)?.focus();
	}
</script>

<div
	bind:this={list}
	class="sk-seg"
	role="tablist"
	aria-label={label}
	tabindex="-1"
	onkeydown={keydown}
>
	{#each items as item (item.value)}
		<button
			type="button"
			role="tab"
			class={['sk-seg__item', item.value === value && 'sk-seg__item--on']}
			aria-selected={item.value === value}
			aria-controls={panelId}
			tabindex={item.value === value ? 0 : -1}
			onclick={() => onChange(item.value)}
		>
			{item.label}
		</button>
	{/each}
</div>
