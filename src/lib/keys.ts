// The app's keys beside the flight keys (engine/input.ts): F flies to the open
// place, H home to the Sun, M mutes all sound, / or Cmd/Ctrl+K goes to search.
// None fires while you type in a field, on a key held down, on one something
// else has already taken, or with Shift or Alt held (only / takes Shift, which
// some keyboards need for it). The page also holds them while a dialog is open
// (`modalOpen`) or the sky is not flying.

export type Shortcut = 'fly-here' | 'home' | 'mute' | 'search';

/** The little of a KeyboardEvent this reads, so it is tested without a browser. */
export type KeyPress = {
	key: string;
	metaKey: boolean;
	ctrlKey: boolean;
	altKey: boolean;
	shiftKey: boolean;
	repeat: boolean;
	defaultPrevented: boolean;
	target: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
};

const FIELDS = ['INPUT', 'TEXTAREA', 'SELECT'];

/** The key went to something you type in. */
function typing(target: KeyPress['target']): boolean {
	if (!target || typeof target !== 'object') return false;
	const at = target as { tagName?: unknown; isContentEditable?: unknown };
	return (
		(typeof at.tagName === 'string' && FIELDS.includes(at.tagName)) || at.isContentEditable === true
	);
}

/** Which shortcut a key press is, or null. */
export function shortcut(e: KeyPress): Shortcut | null {
	if (e.repeat || e.defaultPrevented || typing(e.target)) return null;
	const key = e.key.toLowerCase();
	if (e.altKey) return null;
	if (key === '/' && !e.metaKey && !e.ctrlKey) return 'search';
	if (e.shiftKey) return null;
	if (e.metaKey || e.ctrlKey) return key === 'k' ? 'search' : null;
	if (key === 'f') return 'fly-here';
	if (key === 'h') return 'home';
	if (key === 'm') return 'mute';
	return null;
}

/** A modal dialog is open: the keys behind it wait. */
export function modalOpen(): boolean {
	return (
		typeof document !== 'undefined' &&
		!!document.querySelector('[role="dialog"][aria-modal="true"]')
	);
}
