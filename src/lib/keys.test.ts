import { describe, expect, it } from 'vitest';
import { shortcut, type KeyPress } from './keys.ts';

const press = (over: Partial<KeyPress> = {}): KeyPress => ({
	key: 'f',
	metaKey: false,
	ctrlKey: false,
	altKey: false,
	shiftKey: false,
	repeat: false,
	defaultPrevented: false,
	target: { tagName: 'BODY', isContentEditable: false },
	...over
});

describe('shortcut', () => {
	it('reads F, H, M and / whatever the case', () => {
		expect(shortcut(press({ key: 'f' }))).toBe('fly-here');
		expect(shortcut(press({ key: 'F' }))).toBe('fly-here');
		expect(shortcut(press({ key: 'h' }))).toBe('home');
		expect(shortcut(press({ key: 'm' }))).toBe('mute');
		expect(shortcut(press({ key: '/' }))).toBe('search');
	});

	it('reads Ctrl+K and Cmd+K as search, and K alone as nothing', () => {
		expect(shortcut(press({ key: 'k', ctrlKey: true }))).toBe('search');
		expect(shortcut(press({ key: 'K', metaKey: true }))).toBe('search');
		expect(shortcut(press({ key: 'k' }))).toBeNull();
	});

	it('leaves the browser its own keys: F with Ctrl or Cmd is not Fly here', () => {
		expect(shortcut(press({ key: 'f', ctrlKey: true }))).toBeNull();
		expect(shortcut(press({ key: 'h', metaKey: true }))).toBeNull();
		expect(shortcut(press({ key: 'm', altKey: true }))).toBeNull();
	});

	it('takes no F, H, M or K with Shift or Alt held, but / with Shift (some keyboards need it)', () => {
		for (const key of ['f', 'F', 'h', 'H', 'm', 'M']) {
			expect(shortcut(press({ key, shiftKey: true }))).toBeNull();
			expect(shortcut(press({ key, altKey: true }))).toBeNull();
		}
		expect(shortcut(press({ key: 'K', ctrlKey: true, shiftKey: true }))).toBeNull();
		expect(shortcut(press({ key: '/', shiftKey: true }))).toBe('search');
	});

	it('never fires while you type in a field', () => {
		for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT'])
			for (const key of ['f', 'h', 'm', '/'])
				expect(shortcut(press({ key, target: { tagName, isContentEditable: false } }))).toBeNull();
		expect(
			shortcut(
				press({ key: 'k', ctrlKey: true, target: { tagName: 'INPUT', isContentEditable: false } })
			)
		).toBeNull();
		expect(shortcut(press({ target: { tagName: 'DIV', isContentEditable: true } }))).toBeNull();
	});

	it('ignores a key held down and one already taken', () => {
		expect(shortcut(press({ repeat: true }))).toBeNull();
		expect(shortcut(press({ defaultPrevented: true }))).toBeNull();
	});

	it('knows nothing of other keys', () => {
		expect(shortcut(press({ key: 'w' }))).toBeNull();
		expect(shortcut(press({ key: 'Escape' }))).toBeNull();
	});
});
