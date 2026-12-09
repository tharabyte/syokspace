<script lang="ts">
	// The notes panel on top: a place's notes (or a station's panel, given by
	// the page, for a station's board), a note and its replies, Write,
	// Link to a note, or Link this note to. It reads the notes state and turns
	// it into the screens' props; the screens themselves only show. A place's
	// notes stay mounted, hidden, under the steps over them, so Back finds them
	// scrolled where they were and focus goes back to the button that opened
	// the step.
	import type { Snippet } from 'svelte';
	import type { NoteRow } from '#lib/data/types.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import type {
		LinkChoice,
		NotesSession,
		PlaceInfo,
		PlaceTab,
		PlaceView
	} from '#lib/state/notes.svelte.ts';
	import { ago } from '#lib/state/noteWords.ts';
	import { stationIdOf } from '#lib/station.ts';
	import type { Watching } from '#lib/state/watching.svelte.ts';
	import LinkNote from './LinkNote.svelte';
	import LinkPick from './LinkPick.svelte';
	import NoteThread from './NoteThread.svelte';
	import PlaceNotes from './PlaceNotes.svelte';
	import WriteNote from './WriteNote.svelte';
	import type { RowModel } from './types.ts';

	let {
		notes,
		watching,
		station,
		readers,
		nearKey = null,
		onFlyTo
	}: {
		notes: NotesSession;
		watching?: Watching;
		/** Shows a station's panel in place of a place's notes, for a station's board. */
		station?: Snippet<[PlaceView]>;
		/** Who can read a note written at a place, when not everyone who flies past. */
		readers?: (key: string) => string | null;
		/** The place you are beside: its panel has no Fly here. */
		nearKey?: string | null;
		/** Fly here: the autopilot for a place's key. */
		onFlyTo?: (key: string) => void;
	} = $props();

	const view = $derived(notes.view);
	const under = $derived(notes.place);

	const byId = (list: readonly NoteRow[], id: string) => list.find((n) => n.$id === id);

	const noteRow = (note: NoteRow, icon: 'place' | 'link' = 'place'): RowModel => ({
		// a link row names the note; only your own notes say how long ago
		...notes.noteRow(note, icon === 'place'),
		id: `note:${note.$id}`,
		mark: icon === 'link' ? 'link' : 'star',
		icon
	});
	const placeRow = (place: PlaceInfo, far: boolean): RowModel => ({
		id: `place:${place.key}`,
		title: place.name,
		sub: notes.placeSub(place, far),
		mark: 'star',
		icon: 'place'
	});
	const choiceId = (choice: LinkChoice | null) =>
		!choice ? null : choice.kind === 'note' ? `note:${choice.note.$id}` : `place:${choice.key}`;
</script>

