<script lang="ts">
	import { HUES } from '#lib/profile.ts';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		label,
		value = $bindable(),
		onChange
	}: {
		/** Said aloud for the group: "Your colour". */
		label: string;
		/** The chosen hue, one of HUES. */
		value?: number;
		onChange?: (hue: number) => void;
	} = $props();

	let buttons: HTMLButtonElement[] = $state([]);

	const chosen = $derived(HUES.findIndex((h) => h === value));
	/** The one tab stop: the chosen colour, or the first when none is. */
	const stop = $derived(chosen === -1 ? 0 : chosen);

	function pick(index: number, focus = false) {
		value = HUES[index];
		onChange?.(value);
		if (focus) buttons[index]?.focus();
	}

	function keydown(e: KeyboardEvent, index: number) {
		const last = HUES.length - 1;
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
		pick(to, true);
	}
</script>

<div class="sk-hues" role="radiogroup" aria-label={label}>
	{#each HUES as hue, i (hue)}
		<button
			bind:this={buttons[i]}
			type="button"
			class="sk-hue"
			role="radio"
			aria-checked={i === chosen}
			aria-label={messages.hueName(hue)}
			tabindex={i === stop ? 0 : -1}
			style="--h: {hue}"
			onclick={() => pick(i)}
			onkeydown={(e) => keydown(e, i)}
		></button>
	{/each}
</div>
