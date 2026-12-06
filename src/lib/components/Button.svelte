<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	type Props = Omit<HTMLButtonAttributes, 'class' | 'children'> & {
		variant?: 'primary' | 'ghost' | 'glass' | 'quiet' | 'danger' | 'quiet-danger';
		size?: 'md' | 'lg';
		block?: boolean;
		/** Layout helpers only (sk-tablet-up, sk-desktop-only), never a restyle. */
		class?: string;
		children: Snippet;
	};

	let {
		variant = 'ghost',
		size = 'md',
		block = false,
		type = 'button',
		class: extra = '',
		children,
		...rest
	}: Props = $props();
</script>

<button
	{type}
	class={[
		'sk-btn',
		`sk-btn--${variant}`,
		size === 'lg' && 'sk-btn--lg',
		block && 'sk-btn--block',
		extra
	]}
	{...rest}
>
	{@render children()}
</button>
