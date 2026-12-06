<script lang="ts">
	let {
		name,
		hue,
		size = 'md',
		me = false
	}: {
		/** Its first letter is shown; the name itself sits next to it, so the mark is not read aloud. */
		name: string;
		/** The person's colour, one of HUES. */
		hue: number;
		size?: 'sm' | 'md' | 'lg';
		/** Ringed in gold: it is you. */
		me?: boolean;
	} = $props();

	const letter = $derived(([...name.trim()][0] ?? '').toLocaleUpperCase());
</script>

<span
	class={['sk-avatar', size !== 'md' && `sk-avatar--${size}`, me && 'sk-avatar--me']}
	style="--h: {hue}"
	aria-hidden="true"
>
	{letter}
</span>
