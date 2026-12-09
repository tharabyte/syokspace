<script lang="ts">
	// 6.6 Pick who keeps a station: its members (never you, never someone
	// still invited), searched by name or @handle. A pick asks first (6.7).
	import Empty from '#lib/components/Empty.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import SearchBox from '#lib/components/SearchBox.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	type Member = { id: string; name: string; handle: string; hue: number };

	let {
		station,
		members,
		query = $bindable(''),
		onBack,
		onPick
	}: {
		/** The station's name: "Rooftop watchers". */
		station: string;
		/** Whom it can go to, as the search narrows them. */
		members: Member[];
		query?: string;
		onBack: () => void;
		onPick: (id: string) => void;
	} = $props();
</script>

<Panel label={messages.handOverOf(station)} size="tall" {onBack}>
	{#snippet head()}
		<div class="sk-panel__titles">
			<span class="sk-eyebrow">{station}</span>
			<h2 class="sk-h2">{messages.handOver}</h2>
		</div>
	{/snippet}
	<p class="sk-muted flat">{messages.handOverIntro}</p>
	<SearchBox label={messages.searchMembers} bind:value={query} />
	{#if members.length === 0}
		<Empty icon="user" text={messages.nobodyByThatName} />
	{:else}
		<div class="rows" role="group" aria-label={messages.members}>
			{#each members as member (member.id)}
				<Row
					person={{ name: member.name, hue: member.hue }}
					title={member.name}
					sub={member.handle ? messages.handleOf(member.handle) : undefined}
					go
					onclick={() => onPick(member.id)}
				/>
			{/each}
		</div>
	{/if}
</Panel>

<style>
	.flat {
		margin: 0;
	}
	.rows {
		display: flex;
		flex-direction: column;
	}
</style>
