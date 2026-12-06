<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		onclick
	}: {
		/** Flies home in place of following the link; the link stays for a page with no script. */
		onclick?: () => void;
	} = $props();

	function click(e: MouseEvent) {
		if (!onclick || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		onclick();
	}
</script>

<a class="sk-brand" href={resolve('/')} aria-label={messages.brandHome} onclick={click}>
	<Icon name="spark" size={20} /><span class="sk-brand__word">{messages.brand}</span>
</a>
