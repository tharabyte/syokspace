import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { ProfileRow } from '#lib/data/types.ts';
import type { PlaceInfo } from '#lib/engine/api.ts';
import { SearchSession } from '#lib/state/find.svelte.ts';
import FindBar from './FindBar.svelte';
import FindSheet from './FindSheet.svelte';

const ANTARES: PlaceInfo = {
	key: 'star:80763',
	name: 'Antares',
	kind: 'star',
	constellation: 'Scorpius',
	lyFromSun: 550
};
const ANAN = { $id: 'anan', name: 'Anan', handle: 'anan', hue: 20 } as ProfileRow;

function session(people: ProfileRow[] = [ANAN]) {
	return new SearchSession({
		sky: () => ({
			findPlaces: (q: string) => (q.toLowerCase().startsWith('an') ? [ANTARES] : []),
			distanceTo: () => 550
		}),
		deps: {
			searchProfiles: () => Promise.resolve(people),
			countNotesAt: () => Promise.resolve(new Map([['star:80763', 31]]))
		}
	});
}

describe('FindBar', () => {
	it('shows places at once and people a moment later, under the field', async () => {
		const search = session();
		const screen = await render(FindBar, {
			search,
			phone: false,
			listboxId: 'found',
			onPick: vi.fn(() => true)
		});
		await screen.getByRole('combobox', { name: 'Search' }).fill('an');
		const list = screen.getByRole('listbox', { name: 'Search results' });
		expect(screen.container.querySelector('.sk-results--float')).not.toBeNull();
		await expect.element(list.getByRole('option', { name: /Antares/ })).toBeVisible();
		await expect.element(list.getByText('Star in Scorpius · 550 ly')).toBeVisible();
		await expect.element(list.getByRole('option', { name: /Anan/ })).toBeVisible();
		await expect.element(list.getByText('31 notes')).toBeVisible();
		await expect
			.element(screen.getByRole('status'))
			.toHaveTextContent('1 place, and people by that name');
		await expect
			.element(screen.getByRole('combobox'))
			.toHaveAttribute('aria-activedescendant', 'found-place:star:80763');
	});

	it('picks with the keyboard and empties itself', async () => {
		const onPick = vi.fn(() => true);
		const search = session();
		const screen = await render(FindBar, { search, phone: false, listboxId: 'found', onPick });
		await screen.getByRole('combobox').fill('an');
		await expect.element(screen.getByRole('option', { name: /Anan/ })).toBeVisible();
		await userEvent.keyboard('{ArrowDown}{Enter}');
		expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'person', profile: ANAN }));
		await expect.element(screen.getByRole('combobox')).toHaveValue('');
		await expect.element(screen.getByRole('listbox')).not.toBeInTheDocument();
	});

	it('keeps the words and the results when a pick is refused (a note posting)', async () => {
		const onPick = vi.fn(() => false);
		const search = session();
		const screen = await render(FindBar, { search, phone: false, listboxId: 'found', onPick });
		await screen.getByRole('combobox').fill('an');
		await userEvent.keyboard('{Enter}');
		expect(onPick).toHaveBeenCalled();
		await expect.element(screen.getByRole('combobox')).toHaveValue('an');
		await expect.element(screen.getByRole('listbox')).toBeVisible();
	});

	it('closes when focus leaves the field, from tablet up', async () => {
		const search = session();
		const screen = await render(FindBar, {
			search,
			phone: false,
			listboxId: 'found',
			onPick: vi.fn(() => true)
		});
		await screen.getByRole('combobox').fill('an');
		(document.activeElement as HTMLElement).blur();
		await expect.element(screen.getByRole('listbox')).not.toBeInTheDocument();
	});

	it('picks on a click, and closes on Escape', async () => {
		const onPick = vi.fn(() => true);
		const search = session();
		const screen = await render(FindBar, { search, phone: false, listboxId: 'found', onPick });
		await screen.getByRole('combobox').fill('an');
		await userEvent.keyboard('{Escape}');
		await expect.element(screen.getByRole('listbox')).not.toBeInTheDocument();
		await expect.element(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
		await userEvent.keyboard('{ArrowDown}');
		await screen.getByRole('option', { name: /Antares/ }).click();
		expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'place', place: ANTARES }));
	});

	it('says when nothing goes by that name', async () => {
		const search = session([]);
		const screen = await render(FindBar, {
			search,
			phone: false,
			listboxId: 'found',
			onPick: vi.fn(() => true)
		});
		await screen.getByRole('combobox').fill('zz');
		await expect.element(screen.getByText('Nothing by that name.')).toBeVisible();
	});

	it('leaves the results to the sheet on phone', async () => {
		const search = session();
		const screen = await render(FindBar, {
			search,
			phone: true,
			listboxId: 'found',
			onPick: vi.fn(() => true)
		});
		await screen.getByRole('combobox').fill('an');
		await expect.element(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true');
		await expect.element(screen.getByRole('listbox')).not.toBeInTheDocument();
		// the keyboard's Done lets go of focus; the sheet's results stay
		(document.activeElement as HTMLElement).blur();
		expect(search.open).toBe(true);
	});
});

describe('FindSheet', () => {
	it('lists the results flat in a sheet named Search results, and picks one', async () => {
		const search = session();
		search.query = 'an';
		const onPick = vi.fn(() => true);
		const screen = await render(FindSheet, { search, listboxId: 'found', onPick });
		const sheet = screen.getByRole('region', { name: 'Search results' });
		await expect.element(sheet).toHaveClass('sk-panel--tall');
		const list = sheet.getByRole('listbox', { name: 'Search results' });
		expect(sheet.element().querySelector('.sk-results--flat')).not.toBeNull();
		await list.getByRole('option', { name: /Antares/ }).click();
		expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'place' }));
		expect(search.query).toBe('');
	});

	it('puts the results away on its Close, keeping the words', async () => {
		const search = session();
		search.query = 'an';
		const screen = await render(FindSheet, {
			search,
			listboxId: 'found',
			onPick: vi.fn(() => true)
		});
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(search.open).toBe(false);
		expect(search.query).toBe('an');
	});
});
