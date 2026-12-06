import { describe, expect, it } from 'vitest';
import { memoryStorage } from './device.ts';
import { DisplayPrefs, controlsTabFor } from './settings.svelte.ts';

describe('DisplayPrefs', () => {
	// Fails if the defaults change: links show on arrival, your own notes do not.
	it('starts with links on and yours off', () => {
		const prefs = new DisplayPrefs({ storage: memoryStorage() });
		expect(prefs.linksOnArrive).toBe(true);
		expect(prefs.mineOnArrive).toBe(false);
	});

	it('remembers each choice on this device', () => {
		const storage = memoryStorage();
		const prefs = new DisplayPrefs({ storage });
		prefs.setLinks(false);
		prefs.setMine(true);
		expect(prefs.linksOnArrive).toBe(false);
		expect(prefs.mineOnArrive).toBe(true);
		const again = new DisplayPrefs({ storage });
		expect([again.linksOnArrive, again.mineOnArrive]).toEqual([false, true]);
		expect(storage.kept).toEqual({
			'syokspace:links-on-arrive': 'off',
			'syokspace:mine-on-arrive': 'on'
		});
	});
});

describe('controlsTabFor', () => {
	it('opens on touch after a touch, on keys after a mouse or a key', () => {
		expect(controlsTabFor('touch', false)).toBe('touch');
		expect(controlsTabFor('mouse', true)).toBe('keys');
		expect(controlsTabFor('pen', true)).toBe('keys');
		expect(controlsTabFor('key', true)).toBe('keys');
	});

	it('goes by the screen before any input: a coarse pointer is touch', () => {
		expect(controlsTabFor(null, true)).toBe('touch');
		expect(controlsTabFor(null, false)).toBe('keys');
	});
});
