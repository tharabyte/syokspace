import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// The `permissions` project: tests that act on a real Appwrite project as
// throwaway people. Kept out of vite.config.ts so `vitest run` never reaches
// Appwrite; run only by `npm run test:permissions` (docs/testing.md).
// The key and project come from the gitignored .env.develop (chmod 600) in the
// project root; a value already set in the shell wins.
for (const [name, value] of Object.entries(
	loadEnv('develop', process.cwd(), ['APPWRITE_', 'PUBLIC_APPWRITE_'])
)) {
	process.env[name] ??= value;
}

if (!process.env.APPWRITE_API_KEY) {
	console.warn(
		'permissions: skipped, APPWRITE_API_KEY is not set. Set it to a develop-project key ' +
			'(users.read, users.write, rows.read, rows.write, files.read, files.write) in .env.develop and run `npm run test:permissions` again.'
	);
}

export default defineConfig({
	test: {
		name: 'permissions',
		environment: 'node',
		include: ['tests/permissions/**/*.test.ts'],
		expect: { requireAssertions: true },
		// Each test makes a few real requests, a function run among them.
		testTimeout: 60_000,
		hookTimeout: 60_000,
		// One file at a time: they share one project and its unique handles.
		fileParallelism: false
	}
});
