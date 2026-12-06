// npm run functions:sync: copies the app's rules into the functions that check them.
// Functions run TypeScript as it is on node-24 (no bundler) and deploy only their
// own folder, so each keeps byte-identical copies; each function's
// src/shared.test.ts fails while a copy differs from its source. Run this before
// deploying.
import { copyFileSync } from 'node:fs';

/** Each source in src/lib/, the function that needs it and the copy it imports. */
export const SHARED_FILES = [
	{
		fn: 'profiles',
		from: 'src/lib/limits.ts',
		to: 'appwrite/functions/profiles/src/shared/limits.ts'
	},
	{
		fn: 'profiles',
		from: 'src/lib/profile.ts',
		to: 'appwrite/functions/profiles/src/shared/profile.ts'
	},
	{ fn: 'notes', from: 'src/lib/limits.ts', to: 'appwrite/functions/notes/src/shared/limits.ts' },
	{ fn: 'notes', from: 'src/lib/note.ts', to: 'appwrite/functions/notes/src/shared/note.ts' },
	{
		fn: 'notes',
		from: 'src/lib/engine/places.ts',
		to: 'appwrite/functions/notes/src/shared/places.ts'
	}
] as const;

/** The shared files of one function. */
export function sharedFilesOf(fn: string): readonly { from: string; to: string }[] {
	return SHARED_FILES.filter((f) => f.fn === fn);
}

if (import.meta.main) {
	const root = new URL('..', import.meta.url);
	for (const { from, to } of SHARED_FILES) {
		copyFileSync(new URL(from, root), new URL(to, root));
		console.warn(`copied ${from} to ${to}`);
	}
}
