import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGUE } from './catalogue.ts';

const meta = (file: string) =>
	JSON.parse(readFileSync(new URL(`../../static/data/${file}`, import.meta.url), 'utf8')) as {
		count: number;
	};

describe('catalogue counts shown on the welcome screen', () => {
	it('match the star data', () => expect(CATALOGUE.stars).toBe(meta('meta.json').count));
	it('match the galaxy data', () => expect(CATALOGUE.galaxies).toBe(meta('galaxies.json').count));
});
