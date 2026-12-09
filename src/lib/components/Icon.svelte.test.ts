import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Icon from './Icon.svelte';

describe('Icon', () => {
	it('draws the spark filled', async () => {
		const screen = await render(Icon, { name: 'spark', size: 20 });
		const svg = screen.container.querySelector('svg')!;
		expect(svg.getAttribute('aria-hidden')).toBe('true');
		expect(svg.getAttribute('width')).toBe('20');
		expect(svg.querySelector('path')!.getAttribute('fill')).toBe('currentColor');
	});

	it('draws a line icon with a 2px stroke, hidden from assistive tech', async () => {
		const screen = await render(Icon, { name: 'ship', size: 16 });
		const svg = screen.container.querySelector('svg')!;
		expect(svg.getAttribute('aria-hidden')).toBe('true');
		expect(svg.getAttribute('stroke-width')).toBe('2');
		expect(svg.getAttribute('width')).toBe('16');
	});

	it('draws More and the hand-over swap arrows as line icons', async () => {
		for (const name of ['more', 'handOver'] as const) {
			const screen = await render(Icon, { name });
			const svg = screen.container.querySelector('svg')!;
			expect(svg.getAttribute('stroke-width')).toBe('2');
			await screen.unmount();
		}
	});

	it('tints an icon ice, for a station', async () => {
		const screen = await render(Icon, { name: 'station', tint: 'ice' });
		const svg = screen.container.querySelector('svg') as SVGElement;
		expect(svg.style.color).toBe('var(--ice)');
	});
});
