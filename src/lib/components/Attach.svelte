<script lang="ts">
	// A photo picked for a note, before it is posted.
	import IconButton from '#lib/components/IconButton.svelte';

	let {
		thumb,
		name,
		size,
		error = false,
		removeLabel,
		onRemove
	}: {
		/** A preview address; empty when this browser cannot show the file. */
		thumb: string;
		name: string;
		/** "2.1 MB". */
		size: string;
		/** It cannot go on the note: tinted danger, the size in danger. */
		error?: boolean;
		removeLabel: string;
		onRemove: () => void;
	} = $props();

	// a file this browser cannot draw (heic in Chromium) shows an empty thumbnail, not a broken one
	let broken = $state(false);
</script>

<div class={['sk-attach', error && 'sk-attach--error']}>
	{#if thumb && !broken}
		<img class="sk-attach__thumb" src={thumb} alt="" onerror={() => (broken = true)} />
	{:else}
		<span class="sk-attach__thumb"></span>
	{/if}
	<span class="sk-attach__main">
		<span class="sk-attach__name">{name}</span>
		<span class="sk-attach__size">{size}</span>
	</span>
	<IconButton icon="close" label={removeLabel} onclick={onRemove} />
</div>
