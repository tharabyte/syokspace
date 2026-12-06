<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let {
		text,
		variant = 'plain',
		action,
		onAction
	}: {
		/** One line, or one line with a part in bold where it sits in the sentence. */
		text: string | { before: string; strong: string; after: string };
		/** link: a link you are carrying, in the links' colour. */
		variant?: 'plain' | 'link';
		/** One action at most ("Undo", "Stop"). */
		action?: string;
		onAction?: () => void;
	} = $props();
</script>

<div class={['sk-toast', variant === 'link' && 'sk-toast--link']} role="status">
	<Icon name={variant === 'link' ? 'link' : 'spark'} size={14} />
	{#if typeof text === 'string'}
		<span>{text}</span>
	{:else}
		<span>{text.before}<b>{text.strong}</b>{text.after}</span>
	{/if}
	{#if action}
		<button type="button" class="sk-toast__action" onclick={() => onAction?.()}>{action}</button>
	{/if}
</div>
