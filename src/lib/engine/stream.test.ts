import { describe, expect, it } from 'vitest';
import { CellStream } from './stream.ts';

type Cell = { id: string; level: number; c: [number, number, number] };

function setup(budgetCells = Infinity) {
	const added: Cell[] = [];
	const removed: Cell[] = [];
	let built = 0;
	let clock = 0;
	const s = new CellStream<Cell>(
		[{ size: 10, reach: 1, sphere: false }],
		(level, cx, cy, cz) => {
			built++;
			clock += 1;
			return { id: `${cx}:${cy}:${cz}`, level, c: [cx, cy, cz] };
		},
		(c) => added.push(c),
		(c) => removed.push(c),
		() => (built >= budgetCells ? clock + 1e9 : clock)
	);
	return { s, added, removed, built: () => built };
}

describe('streaming generated cells', () => {
	// Fails if the cells around the ship are not all made.
	it('makes every cell around the ship, the one it is in first', () => {
		const { s, added } = setup();
		s.update(5, 5, 5, 1e9);
		expect(added).toHaveLength(27);
		expect(added[0].c).toEqual([0, 0, 0]);
	});

	// Fails if moving inside a cell rebuilds or re-adds cells (wasted frames).
	it('does nothing new while the ship stays in its cell', () => {
		const { s, added } = setup();
		s.update(5, 5, 5, 1e9);
		s.update(6, 4, 9, 1e9);
		expect(added).toHaveLength(27);
	});

	// Fails if cells left behind stay in the scene (memory grows as you fly).
	it('removes cells the ship has left behind', () => {
		const { s, removed } = setup();
		s.update(5, 5, 5, 1e9);
		s.update(15, 5, 5, 1e9);
		expect(removed).toHaveLength(9);
		expect(removed.every((c) => c.c[0] === -1)).toBe(true);
		expect(s.cells.size).toBe(27);
	});

	// Fails if a frame builds past its time budget (the sky would stutter).
	it('spreads the work over frames', () => {
		const { s, added } = setup(4);
		s.update(5, 5, 5, 0.5);
		expect(added.length).toBeLessThan(27);
		expect(s.pending).toBeGreaterThan(0);
	});

	// Fails if `list` (walked each frame instead of the Map) drifts from `cells` on add, remove or
	// clear: the sky would search cells that are gone or miss ones that are there.
	it('keeps the frame list in step with the cells', () => {
		const { s, removed } = setup();
		const same = () => {
			expect(s.list).toHaveLength(s.cells.size);
			expect(new Set(s.list)).toEqual(new Set(s.cells.values()));
		};
		s.update(5, 5, 5, 1e9);
		same();
		s.update(15, 5, 5, 1e9);
		same();
		expect(s.list.some((c) => removed.includes(c))).toBe(false);
		s.update(15, 25, -5, 1e9);
		same();
		s.clear();
		same();
		expect(s.list).toHaveLength(0);
	});
});
