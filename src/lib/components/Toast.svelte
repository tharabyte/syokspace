<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let {
		text,
		action,
		onAction
	}: {
		text: string;
		/** One action at most ("Undo", "Stop"). */
		action?: string;
		onAction?: () => void;
	} = $props();
</script>

<div class="sk-toast" role="status">
	<Icon name="spark" size={14} />
	<span>{text}</span>
	{#if action}
		<button type="button" class="sk-toast__action" onclick={() => onAction?.()}>{action}</button>
	{/if}
</div>
