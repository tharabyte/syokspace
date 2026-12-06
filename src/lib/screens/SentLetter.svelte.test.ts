import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SentLetter from './SentLetter.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	to: 'Mei',
	when: 'Opens 14 Feb 2027',
	text: 'Two months since the rooftop night.',
	photo: null,
	opened: false,
	editing: null,
	onBack: vi.fn(),
	onEdit: vi.fn(),
	onSave: vi.fn(),
	onCancelEdit: vi.fn(),
	onTakeBack: vi.fn(),
	...over
});

describe('SentLetter', () => {
	it('shows the letter sealed, with Change the words and Take it back before it opens', async () => {
		const p = props();
		const screen = await render(SentLetter, p);
		await expect.element(screen.getByRole('region', { name: 'A letter to Mei' })).toBeVisible();
		await expect.element(screen.getByText('Two months since the rooftop night.')).toBeVisible();
		// who it is for is said once, in the head
		await expect.element(screen.getByText('A letter to Mei')).toBeVisible();
		expect(screen.getByText(/Mei/).elements()).toHaveLength(1);
		await expect.element(screen.getByRole('article', { name: 'Opens 14 Feb 2027' })).toBeVisible();
		await screen.getByRole('button', { name: 'Change the words' }).click();
		expect(p.onEdit).toHaveBeenCalledOnce();
		await screen.getByRole('button', { name: 'Take it back' }).click();
		expect(p.onTakeBack).toHaveBeenCalledOnce();
		await screen.getByRole('button', { name: 'Back' }).click();
		expect(p.onBack).toHaveBeenCalledOnce();
	});

	it('has neither once it is opened', async () => {
		const screen = await render(SentLetter, props({ opened: true }));
		expect(screen.getByRole('button', { name: 'Change the words' }).elements()).toHaveLength(0);
		expect(screen.getByRole('button', { name: 'Take it back' }).elements()).toHaveLength(0);
	});

	it('changes the words and saves them', async () => {
		const p = props({ editing: 'Look up at ten.' });
		const screen = await render(SentLetter, p);
		await expect
			.element(screen.getByRole('textbox', { name: 'Letter' }))
			.toHaveValue('Look up at ten.');
		await expect.element(screen.getByText('985 left')).toBeVisible();
		await screen.getByRole('button', { name: 'Save the words' }).click();
		expect(p.onSave).toHaveBeenCalledOnce();
	});
});
