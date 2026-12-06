import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LabelLayer, MAX_SHOWN } from './labels.ts';

/** commit() arguments that keep no part of the screen clear for the ship */
const NO_SHIP = [0, 0, -1e9, -1e9] as const;

let root: HTMLElement;
let layer: LabelLayer;

beforeEach(() => {
	root = document.createElement('div');
	root.style.cssText = 'position: relative; width: 1200px; height: 800px';
	document.body.appendChild(root);
	layer = new LabelLayer(root);
});

afterEach(() => {
	layer.dispose();
	root.remove();
});

/** The names on screen, in the order the layer placed them. */
function shown(): string[] {
	return Array.from(root.children)
		.filter((el) => (el as HTMLElement).style.display !== 'none')
		.map((el) => el.textContent ?? '');
}

/** Offers labels spread far apart so none overlap: [name, score, strong?]. */
function frame(labels: [name: string, score: number, strong?: boolean][]) {
	layer.begin();
	labels.forEach(([name, score, strong = false], i) =>
		layer.offer(
			`star:${name}`,
			name,
			100 + (i % 10) * 200,
			50 + Math.floor(i / 10) * 60,
			score,
			strong
		)
	);
	layer.commit(...NO_SHIP);
}

describe('star labels', () => {
	// Fails if overlapping labels are both drawn (names printed over each other) or if the
	// fainter one wins the place.
	it('drops a fainter label that would overlap a brighter one', () => {
		layer.begin();
		layer.offer('star:a', 'Bright', 100, 100, 0.2, false);
		layer.offer('star:b', 'Faint close by', 150, 110, 1, false);
		layer.offer('star:c', 'Faint far away', 400, 100, 1, false);
		layer.commit(...NO_SHIP);
		expect(shown()).toEqual(['Bright', 'Faint far away']);
	});

	// Fails if a strong label (selected or flown to) can be pushed off screen by a brighter star.
	it('never drops a strong label for overlapping', () => {
		layer.begin();
		layer.offer('star:a', 'Bright', 100, 100, 0.1, false);
		layer.offer('star:s', 'Selected', 110, 105, -99, true);
		layer.commit(...NO_SHIP);
		expect(shown()).toEqual(['Selected']);
		expect(root.querySelector('.sk-starlabel--selected')?.textContent).toBe('Selected');
	});

	// Fails if labels are placed in offer order instead of strong first, then brightest.
	it('places strong labels first, then the brightest', () => {
		frame([
			['Dim', 1.5],
			['Brightest', 0.1],
			['Chosen', 5, true],
			['Middle', 0.8]
		]);
		expect(shown()).toEqual(['Chosen', 'Brightest', 'Middle', 'Dim']);
	});

	// Fails if faint stars past the threshold, or the same key offered twice, get labels.
	it('skips faint stars and repeated keys', () => {
		layer.begin();
		layer.offer('star:a', 'Vega', 100, 100, 0.5, false);
		layer.offer('star:a', 'Vega again', 600, 100, 0.4, false);
		layer.offer('star:b', 'Too faint', 900, 100, 1.9, false);
		layer.commit(...NO_SHIP);
		expect(shown()).toEqual(['Vega']);
	});

	// Fails if labels are drawn over the ship (unless strong).
	it('keeps ordinary labels off the ship', () => {
		layer.begin();
		layer.offer('star:a', 'Under the ship', 600, 400, 0.1, false);
		layer.offer('star:s', 'Selected under the ship', 600, 450, -99, true);
		layer.offer('star:b', 'Elsewhere', 100, 100, 0.5, false);
		layer.commit(600, 420, 80, 40);
		expect(shown()).toEqual(['Selected under the ship', 'Elsewhere']);
	});

	// Fails if MAX_SHOWN stops capping the layer (a crowded sky fills with text and the frame
	// slows), or if the cap keeps the wrong ones instead of the brightest.
	it(`shows at most ${MAX_SHOWN}, the brightest`, () => {
		const offers: [string, number][] = [];
		for (let i = 0; i < MAX_SHOWN + 14; i++) offers.push([`S${i}`, 1.8 - i * 0.04]);
		frame(offers);
		const names = shown();
		expect(names).toHaveLength(MAX_SHOWN);
		expect(names[0]).toBe(`S${MAX_SHOWN + 13}`);
		expect(names).not.toContain('S0');
	});

	// Fails if a frame makes new elements after warm-up (garbage and layout every frame), or if a
	// frame where nothing changed still rewrites a label's text or shows and hides it.
	it('reuses its elements and leaves the DOM alone when nothing changed', () => {
		const many: [string, number][] = [];
		for (let i = 0; i < MAX_SHOWN; i++) many.push([`A${i}`, i * 0.05]);
		frame(many);
		const pool = Array.from(root.children);
		expect(pool).toHaveLength(MAX_SHOWN);

		// fewer labels, then different ones, then full again: always the same elements
		frame([['B0', 0.3]]);
		expect(shown()).toEqual(['B0']);
		const other: [string, number][] = [];
		for (let i = 0; i < MAX_SHOWN; i++) other.push([`C${i}`, i * 0.05]);
		frame(other);
		expect(shown()).toHaveLength(MAX_SHOWN);
		expect(Array.from(root.children)).toEqual(pool);
		pool.forEach((el, i) => expect(el).toBe(root.children[i]));

		const watch = new MutationObserver(() => {});
		watch.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
		frame(other);
		expect(watch.takeRecords()).toHaveLength(0);
		watch.disconnect();
	});

	// Fails if dispose leaves label elements behind in the page.
	it('removes its elements on dispose', () => {
		frame([['A', 0.1]]);
		expect(root.children.length).toBeGreaterThan(0);
		layer.dispose();
		expect(root.children).toHaveLength(0);
	});
});
