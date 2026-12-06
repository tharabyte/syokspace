<script lang="ts">
	// A few things picked by their picture (a station model): a radio group,
	// three across, the chosen one gold. One tab stop; the arrow keys, Home and End move and pick.
	type Item = { value: string; name: string; src: string };

	let {
		label,
		items,
		value,
		onChange
	}: {
		/** Names the group: "Model". */
		label: string;
		items: Item[];
		value: string;
		onChange: (value: string) => void;
	} = $props();

	let buttons: HTMLButtonElement[] = $state([]);
	const chosen = $derived(items.findIndex((item) => item.value === value));
	const stop = $derived(chosen === -1 ? 0 : chosen);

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

<div class="sk-picks" role="radiogroup" aria-label={label}>
	{#each items as item, i (item.value)}
		<button
			bind:this={buttons[i]}
			type="button"
			class="sk-pick"
			role="radio"
			aria-checked={i === chosen}
			tabindex={i === stop ? 0 : -1}
			onclick={() => onChange(item.value)}
			onkeydown={(e) => keydown(e, i)}
		>
			<img class="sk-pick__img" src={item.src} alt="" />
			<span class="sk-pick__name">{item.name}</span>
		</button>
	{/each}
</div>
