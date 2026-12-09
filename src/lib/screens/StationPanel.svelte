<script lang="ts">
	// 6.1 A station, 6.3 its people, 7.3 and 7.4 a letter at its station. Its
	// board is the notes at its place, read like any place's; its people are
	// shown as a few faces, never counted. Invite is for its founder, Write in
	// this station for its people, Leave station for a member, Fly here for
	// anyone away from it. Share comes in M7.
	import { tick } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Faces from '#lib/components/Faces.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LetterCard from '#lib/components/LetterCard.svelte';
	import NoteCard from '#lib/components/NoteCard.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import Select from '#lib/components/Select.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { CardModel, LetterModel, Loading, PersonModel } from './types.ts';

	type Tab = 'notes' | 'people';
	type Option = { id: string; title: string; sub?: string; person?: { name: string; hue: number } };
	/**
	 * A letter for you at this station: `ready` once its day has come; `here`
	 * once you are beside the station, where alone it opens.
	 */
	type HereLetter = LetterModel & {
		ready: boolean;
		here: boolean;
		opening: boolean;
		error: string | null;
	};

	let {
		name,
		eyebrow,
		faces,
		youKeepIt = false,
		tab,
		letters,
		board,
		more = false,
		loadingMore = false,
		people,
		invite = null,
		canWrite,
		canLeave,
		onTab,
		onInviteQuery,
		onInvitePick,
		onOpenLetter,
		onWriteBack,
		onMore,
		onRetry,
		onClose,
		onWrite,
		onReply,
		onLink,
		onNoteMore,
		onOpenLink,
		onOpenPerson,
		onLeave,
		onHandOver,
		onFlyHere
	}: {
		name: string;
		/** "Station beside Vega". */
		eyebrow: string;
		faces: { name: string; hue: number }[];
		/** You founded it. */
		youKeepIt?: boolean;
		tab: Tab;
		letters: HereLetter[];
		board: Loading & { cards: CardModel[] };
		more?: boolean;
		loadingMore?: boolean;
		people: Loading & { rows: PersonModel[] };
		/** The invite picker, for its founder; null for anyone else. */
		invite?: { options: Option[]; error: string | null; busy: boolean } | null;
		/** You are one of its people: Write in this station shows. */
		canWrite: boolean;
		/** You are a member, not its founder: Leave station shows. */
		canLeave: boolean;
		onTab: (tab: Tab) => void;
		onInviteQuery: (query: string) => void;
		onInvitePick: (userId: string) => void;
		onOpenLetter: (id: string) => void;
		onWriteBack: (id: string) => void;
		onMore: () => void;
		onRetry: () => void;
		onClose: () => void;
		onWrite: () => void;
		onReply: (id: string) => void;
		onLink: (id: string) => void;
		/** More on a note of yours: asks to delete it. */
		onNoteMore?: (id: string) => void;
		onOpenLink: (id: string, index: number) => void;
		onOpenPerson: (userId: string) => void;
		onLeave: () => void;
		/** Its keeper, with another member in it: Hand over this station shows at the foot of People. */
		onHandOver?: () => void;
		/** Flies to it; left out once you are there, and there is no Fly here. */
		onFlyHere?: () => void;
	} = $props();

	const uid = $props.id();
	const panelId = `${uid}-tab`;
	let picker: HTMLElement | undefined = $state();
	/** Open it shows: it is the one primary, and Write steps back. */
	const opening = $derived(letters.some((l) => l.seal !== 'opened' && l.ready && l.here));
	/** The board waits for its people too, so no name shows as a stranger's first. */
	const boardLoading = $derived(board.loading || people.loading);

	/** Invite: People, with the picker ready. */
	async function inviteNow() {
		onTab('people');
		await tick();
		picker?.querySelector<HTMLElement>('.sk-select__button')?.focus();
	}
</script>

