import { describe, expect, it } from 'vitest';
import { paletteFrom } from './palette.ts';

describe('engine palette', () => {
	// Fails if the engine stops following the design tokens (a token change would not reach the sky).
	it('takes colours from the tokens', () => {
		const p = paletteFrom((t) => (t === '--gold' ? ' #ff0000 ' : ''));
		expect(p.gold.getHexString()).toBe('ff0000');
	});

	// Fails if a missing token leaves the engine with black or NaN colours.
	it('falls back when a token is missing or unreadable', () => {
		const p = paletteFrom((t) => (t === '--ice' ? 'var(--nope)' : ''));
		expect(p.ice.getHexString()).toBe('8fe3ff');
		expect(p.sky.getHexString()).toBe('02030a');
	});

	// Fails if link lines in the sky stop following the --link token (they would not match the
	// link chips and actions in the screens).
	it('takes the link colour from --link', () => {
		const p = paletteFrom((t) => (t === '--link' ? '#123456' : ''));
		expect(p.link.getHexString()).toBe('123456');
		expect(paletteFrom(() => '').link.getHexString()).toBe('6fcdee');
	});
});
