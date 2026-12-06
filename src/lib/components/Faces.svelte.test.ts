import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Faces from './Faces.svelte';

describe('Faces', () => {
	it('shows a few people by their mark, named in words, never counted', async () => {
		const screen = await render(Faces, {
			label: 'People in Rooftop watchers',
			people: [
				{ name: 'Aina', hue: 190 },
				{ name: 'Daniel', hue: 330 }
			]
		});
		const group = screen.getByRole('img', { name: 'People in Rooftop watchers' });
		await expect.element(group).toHaveClass('sk-faces');
		expect(group.element().querySelectorAll('.sk-avatar.sk-avatar--sm')).toHaveLength(2);
		expect(group.element().textContent).not.toMatch(/\d/);
	});

	it('shows at most five faces', async () => {
		const people = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name) => ({ name, hue: 40 }));
		const screen = await render(Faces, { label: 'People', people });
		expect(screen.container.querySelectorAll('.sk-avatar')).toHaveLength(5);
	});
});
