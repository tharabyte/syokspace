<script lang="ts">
	// 5.2 You: who you are; Updates (replies and links to your notes, new
	// notes at places you watch) and Your notes; Settings (Music); Sign out.
	// Show my path waits for an answer on what it shares (canvas note).
	import Avatar from '#lib/components/Avatar.svelte';
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import type { IconName } from '#lib/components/types.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import type { Loading, YouTab } from './types.ts';

	type RowModel = { id: string; title: string; sub: string; end: string };
	type UpdateRow = RowModel & { kind: 'reply' | 'link' | 'note' };

	let {
		name,
		handle,
		hue,
		tab,
		updates,
		notes,
		moreNotes = false,
		loadingMore = false,
		music,
		signingOut = false,
		error,
		onTab,
		onOpenUpdate,
		onOpenNote,
		onMoreNotes,
		onRetry,
		onMusic,
		onClose,
		onSignOut
	}: {
		name: string;
		/** Stored without the @. */
		handle: string;
		hue: number;
		tab: YouTab;
		updates: Loading & { rows: UpdateRow[] };
		notes: Loading & { rows: RowModel[] };
		/** More of your notes to load. */
		moreNotes?: boolean;
		loadingMore?: boolean;
		music: boolean;
		signingOut?: boolean;
		/** Signing out did not finish, in words. */
		error?: string;
		onTab: (tab: YouTab) => void;
		onOpenUpdate: (id: string) => void;
		onOpenNote: (id: string) => void;
		onMoreNotes: () => void;
		/** Read the shown tab again after it failed. */
		onRetry: () => void;
		onMusic: (on: boolean) => void;
		onClose: () => void;
		onSignOut: () => void;
	} = $props();

	const uid = $props.id();
	const panelId = `${uid}-list`;
	const shown = $derived(tab === 'updates' ? updates : notes);

	const marks: Record<UpdateRow['kind'], { mark: 'star' | 'link' | 'reply'; icon: IconName }> = {
		reply: { mark: 'reply', icon: 'reply' },
		link: { mark: 'link', icon: 'link' },
		note: { mark: 'star', icon: 'spark' }
	};
</script>

<Panel label={messages.you} size="tall" {onClose}>
	{#snippet head()}
		<Avatar {name} {hue} size="lg" me />
		<div class="sk-panel__titles centre">
			<h2 class="sk-name">{name}</h2>
			<span class="sk-quiet">@{handle}</span>
		</div>
	{/snippet}
	<Tabs
		label={messages.whatsForYou}
		items={[
			{ value: 'updates', label: messages.updates },
			{ value: 'notes', label: messages.yourNotes }
		]}
		value={tab}
		{panelId}
		onChange={(value) => onTab(value as YouTab)}
	/>
	<div
		class="list"
		id={panelId}
		role="tabpanel"
		aria-label={tab === 'updates' ? messages.updates : messages.yourNotes}
		aria-busy={shown.loading}
	>
		{#if tab === 'updates'}
			{#each updates.rows as row (row.id)}
				<Row
					{...marks[row.kind]}
					title={row.title}
					sub={row.sub}
					end={row.end}
					onclick={() => onOpenUpdate(row.id)}
				/>
			{/each}
		{:else}
			{#each notes.rows as row (row.id)}
				<Row
					mark="star"
					icon="place"
					title={row.title}
					sub={row.sub}
					end={row.end}
					onclick={() => onOpenNote(row.id)}
				/>
			{/each}
		{/if}
		{#if shown.error}
			<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{shown.error}</p>
			<div><Button variant="quiet" onclick={onRetry}>{messages.tryAgain}</Button></div>
		{:else if shown.rows.length === 0 && shown.loading}
			<p class="sk-quiet flat">
				{tab === 'updates' ? messages.findingUpdates : messages.findingNotes}
			</p>
		{:else if shown.rows.length === 0}
			{#if tab === 'updates'}
				<Empty icon="bell" text={messages.nothingNewYet} sub={messages.nothingNewYetBody} />
			{:else}
				<Empty text={messages.noNotesYet} />
			{/if}
		{:else if tab === 'notes' && moreNotes}
			<div>
				<Button
					variant="quiet"
					aria-busy={loadingMore}
					onclick={() => !loadingMore && onMoreNotes()}
				>
					{messages.moreNotes}
				</Button>
			</div>
		{/if}
	</div>
	<hr class="sk-divider" />
	<span class="sk-eyebrow">{messages.settings}</span>
	<Toggle label={messages.music} hint={messages.musicHint} on={music} onChange={onMusic} />
	{#if error}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
	{/if}
	<div class="start">
		<Button
			variant="quiet"
			aria-disabled={signingOut}
			aria-busy={signingOut}
			onclick={() => !signingOut && onSignOut()}
		>
			{messages.signOut}
		</Button>
	</div>
</Panel>

<style>
	.centre {
		align-self: center;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.flat {
		margin: 0;
	}
	/* the quiet button's words line up with the text above it */
	.start {
		align-self: flex-start;
		margin-left: calc(var(--space-3) * -1);
	}
</style>
