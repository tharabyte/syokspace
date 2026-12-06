<script lang="ts">
	// What a note links to: "Links to Altair", the target in bold.
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let { to }: { /** What it links to, in bold: "Altair", "Aina's note". */ to: string } = $props();

	// the target sits in bold inside one sentence, which stays whole for translation
	const MARK = '\u0000';
	const [before, after] = messages.linksTo(MARK).split(MARK);
</script>

<span class="sk-linkref">
	<Icon name="link" size={14} /><span>{before}<b>{to}</b>{after}</span>
</span>