{#if under}
	<div hidden={view?.kind !== 'place'}>
		<!-- a fresh panel per place, so focus starts at its top -->
		{#key under}
			{@const place = under}
			{@const head = notes.placeHead(place)}
			{#if station && stationIdOf(place.key)}
				{@render station(place)}
			{:else}
				<PlaceNotes
					name={place.name}
					eyebrow={head.eyebrow}
					line={head.line}
					tab={place.tab}
					recent={{
						loading: place.loading,
						error: place.error,
						cards: place.notes.map((n) => notes.card(n, { place }))
					}}
					linked={{
						loading: place.linked === null && !place.linkedError,
						error: place.linkedError,
						cards: (place.linked ?? []).map(({ note }) => notes.card(note, { away: true, place }))
					}}
					more={!!place.next}
					loadingMore={place.loadingMore}
					onTab={(tab: PlaceTab) => notes.setTab(tab)}
					watched={watching?.has(place.key) ?? false}
					onWatch={watching ? () => void watching.toggle(place.key) : undefined}
					onFlyHere={onFlyTo && nearKey !== place.key ? () => onFlyTo(place.key) : undefined}
					onMore={() => notes.moreNotes()}
					onRetry={() => notes.retry()}
					onClose={() => notes.close()}
					onWrite={() => notes.write({ key: place.key, name: place.name })}
					onReply={(id: string) => {
						const note = byId(place.notes, id) ?? notes.known.get(id);
						if (note) notes.reply(note);
					}}
					onLink={(id: string) => {
						const note = notes.known.get(id);
						if (note) notes.link(note);
					}}
					onOpenLink={(id: string, i: number) => {
						const note = notes.known.get(id);
						if (note) notes.openLink(note, i);
					}}
					onNoteMore={(id: string) => {
						const note = notes.known.get(id);
						if (note) void notes.askDelete(note);
					}}
				/>
			{/if}
		{/key}
	</div>
{/if}

<!-- a fresh panel per step, so focus starts at the top of each -->
{#key view}
	{#if view?.kind === 'thread'}
		{@const thread = view.thread}
		{@const note = thread.note}
		<NoteThread
			placeName={note?.placeName ?? ''}
			card={note ? notes.card(note, { away: notes.place?.key !== note.place }) : null}
			replies={thread.replies.map((r) => ({
				id: r.$id,
				who: notes.nameOf(r.authorId),
				hue: notes.hueOf(r.authorId),
				mine: r.authorId === notes.me?.id,
				when: ago(r.$createdAt, notes.now),
				text: r.text
			}))}
			moreReplies={!!thread.next}
			linkedFrom={thread.linkedFrom.map((n) => noteRow(n, 'link'))}
			loading={thread.loading}
			error={thread.error}
			bind:text={thread.text}
			sending={thread.sending}
			sendError={thread.sendError}
			onBack={() => notes.back()}
			onLink={() => note && notes.link(note)}
			onOpenLink={(i: number) => note && notes.openLink(note, i)}
			onMoreReplies={() => notes.moreReplies(thread)}
			onOpenLinked={(id: string) => {
				const from = byId(thread.linkedFrom, id.slice('note:'.length));
				if (from) notes.openThread(from);
			}}
			onSend={() => notes.sendReply(thread)}
			onMore={() => note && void notes.askDelete(note)}
		/>
	{:else if view?.kind === 'write'}
		{@const draft = view.draft}
		<WriteNote
			placeName={draft.place.name}
			readers={readers?.(draft.place.key)}
			bind:text={draft.text}
			left={draft.left}
			photo={draft.photo
				? {
						thumb: draft.photo.url,
						name: draft.photo.file.name,
						size: messages.megabytes(draft.photo.file.size),
						error: notes.photoError(draft)
					}
				: null}
			link={draft.link ? notes.choiceLabel(draft.link) : null}
			canPost={draft.canPost}
			posting={draft.posting}
			error={draft.error}
			onClose={() => notes.back()}
			onLink={() => notes.openPick(draft)}
			onRemoveLink={() => (draft.link = null)}
			onPickPhoto={(file: File) => notes.pickPhoto(draft, file)}
			onRemovePhoto={() => notes.removePhoto(draft)}
			onPost={() => notes.post(draft)}
		/>
	{:else if view?.kind === 'pick'}
		{@const draft = view.draft}
		{@const pick = view.pick}
		{@const lists = notes.pickLists(draft, pick)}
		<LinkPick
			placeName={draft.place.name}
			bind:query={pick.query}
			groups={[
				{ label: messages.pickedUp, rows: lists.pickedUp ? [noteRow(lists.pickedUp, 'link')] : [] },
				{ label: messages.placesYouPassed, rows: lists.passed.map((p) => placeRow(p, false)) },
				{ label: messages.places, rows: lists.places.map((p) => placeRow(p, true)) },
				{ label: messages.yourNotes, rows: lists.notes.map((n) => noteRow(n)) }
			]}
			selected={choiceId(pick.selected)}
			onBack={() => notes.back()}
			onChoose={(id: string) => {
				if (id.startsWith('place:')) {
					const place = [...lists.passed, ...lists.places].find((p) => `place:${p.key}` === id);
					if (place) notes.choose(pick, { kind: 'place', key: place.key, name: place.name });
					return;
				}
				const noteId = id.slice('note:'.length);
				const note =
					(lists.pickedUp?.$id === noteId ? lists.pickedUp : null) ?? byId(lists.notes, noteId);
				if (note) notes.choose(pick, { kind: 'note', note });
			}}
			onDone={() => notes.pickDone(draft, pick)}
			onNone={() => notes.pickNone(draft)}
		/>
	{:else if view?.kind === 'link'}
		{@const link = view.link}
		{@const mine = notes.linkable(link)}
		<LinkNote
			targetName={notes.noteLabel(link.target)}
			card={notes.card(link.target, { quote: true })}
			bind:query={link.query}
			rows={mine.map((n) => noteRow(n))}
			loading={notes.mine === null || link.excluded === null}
			busy={link.busy}
			error={link.error}
			onBack={() => notes.back()}
			onCarry={() => notes.carry(link.target)}
			onPick={(id: string) => {
				const from = byId(mine, id.slice('note:'.length));
				if (from) void notes.linkFrom(link, from);
			}}
		/>
	{/if}
{/key}
