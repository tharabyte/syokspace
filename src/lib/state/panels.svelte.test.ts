import { describe, expect, it, vi } from 'vitest';
import { Panels, type PanelsNotes, type PanelsSearch } from './panels.svelte.ts';

function parts(over: { posting?: boolean } = {}) {
	const close = vi.fn(() => {
		if (!over.posting) notes.view = null;
	});
	const notes: { view: object | null; readonly posting: boolean; close: typeof close } = {
		view: null,
		get posting(): boolean {
			return !!over.posting && notes.view !== null;
		},
		close
	} satisfies PanelsNotes;
	const search = {
		open: false as boolean,
		close: vi.fn(() => {
			search.open = false;
		})
	} satisfies PanelsSearch;
	const panels = new Panels({ notes: () => notes, search: () => search });
	return { notes, search, panels };
}

describe('Panels', () => {
	it('opens a side panel alone: the notes panels and the search results close', () => {
		const { notes, search, panels } = parts();
		notes.view = {};
		search.open = true;
		expect(panels.show({ kind: 'you' })).toBe(true);
		expect(panels.side).toEqual({ kind: 'you' });
		expect(notes.close).toHaveBeenCalled();
		expect(search.close).toHaveBeenCalled();
	});

	it('opens nothing over a note that is posting', () => {
		const { notes, panels } = parts({ posting: true });
		notes.view = {};
		expect(panels.show({ kind: 'you' })).toBe(false);
		expect(panels.side).toBeNull();
	});

	it('toggles a side panel of the same kind closed', () => {
		const { panels } = parts();
		panels.toggle({ kind: 'you' });
		expect(panels.side?.kind).toBe('you');
		panels.toggle({ kind: 'you' });
		expect(panels.side).toBeNull();
	});

	it('puts the side panel and the results away when the notes panels open', () => {
		const { search, panels } = parts();
		panels.show({ kind: 'you' });
		search.open = true;
		panels.notesOpened();
		expect(panels.side).toBeNull();
		expect(search.close).toHaveBeenCalled();
	});

	it('puts everything else away when the search results open', () => {
		const { notes, panels } = parts();
		panels.show({ kind: 'you' });
		notes.view = {};
		panels.searchOpened();
		expect(panels.side).toBeNull();
		expect(notes.close).toHaveBeenCalled();
	});

	it('opens a notes panel for search, putting the rest away', () => {
		const { search, panels } = parts();
		panels.show({ kind: 'you' });
		search.open = true;
		const open = vi.fn(() => true);
		expect(panels.openNotes(open)).toBe(true);
		expect(open).toHaveBeenCalled();
		expect(panels.side).toBeNull();
		expect(search.close).toHaveBeenCalled();
	});

	it('refuses a notes panel while a note is posting, and leaves the search open', () => {
		const { notes, search, panels } = parts({ posting: true });
		notes.view = {};
		search.open = true;
		const open = vi.fn(() => true);
		expect(panels.openNotes(open)).toBe(false);
		expect(open).not.toHaveBeenCalled();
		expect(search.open).toBe(true);
	});

	it('opens Settings like any side panel, and a step of it in its place', () => {
		const { panels } = parts();
		panels.show({ kind: 'you' });
		expect(panels.toggle({ kind: 'settings', step: 'main' })).toBe(true);
		expect(panels.side).toEqual({ kind: 'settings', step: 'main' });
		panels.show({ kind: 'settings', step: 'credits' });
		expect(panels.side).toEqual({ kind: 'settings', step: 'credits' });
		panels.toggle({ kind: 'settings', step: 'main' });
		expect(panels.side).toBeNull();
	});
});
