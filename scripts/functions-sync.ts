// npm run functions:sync: copies the app's profile rules into Fn `profiles`.
// The function runs TypeScript as it is on node-24 (no bundler), so it keeps
// byte-identical copies; appwrite/functions/profiles/src/shared.test.ts fails
// while a copy differs from its source. Run this before deploying.
import { copyFileSync } from 'node:fs';

/** Each source in src/lib/ and the copy the function imports. */
export const SHARED_FILES = [
	{ from: 'src/lib/limits.ts', to: 'appwrite/functions/profiles/src/shared/limits.ts' },
	{ from: 'src/lib/profile.ts', to: 'appwrite/functions/profiles/src/shared/profile.ts' }
] as const;

if (import.meta.main) {
	const root = new URL('..', import.meta.url);
	for (const { from, to } of SHARED_FILES) {
		copyFileSync(new URL(from, root), new URL(to, root));
		console.warn(`copied ${from} to ${to}`);
	}
}
