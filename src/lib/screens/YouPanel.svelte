<script lang="ts">
	// 5.2 You: who you are; Updates (replies and links to your notes, new
	// notes at places you watch, invitations, letters), Your notes and
	// Stations (6.4: invitations, your stations, Letters, Found a station);
	// Settings (Music); Sign out. Show my path waits for an answer on what it
	// shares (canvas note).
	import Avatar from '#lib/components/Avatar.svelte';
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Faces from '#lib/components/Faces.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import type { IconName } from '#lib/components/types.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import type { InvitationModel, Loading, StationRowModel, YouTab } from './types.ts';

	type RowModel = { id: string; title: string; sub: string; end: string };
	type UpdateRow = RowModel & { kind: 'reply' | 'link' | 'note' | 'invite' | 'letter' };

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
		stations,
		found,
		signingOut = false,
		error,
		onTab,
		onOpenUpdate,
		onOpenNote,
		onMoreNotes,
		onRetry,
		onMusic,
		onAccept,
		onDecline,
		onOpenStation,
		onLetters,
		onFound,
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
		stations: Loading & { invitations: InvitationModel[]; rows: StationRowModel[] };
		/** Under Found a station: where it would sit, or why it cannot. */
		found: { line: string; disabled: boolean };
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
		onAccept: (stationId: string) => void;
		onDecline: (stationId: string) => void;
		/** Flies to one of your stations and opens it. */
		onOpenStation: (stationId: string) => void;
		onLetters: () => void;
		onFound: () => void;
		onClose: () => void;
		onSignOut: () => void;
	} = $props();

	const uid = $props.id();
	const panelId = `${uid}-list`;
	const shown = $derived(
		tab === 'updates'
			? updates
			: tab === 'notes'
				? notes
				: { ...stations, rows: [...stations.invitations, ...stations.rows] }
	);
	const tabName = $derived(
		tab === 'updates' ? messages.updates : tab === 'notes' ? messages.yourNotes : messages.stations
	);

	const marks: Record<
		UpdateRow['kind'],
		{ mark: 'star' | 'link' | 'reply' | 'station' | 'letter'; icon: IconName }
	> = {
		reply: { mark: 'reply', icon: 'reply' },
		link: { mark: 'link', icon: 'link' },
		note: { mark: 'star', icon: 'spark' },
		invite: { mark: 'station', icon: 'station' },
		letter: { mark: 'letter', icon: 'letter' }
	};
</script>

{#snippet invitation(invite: InvitationModel)}
	{@const [before, after] = messages.invitedYou('\u0000').split('\u0000')}
	<div class="sk-station" role="group" aria-label={messages.invitation}>
		<div class="line">
			<Avatar name={invite.from} hue={invite.fromHue} size="sm" />
			<span class="sk-muted">{before}<b>{invite.from}</b>{after}</span>
		</div>
		<div class="sk-station__head">
			<span class="sk-station__mark"><Icon name="station" size={20} /></span>
			<div class="grow">
				<b>{invite.name}</b>
				<div class="sk-quiet">{invite.sub}</div>
			</div>
		</div>
		{#if invite.faces.length > 0}
			<div class="line"><Faces label={messages.peopleIn(invite.name)} people={invite.faces} /></div>
		{/if}
		<div class="line">
			<span class="grow">
				<Button
					variant="primary"
					block
					aria-disabled={invite.busy}
					aria-busy={invite.busy}
					onclick={() => !invite.busy && onAccept(invite.id)}
				>
					{messages.accept}
				</Button>
			</span>
			<Button
				variant="quiet"
				aria-disabled={invite.busy}
				onclick={() => !invite.busy && onDecline(invite.id)}
			>
				{messages.decline}
			</Button>
		</div>
	</div>
{/snippet}

{#snippet foundFoot()}
	<div class="found">
		<Button
			aria-disabled={found.disabled}
			aria-describedby="{uid}-found"
			onclick={() => !found.disabled && onFound()}
		>
			<Icon name="plus" size={16} />{messages.foundAStation}
		</Button>
		<span class="sk-quiet" id="{uid}-found">{found.line}</span>
	</div>
{/snippet}

<Panel label={messages.you} size="tall" {onClose} foot={tab === 'stations' ? foundFoot : undefined}>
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
			{ value: 'notes', label: messages.yourNotes },
			{ value: 'stations', label: messages.stations }
		]}
		value={tab}
		{panelId}
		onChange={(value) => onTab(value as YouTab)}
	/>
	<div class="list" id={panelId} role="tabpanel" aria-label={tabName} aria-busy={shown.loading}>
		{#if tab === 'stations'}
			{#each stations.invitations as invite (invite.id)}
				{@render invitation(invite)}
			{/each}
			{#if stations.rows.length > 0}
				<section class="list" aria-label={messages.yourStations}>
					<span class="sk-eyebrow" aria-hidden="true">{messages.yourStations}</span>
					{#each stations.rows as row (row.id)}
						<Row
							mark="station"
							icon="station"
							title={row.name}
							sub={row.sub}
							role={row.keeps ? messages.keepsIt : undefined}
							onclick={() => onOpenStation(row.id)}
						/>
					{/each}
				</section>
			{/if}
		{:else if tab === 'updates'}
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
				{tab === 'updates'
					? messages.findingUpdates
					: tab === 'notes'
						? messages.findingNotes
						: messages.findingStations}
			</p>
		{:else if shown.rows.length === 0}
			{#if tab === 'stations'}
				<Empty icon="station" text={messages.noStationsYet} sub={messages.noStationsYetBody} />
			{:else if tab === 'updates'}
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
		{#if tab === 'stations'}
			<Row
				mark="letter"
				icon="letter"
				title={messages.letters}
				sub={messages.lettersSub}
				go
				onclick={onLetters}
			/>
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
	.line {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	/* Found a station and the line under it, stacked in the foot */
	.found {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-1);
		text-align: center;
	}
	/* the quiet button's words line up with the text above it */
	.start {
		align-self: flex-start;
		margin-left: calc(var(--space-3) * -1);
	}
</style>
