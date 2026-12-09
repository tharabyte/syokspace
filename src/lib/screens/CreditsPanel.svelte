<script lang="ts">
	// 9.7 Credits: the data, models, music, type and icons syokspace is made
	// from (src/lib/credits.ts, a copy of docs/credits). For guests too.
	import Credit from '#lib/components/Credit.svelte';
	import SettingsGroup from '#lib/components/SettingsGroup.svelte';
	import { CREDITS, creditParts, licenceHref } from '#lib/credits.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import SettingsStep from './SettingsStep.svelte';

	let { onBack }: { onBack: () => void } = $props();

	const groups = [
		{ title: messages.theSky, items: CREDITS.sky },
		{ title: messages.ships, items: CREDITS.ships },
		{ title: messages.stations, items: CREDITS.stations },
		{ title: messages.music, items: CREDITS.music },
		{ title: messages.typeAndIcons, items: CREDITS.type }
	];
</script>

<SettingsStep title={messages.credits} {onBack}>
	<p class="sk-muted flat">{messages.creditsIntro}</p>
	{#each groups as group (group.title)}
		<SettingsGroup title={group.title}>
			{#each group.items as item (item.what)}
				<Credit
					what={item.what}
					by={creditParts(item)}
					licence={item.licence}
					licenceHref={licenceHref(item.licence)}
					changed={item.changed}
				/>
			{/each}
		</SettingsGroup>
	{/each}
</SettingsStep>

<style>
	.flat {
		margin: 0;
	}
</style>
