import { dev } from '$app/env';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// A gallery for screenshots while building; it does not exist in a built app.
export const load: PageLoad = () => {
	if (!dev) error(404, 'Not found');
};
