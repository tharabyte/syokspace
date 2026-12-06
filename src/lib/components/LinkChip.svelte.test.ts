import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LinkChip from './LinkChip.svelte';

describe('LinkChip', () => {
	it('says what a note links to, the target in bold', async () => {
		const screen = await render(LinkChip, { to: 'Altair' });
		const chip = screen.container.querySelector('.sk-linkref')!;
		expect(chip.textContent).toBe('Links to Altair');
		expect(chip.querySelector('b')?.textContent).toBe('Altair');
	});
});