{#snippet foot()}
	{#if canWrite}
		<Button variant={opening ? 'ghost' : 'primary'} block onclick={onWrite}>
			<Icon name="pen" size={16} />{messages.writeInStation}
		</Button>
	{/if}
	{#if onFlyHere}
		<Button aria-label={messages.flyHere} onclick={onFlyHere}>
			<Icon name="ship" size={16} /><span class="sk-tablet-up">{messages.flyHere}</span>
		</Button>
	{/if}
{/snippet}

<Panel label={name} size="tall" {onClose} foot={canWrite || onFlyHere ? foot : undefined}>
	{#snippet head()}
		<span class="sk-station__mark"><Icon name="station" size={20} /></span>
		<div class="sk-panel__titles">
			<span class="sk-eyebrow">{eyebrow}</span>
			<h2 class="sk-name">{name}</h2>
		</div>
	{/snippet}
	{#if faces.length > 0 || (youKeepIt && tab === 'notes')}
		<div class="line">
			{#if faces.length > 0}<Faces label={messages.peopleIn(name)} people={faces} />{/if}
			{#if youKeepIt && tab === 'notes'}<span class="sk-role end">{messages.youKeepIt}</span>{/if}
		</div>
	{/if}
	{#if invite && tab === 'notes'}
		<Button block onclick={inviteNow}><Icon name="plus" size={16} />{messages.invite}</Button>
	{/if}
	<Tabs
		label={messages.whatToShow}
		items={[
			{ value: 'notes', label: messages.notes },
			{ value: 'people', label: messages.people }
		]}
		value={tab}
		{panelId}
		onChange={(value) => onTab(value as Tab)}
	/>
	<div
		class="list"
		id={panelId}
		role="tabpanel"
		aria-label={tab === 'notes' ? messages.notes : messages.people}
		aria-busy={tab === 'notes' ? boardLoading : people.loading}
	>
		{#if tab === 'notes'}
			{#each letters as letter (letter.id)}
				<LetterCard
					seal={letter.seal}
					title={letter.title}
					when={letter.when}
					text={letter.text}
					photo={letter.photo}
				>
					{#if letter.seal === 'opened'}
						<div>
							<Button onclick={() => onWriteBack(letter.id)}>
								<Icon name="reply" size={16} />{messages.writeBack}
							</Button>
						</div>
					{:else if letter.ready && !letter.here}
						<p class="sk-quiet flat">{messages.opensWhenYouArrive}</p>
					{:else if letter.ready}
						<Button
							variant="primary"
							aria-busy={letter.opening}
							aria-disabled={letter.opening}
							onclick={() => !letter.opening && onOpenLetter(letter.id)}
						>
							<Icon name="letterOpen" size={16} />{letter.opening
								? messages.opening
								: messages.openIt}
						</Button>
					{/if}
					{#if letter.error}
						<p class="sk-composer__error" role="alert">
							<Icon name="alert" size={14} />{letter.error}
						</p>
					{/if}
				</LetterCard>
			{/each}
			{#if board.error}
				<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{board.error}</p>
				<div><Button variant="quiet" onclick={onRetry}>{messages.tryAgain}</Button></div>
			{:else if boardLoading}
				<p class="sk-quiet flat">{messages.loadingNotes}</p>
			{:else if board.cards.length === 0}
				<Empty
					text={messages.nobodyWroteHere}
					sub={canWrite ? messages.nobodyWroteHereBody : undefined}
				/>
			{/if}
			{#each boardLoading ? [] : board.cards as card (card.id)}
				<NoteCard
					{...card}
					onReply={() => onReply(card.id)}
					onLink={() => onLink(card.id)}
					onMore={onNoteMore && card.mine ? () => onNoteMore(card.id) : undefined}
					onOpenLink={(i: number) => onOpenLink(card.id, i)}
				/>
			{/each}
			{#if more}
				<div>
					<Button variant="quiet" aria-busy={loadingMore} onclick={() => !loadingMore && onMore()}>
						{messages.moreNotes}
					</Button>
				</div>
			{/if}
		{:else}
			{#if invite}
				<div bind:this={picker}>
					<Select
						label={messages.invite}
						placeholder={messages.nameOrHandle}
						searchLabel={messages.searchPeople}
						empty={messages.nobodyByThatName}
						icon="search"
						options={invite.options}
						value={null}
						disabled={invite.busy}
						onQuery={onInviteQuery}
						onPick={onInvitePick}
					/>
				</div>
				{#if invite.error}
					<p class="sk-composer__error" role="alert">
						<Icon name="alert" size={14} />{invite.error}
					</p>
				{/if}
			{/if}
			{#if people.error}
				<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{people.error}</p>
				<div><Button variant="quiet" onclick={onRetry}>{messages.tryAgain}</Button></div>
			{:else if people.rows.length === 0 && people.loading}
				<p class="sk-quiet flat">{messages.findingPeople}</p>
			{/if}
			<div class="rows">
				{#each people.rows as person (person.id)}
					<Row
						person={{ name: person.name, hue: person.hue, me: person.me }}
						title={person.name}
						sub={person.handle ? messages.handleOf(person.handle) : undefined}
						role={person.role === 'founder' ? messages.keepsIt : undefined}
						end={person.role === 'invited' ? messages.invited : undefined}
						onclick={() => onOpenPerson(person.id)}
					/>
				{/each}
			</div>
			{#if onHandOver}
				<hr class="sk-divider" />
				<Row
					mark="station"
					icon="handOver"
					title={messages.handOverStation}
					sub={messages.handOverStationSub}
					go
					onclick={onHandOver}
				/>
			{/if}
			{#if canLeave}
				<div class="start">
					<Button variant="quiet" onclick={onLeave}>{messages.leaveStation}</Button>
				</div>
			{/if}
		{/if}
	</div>
</Panel>

<style>
	.line {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: wrap;
	}
	.end {
		margin-left: auto;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.rows {
		display: flex;
		flex-direction: column;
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
