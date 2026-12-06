<script lang="ts">
	// Two to four fixed options as a segmented radio group (Public / Private).
	// With a quiet line under each option it is the described kind. One tab
	// stop; the arrow keys, Home and End move and pick.
	type Item = { value: string; label: string; sub?: string };

	let {
		label,
		items,
		value,
		onChange
	}: {
		/** Names the group: "Who can find it". */
		label: string;
		items: Item[];
		value: string;
		onChange: (value: string) => void;
	} = $props();

	let buttons: HTMLButtonElement[] = $state([]);
	const chosen = $derived(items.findIndex((item) => item.value === value));
	const stop = $derived(chosen === -1 ? 0 : chosen);
	const described = $derived(items.some((item) => item.sub));

	function keydown(e: KeyboardEvent, index: number) {
		const last = items.length - 1;
		const to =
			e.key === 'ArrowRight' || e.key === 'ArrowDown'
				? index === last
					? 0
					: index + 1
				: e.key === 'ArrowLeft' || e.key === 'ArrowUp'
					? index === 0
						? last
						: index - 1
					: e.key === 'Home'
						? 0
						: e.key === 'End'
							? last
							: -1;
		if (to === -1) return;
		e.preventDefault();
		onChange(items[to].value);
		buttons[to]?.focus();
	}
</script>

<div class={['sk-seg', described && 'sk-seg--described']} role="radiogroup" aria-label={label}>
	{#each items as item, i (item.value)}
		<button
			bind:this={buttons[i]}
			type="button"
			class={['sk-seg__item', i === chosen && 'sk-seg__item--on']}
			role="radio"
			aria-checked={i === chosen}
			tabindex={i === stop ? 0 : -1}
			onclick={() => onChange(item.value)}
			onkeydown={(e) => keydown(e, i)}
		>
			<span>{item.label}</span>
			{#if item.sub}<span class="sk-seg__sub">{item.sub}</span>{/if}
		</button>
	{/each}
</div>
