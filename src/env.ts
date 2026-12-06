// Environment variables the app reads (SvelteKit 3: imported from $app/env/public or private).
// The endpoint and project ID are public; the Appwrite API key is never declared public.
import { defineEnvVars } from '@sveltejs/kit/env';

const orDefault = (fallback: string) => (value: string | undefined) => value || fallback;

export const variables = defineEnvVars({
	PUBLIC_APPWRITE_ENDPOINT: {
		public: true,
		static: true,
		schema: orDefault('https://sgp.cloud.appwrite.io/v1'),
		description: 'Appwrite API endpoint (Singapore)'
	},
	PUBLIC_APPWRITE_PROJECT_ID: {
		public: true,
		static: true,
		schema: orDefault('6b14b7ea001781a2325a'),
		description: 'Appwrite project ID (develop)'
	}
});
