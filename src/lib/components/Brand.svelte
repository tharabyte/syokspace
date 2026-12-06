<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';
</script>

<a class="sk-brand" href={resolve('/')} aria-label={messages.brandHome}>
	<Icon name="spark" size={20} /><span class="sk-brand__word">{messages.brand}</span>
</a>
