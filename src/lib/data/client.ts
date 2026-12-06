import { Account, Client, Functions, Presences, Realtime, Storage, TablesDB } from 'appwrite';
import { PUBLIC_APPWRITE_ENDPOINT, PUBLIC_APPWRITE_PROJECT_ID } from '$app/env/public';

// The one Appwrite client in the browser. It knows the endpoint and the
// project id, nothing secret: permissions on the server decide what it may do.
// Only modules in src/lib/data/ import this file.
// SvelteKit 3 dropped `$env/static/public`: both variables are declared public
// and static in src/env.ts (defineEnvVars) and read from `$app/env/public`.

export const client = new Client()
	.setEndpoint(PUBLIC_APPWRITE_ENDPOINT)
	.setProject(PUBLIC_APPWRITE_PROJECT_ID);

export const account = new Account(client);
export const tablesDB = new TablesDB(client);
export const storage = new Storage(client);
export const realtime = new Realtime(client);
export const functions = new Functions(client);
export const presences = new Presences(client);
