import '#lib/styles/app.css';
import { flushSync } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { LinkRow, NoteRow, ProfileRow } from '#lib/data/types.ts';
import {
	NotesSession,
	type NotesDeps,
	type NotesSky,
	type PlaceInfo
} from '#lib/state/notes.svelte.ts';
import NotesPanel from './NotesPanel.svelte';

const note = (id: string, over: Partial<NoteRow> = {}): NoteRow =>
	({
		$id: id,
		$createdAt: '2026-12-06T10:00:00.000Z',
		authorId: 'aina',
		place: 'star:91262',
		placeName: 'Vega',
		text: `Note ${id}`,
		photoId: null,
		editedAt: null,
		...over
	}) as NoteRow;

const PLACES: Record<string, PlaceInfo> = {
	'star:91262': {
		key: 'star:91262',
		name: 'Vega',
		kind: 'star',
		constellation: 'Lyra',
		lyFromSun: 25
	},
	'star:97649': {
		key: 'star:97649',
		name: 'Altair',
		kind: 'star',
		constellation: 'Aquila',
		lyFromSun: 16.7
	},
	'star:102098': {
		key: 'star:102098',
		name: 'Deneb',
		kind: 'star',
		constellation: 'Cygnus',
		lyFromSun: 2600
	}
};

function setup(over: Partial<NotesDeps> = {}) {
	const sky: NotesSky = {
		selected: null,
		nearKey: null,
		passed: ['star:97649'],
		select: vi.fn(),
		describe: (key: string) => PLACES[key] ?? null,
		findPlaces: (q: string) =>
			Object.values(PLACES).filter((p) => p.name.toLowerCase().startsWith(q.toLowerCase())),
		showLinks: vi.fn()
	};
	const deps: NotesDeps = {
		listNotes: vi.fn(() => Promise.resolve({ notes: [], total: 0, next: null })),
		listNotesBy: vi.fn(() => Promise.resolve({ notes: [], total: 0, next: null })),
		getNote: vi.fn(() => Promise.resolve(null)),
		getNotes: vi.fn(() => Promise.resolve([])),
		listReplies: vi.fn(() => Promise.resolve({ replies: [], total: 0, next: null })),
		linksFrom: vi.fn(() => Promise.resolve([])),
		replyCounts: vi.fn(() => Promise.resolve(new Map<string, number>())),
		linksFromMany: vi.fn(() => Promise.resolve([])),
		linksTo: vi.fn(() => Promise.resolve([])),
		linkedHere: vi.fn(() => Promise.resolve([])),
		newNoteId: vi.fn(() => 'note-1'),
		deleteNote: vi.fn(() => Promise.resolve({ removed: false })),
		repliesToMany: vi.fn(() => Promise.resolve([])),
		postNote: vi.fn(),
		postReply: vi.fn(),
		linkNotes: vi.fn(),
		watchNotes: vi.fn(() => () => {}),
		getProfiles: vi.fn((ids: readonly string[]) =>
			Promise.resolve(
				new Map(
					ids.map((id) => [
						id,
						{
							$id: id,
							name: id === 'daniel' ? 'Daniel' : 'Aina',
							handle: id,
							hue: 200
						} as ProfileRow
					])
				)
			)
		),
		checkPhoto: vi.fn(() => null),
		shrinkPhoto: vi.fn((b: Blob) => Promise.resolve(b)),
		uploadPhoto: vi.fn(() => Promise.resolve('pic-1')),
		deletePhoto: vi.fn(() => Promise.resolve()),
		photoUrl: vi.fn((id: string) => `https://photos.test/${id}`),
		...over
	};
	const me = { id: 'rin', name: 'Rin', handle: 'rin', hue: 40 };
	const notes = new NotesSession({ sky: () => sky, me: () => me, askSignIn: vi.fn(), deps });
	return { notes, deps, sky };
}

