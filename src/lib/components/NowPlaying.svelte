<script lang="ts">
	// sk-playing: under the Music switch, the track playing and who made it, and Next.
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		title,
		author,
		onNext
	}: {
		title: string;
		author: string;
		onNext: () => void;
	} = $props();
</script>

<div class="sk-playing" role="group" aria-label={messages.nowPlaying}>
	<Icon name="music" size={14} />
	<span class="sk-playing__track"><b>{title}</b> · {author}</span>
	<Button variant="quiet" onclick={onNext}><Icon name="skip" size={14} />{messages.next}</Button>
</div>
