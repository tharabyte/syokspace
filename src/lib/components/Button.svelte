<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	type Props = Omit<HTMLButtonAttributes, 'class' | 'children'> & {
		variant?: 'primary' | 'ghost' | 'glass' | 'quiet' | 'danger' | 'quiet-danger';
		size?: 'md' | 'lg';
		block?: boolean;
		/** Layout helpers only (sk-tablet-up, sk-desktop-only), never a restyle. */
		class?: string;
		/**
		 * Why it cannot be pressed yet, in one quiet line right under it (sk-reason):
		 * the button stays focusable, aria-disabled and described by the line, and a press does nothing.
		 */
		reason?: string;
		children: Snippet;
	};

	let {
		variant = 'ghost',
		size = 'md',
		block = false,
		type = 'button',
		class: extra = '',
		reason,
		children,
		onclick,
		...rest
	}: Props = $props();

	const uid = $props.id();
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
	aria-disabled={reason ? 'true' : rest['aria-disabled']}
	aria-describedby={reason ? `${uid}-reason` : rest['aria-describedby']}
	onclick={reason ? undefined : onclick}
>
	{@render children()}
</button>
{#if reason}<p class="sk-reason" id="{uid}-reason">{reason}</p>{/if}