describe('NotesPanel', () => {
	it('offers Fly here on a place you are not beside, and flies to its key', async () => {
		const { notes } = setup();
		const onFlyTo = vi.fn();
		const screen = await render(NotesPanel, { notes, nearKey: 'star:97649', onFlyTo });
		notes.openPlace('star:91262', 'Vega');
		flushSync();
		await screen.getByRole('button', { name: 'Fly here' }).click();
		expect(onFlyTo).toHaveBeenCalledWith('star:91262');
		await screen.rerender({ notes, nearKey: 'star:91262', onFlyTo });
		expect(screen.container.querySelectorAll('[aria-label="Fly here"]')).toHaveLength(0);
	});

	it('links a note to a place passed, or to one a search finds', async () => {
		const { notes } = setup();
		const screen = await render(NotesPanel, { notes });
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		notes.openPick(draft);
		flushSync();
		const passed = screen.getByRole('group', { name: 'Places you passed' });
		await passed.getByRole('button', { name: /Altair/ }).click();
		await expect
			.element(passed.getByRole('button', { name: /Altair/ }))
			.toHaveAttribute('aria-pressed', 'true');
		await screen.getByRole('button', { name: 'Done' }).click();
		expect(draft.link).toEqual({ kind: 'place', key: 'star:97649', name: 'Altair' });
		expect(notes.view?.kind).toBe('write');

		notes.openPick(draft);
		flushSync();
		await screen.getByRole('searchbox').fill('den');
		const found = screen.getByRole('group', { name: 'Places' });
		await found.getByRole('button', { name: /Deneb/ }).click();
		await screen.getByRole('button', { name: 'Done' }).click();
		expect(draft.link).toEqual({ kind: 'place', key: 'star:102098', name: 'Deneb' });
	});

	it('opens a note that links here from its Linked from row', async () => {
		const far = note('far', { authorId: 'daniel', place: 'star:102098', placeName: 'Deneb' });
		const into: LinkRow[] = [
			{
				$id: 'l1',
				$createdAt: '2026-12-06T11:00:00.000Z',
				fromNoteId: 'far',
				toNoteId: 'a',
				toPlace: null,
				authorId: 'daniel'
			} as LinkRow
		];
		const { notes } = setup({
			linksTo: vi.fn((id: string) => Promise.resolve(id === 'a' ? into : [])),
			getNotes: vi.fn(() => Promise.resolve([far]))
		});
		const screen = await render(NotesPanel, { notes });
		notes.openThread(note('a'));
		flushSync();
		await screen.getByRole('button', { name: /Daniel's note on Deneb/ }).click();
		const view = notes.view;
		expect(view?.kind === 'thread' && view.thread.noteId).toBe('far');
	});

	it('Back finds the place scrolled where it was, with focus on the button that opened the step', async () => {
		const page = Array.from({ length: 20 }, (_, i) =>
			note(`n${i}`, { text: `Note ${i}\n`.repeat(4) })
		);
		const { notes } = setup({
			listNotes: vi.fn(() => Promise.resolve({ notes: page, total: 20, next: null }))
		});
		const screen = await render(NotesPanel, { notes });
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place?.loading).toBe(false));
		flushSync();
		const region = screen.getByRole('region', { name: 'Vega' }).element();
		const body = region.querySelector<HTMLElement>('.sk-panel__body')!;
		body.scrollTop = 400;
		expect(body.scrollTop).toBe(400);
		const reply = screen.getByRole('button', { name: 'Reply' }).nth(6).element() as HTMLElement;
		reply.focus({ preventScroll: true });
		reply.click();
		flushSync();
		expect(notes.view?.kind).toBe('thread');
		await expect.element(screen.getByRole('button', { name: 'Back' })).toBeVisible();
		(screen.getByRole('button', { name: 'Back' }).element() as HTMLElement).click();
		flushSync();
		expect(notes.view?.kind).toBe('place');
		expect(body.isConnected).toBe(true);
		expect(body.scrollTop).toBe(400);
		expect(document.activeElement).toBe(reply);
	});
});
