import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import WriteLetter from './WriteLetter.svelte';

const people = [
	{ id: 'mei', title: 'Mei', sub: '@mei', person: { name: 'Mei', hue: 150 } },
	{ id: 'siti', title: 'Siti', sub: '@siti', person: { name: 'Siti', hue: 270 } }
];
const stations = [
	{ id: 'roof', title: 'Rooftop watchers', icon: 'station' as const },
	{ id: 'night', title: 'Night shift', icon: 'station' as const }
];

const props = (over: Record<string, unknown> = {}) => ({
	people,
	stations,
	to: 'mei',
	at: 'roof',
	text: '',
	left: 1000,
	opensOn: '',
	min: '2026-12-07',
	max: '2036-12-03',
	photo: null,
	onTo: vi.fn(),
	onAt: vi.fn(),
	onPickPhoto: vi.fn(),
	onRemovePhoto: vi.fn(),
	onSeal: vi.fn(),
	onClose: vi.fn(),
	...over
});

describe('WriteLetter', () => {
	it('asks who it is to, where, the words, and the day it opens', async () => {
		const screen = await render(WriteLetter, props());
		await expect
			.element(screen.getByRole('region', { name: 'Write a letter' }))
			.toHaveClass('sk-panel--full');
		await expect.element(screen.getByRole('button', { name: 'To Mei @mei' })).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'At Rooftop watchers' })).toBeVisible();
		await expect.element(screen.getByRole('textbox', { name: 'Letter' })).toBeVisible();
		await expect.element(screen.getByText('1000 left')).toBeVisible();
		const opens = screen.getByLabelText('Opens on');
		await expect.element(opens).toHaveAttribute('type', 'date');
		await expect.element(opens).toHaveAttribute('min', '2026-12-07');
		await expect.element(opens).toHaveAttribute('max', '2036-12-03');
		await expect
			.element(opens)
			.toHaveAccessibleDescription('Sealed until then. Only they can open it, and only there.');
	});

	it('labels the letter where it can be seen, and shows the handle of whom it is for', async () => {
		const screen = await render(WriteLetter, props());
		await expect
			.element(screen.getByText('Letter', { exact: true }))
			.toHaveClass('sk-field__label');
		await expect.element(screen.getByRole('button', { name: 'To Mei @mei' })).toBeVisible();
	});

	it('hides At when you share only one station with them', async () => {
		const screen = await render(WriteLetter, props({ stations: stations.slice(0, 1) }));
		expect(screen.getByRole('button', { name: /^At/ }).elements()).toHaveLength(0);
	});

	it('picks who it is to from a searchable list', async () => {
		const p = props({ to: null });
		const screen = await render(WriteLetter, p);
		await screen.getByRole('button', { name: /^To/ }).click();
		await screen.getByRole('combobox', { name: 'Search people' }).fill('si');
		await screen.getByRole('option', { name: /Siti/ }).click();
		expect(p.onTo).toHaveBeenCalledWith('siti');
	});

	it('seals and leaves it', async () => {
		const p = props();
		const screen = await render(WriteLetter, p);
		await screen.getByRole('button', { name: 'Seal and leave it' }).click();
		expect(p.onSeal).toHaveBeenCalledOnce();
	});

	it('is busy while sealing, and says why it did not go', async () => {
		const p = props({ sending: true, error: 'Your letter is empty. Write something first.' });
		const screen = await render(WriteLetter, p);
		const seal = screen.getByRole('button', { name: 'Sealing' });
		await expect.element(seal).toHaveAttribute('aria-busy', 'true');
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('Your letter is empty. Write something first.');
	});

	it('says who letters can go to when there is nobody yet', async () => {
		const screen = await render(
			WriteLetter,
			props({ people: [], stations: [], to: null, at: null })
		);
		await expect
			.element(
				screen.getByText(
					'Letters go to people you share a station with. Found one or accept an invitation first.'
				)
			)
			.toBeVisible();
		expect(screen.getByRole('button', { name: 'Seal and leave it' }).elements()).toHaveLength(0);
	});
});
