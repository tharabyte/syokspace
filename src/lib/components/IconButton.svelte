<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/components/types.ts';

	let {
		icon,
		label,
		variant = 'plain',
		on = false,
		dot = false,
		pressed,
		size = 18,
		class: extra = '',
		disabled = false,
		onclick
	}: {
		icon: IconName;
		/** Always said aloud: the button has no visible text. */
		label: string;
		variant?: 'plain' | 'glass';
		/** Its panel is open. */
		on?: boolean;
		/** Something new behind it: a dot, never a number. */
		dot?: boolean;
		/** A toggle (watch a place): pressed and lit while on; left out, not a toggle. */
		pressed?: boolean;
		size?: number;
		/** Layout helpers only (sk-tablet-up), never a restyle. */
		class?: string;
		disabled?: boolean;
		onclick: () => void;
	} = $props();
</script>

<button
	type="button"
	class={[
		'sk-iconbtn',
		variant === 'glass' && 'sk-iconbtn--glass',
		(on || pressed) && 'sk-iconbtn--on',
		extra
	]}
	aria-label={label}
	aria-pressed={pressed}
	{disabled}
	{onclick}
>
	<Icon name={icon} {size} />{#if dot}<span class="sk-iconbtn__dot"></span>{/if}
</button>
