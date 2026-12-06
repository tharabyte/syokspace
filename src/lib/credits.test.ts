import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREDITS, creditParts, type CreditItem } from './credits.ts';

// Every row of docs/credits is shown in Credits (Settings, Help): a row added
// to a doc and not here fails.

/** The body rows of the markdown tables in a credits doc, as cells. */
function rows(doc: string): string[][] {
	return readFileSync(`docs/credits/${doc}`, 'utf8')
		.split('\n')
		.filter((line) => line.startsWith('|') && !/^\|[-\s|]+\|$/.test(line))
		.map((line) =>
			line
				.slice(1, -1)
				.split('|')
				.map((cell) => cell.trim())
		)
		.filter((cells) => !['What', 'Kind', 'File'].includes(cells[0]));
}

/** The address of the first markdown link in a cell. */
const hrefIn = (cell: string) => cell.match(/\]\((https?:[^)]+)\)/)?.[1];
const all = (list: readonly CreditItem[]) => list.map((c) => `${c.what} by ${c.by}`);

describe('credits', () => {
	it('has every ship and station model in docs/credits/models.md, with its author and page', () => {
		const models = rows('models.md');
		expect(models.length).toBeGreaterThan(0);
		for (const [kind, model, author, source] of models) {
			const list = kind === 'Ship' ? CREDITS.ships : CREDITS.stations;
			const credit = list.find((c) => c.what === model);
			expect(credit, `${model} is credited`).toBeDefined();
			expect(credit?.by).toBe(author);
			expect(credit?.href).toBe(hrefIn(source));
			expect(credit?.licence).toBe('CC BY 4.0');
		}
		expect(CREDITS.ships.length + CREDITS.stations.length).toBe(models.length);
	});

	it('has every track in docs/credits/music.md by its title and author', () => {
		const tracks = rows('music.md');
		expect(tracks.length).toBe(4);
		for (const [, title, by] of tracks) expect(all(CREDITS.music)).toContain(`${title} by ${by}`);
		expect(CREDITS.music.length).toBe(tracks.length);
	});

	it('shows the credit and the terms of every source in docs/credits/data.md', () => {
		const sources = rows('data.md');
		expect(sources.length).toBeGreaterThan(0);
		for (const [, source, shown, licence] of sources) {
			const credit = CREDITS.sky.find((c) => c.by === shown);
			expect(credit, `${shown} is credited`).toBeDefined();
			expect(credit?.licence).toBe(licence);
			const href = hrefIn(source);
			if (href) expect(credit?.href).toBe(href);
		}
		expect(CREDITS.sky.length).toBe(sources.length);
	});

	it('words a credit as what it is about, who made it, where from and a note', () => {
		const kestrel = CREDITS.ships.find((c) => c.what === 'Space Fighter')!;
		expect(creditParts(kestrel)).toEqual([
			'Comrade1280',
			{ href: kestrel.href, label: 'Sketchfab' },
			'flown as the Kestrel'
		]);
		const hyg = CREDITS.sky[0];
		expect(creditParts(hyg)[0]).toBe('Stars');
	});
});
