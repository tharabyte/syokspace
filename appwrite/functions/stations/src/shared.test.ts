import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sharedFilesOf } from '../../../../scripts/functions-sync.ts';

// Fn `stations` runs these files as they are on node-24, with no build step.
// The app's own copies in src/lib/ are the source; `npm run functions:sync`
// writes the function's copies, and this test fails while they differ.

const root = new URL('../../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const SHARED = sharedFilesOf('stations');

describe('the shared copies in Fn stations', () => {
	it('covers the station rules, the note rules they use, the limits and the sky place parser', () => {
		expect(SHARED.map((f) => f.from)).toEqual([
			'src/lib/limits.ts',
			'src/lib/note.ts',
			'src/lib/station.ts',
			'src/lib/engine/places.ts'
		]);
	});

	it.each(SHARED)('$to is byte for byte $from (npm run functions:sync)', ({ from, to }) => {
		expect(read(to)).toBe(read(from));
	});

	it('pins the same node-appwrite as the repo, so the types checked are the ones deployed', () => {
		type Pkg = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
		const fn = JSON.parse(read('appwrite/functions/stations/package.json')) as Pkg;
		const repo = JSON.parse(read('package.json')) as Pkg;
		expect(fn.dependencies?.['node-appwrite']).toMatch(/^\d+\.\d+\.\d+$/);
		expect(repo.devDependencies?.['node-appwrite']).toBe(fn.dependencies?.['node-appwrite']);
	});

	it('refuses packages published less than 7 days ago, like the repo', () => {
		expect(read('appwrite/functions/stations/.npmrc')).toMatch(/^min-release-age=7$/m);
	});

	it('loads in plain Node with only its types stripped, as the runtime runs it', () => {
		// Fails on syntax Node cannot strip (enum, parameter properties), a type
		// imported without `import type`, or an import missing its .ts extension.
		const entry = new URL('appwrite/functions/stations/src/main.ts', root).href;
		const out = execFileSync(
			process.execPath,
			[
				'--input-type=module',
				'-e',
				`const m = await import(${JSON.stringify(entry)}); console.log(typeof m.default);`
			],
			{ encoding: 'utf8' }
		);
		expect(out.trim()).toBe('function');
	});
});
