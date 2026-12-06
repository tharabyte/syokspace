import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import KeyList from './KeyList.svelte';

describe('KeyList', () => {
	it('lists what each key or gesture does, keys as caps', async () => {
		const screen = await render(KeyList, {
			rows: [
				{
					what: 'Turn left, right',
					how: [{ key: '←' }, { key: '→' }, { word: 'or' }, { key: 'A' }, { key: 'D' }]
				},
				{ what: 'Steer', how: [{ gesture: 'Drag' }] }
			]
		});
		const list = screen.container.querySelector('dl.sk-keys')!;
		expect([...list.querySelectorAll('.sk-keys__what')].map((d) => d.textContent)).toEqual([
			'Turn left, right',
			'Steer'
		]);
		const caps = [...list.querySelectorAll('.sk-kbd.sk-kbd--cap')].map((k) => k.textContent);
		expect(caps).toEqual(['←', '→', 'A', 'D']);
		await expect.element(screen.getByText('Drag')).toHaveClass('sk-keys__gesture');
		await expect.element(screen.getByText('or')).toBeVisible();
	});
});
