import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Toast from './Toast.svelte';

describe('Toast', () => {
	it('is a status with its text', async () => {
		const screen = await render(Toast, { text: 'Note posted on Vega' });
		await expect.element(screen.getByRole('status')).toHaveTextContent('Note posted on Vega');
		await expect.element(screen.getByRole('button')).not.toBeInTheDocument();
	});

	it('has at most one action, which calls back', async () => {
		const onAction = vi.fn();
		const screen = await render(Toast, {
			text: 'Autopilot engaged. Heading to Altair.',
			action: 'Stop',
			onAction
		});
		await screen.getByRole('button', { name: 'Stop' }).click();
		expect(onAction).toHaveBeenCalledOnce();
	});

	it('carries a link: cyan, with its target in bold inside the sentence', async () => {
		const screen = await render(Toast, {
			text: { before: 'Your next note links to ', strong: "Aina's note on Vega", after: '' },
			variant: 'link',
			action: 'Drop',
			onAction: () => {}
		});
		const status = screen.getByRole('status');
		await expect.element(status).toHaveClass('sk-toast--link');
		await expect
			.element(status)
			.toHaveTextContent("Your next note links to Aina's note on Vega Drop");
		expect(screen.container.querySelector('b')?.textContent).toBe("Aina's note on Vega");
	});

	it('marks a station event with the station, in ice', async () => {
		const screen = await render(Toast, {
			text: { before: 'Rin handed you ', strong: 'Rooftop watchers', after: '. You keep it now.' },
			variant: 'station',
			action: 'Open',
			onAction: () => {}
		});
		await expect
			.element(screen.getByRole('status'))
			.toHaveTextContent('Rin handed you Rooftop watchers. You keep it now. Open');
		const svg = screen.container.querySelector('svg') as SVGElement;
		expect(svg.style.color).toBe('var(--ice)');
	});
});
