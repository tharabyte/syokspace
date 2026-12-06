// Brings cells of the generated universe in and out around the ship: the ones nearest first,
// a few per frame within a time budget. The wanted set is worked out again only when the ship
// crosses into another cell, so a quiet frame allocates nothing.

export interface StreamGrid {
	/** cell edge, pc */
	size: number;
	/** cells on each side of the ship's */
	reach: number;
	/** keep only the cells inside a sphere */
	sphere: boolean;
}

interface Want {
	id: string;
	level: number;
	cx: number;
	cy: number;
	cz: number;
	d: number;
}

export class CellStream<C> {
	readonly cells = new Map<string, C>();
	/** the same cells as `cells`, for walking them each frame without an iterator */
	readonly list: C[] = [];
	/** `list[j]`'s id */
	private readonly ids: string[] = [];
	private readonly base: Float64Array;
	private queue: Want[] = [];
	private head = 0;

	constructor(
		private readonly grids: readonly StreamGrid[],
		private readonly make: (level: number, cx: number, cy: number, cz: number) => C,
		private readonly onAdd: (c: C) => void,
		private readonly onRemove: (c: C) => void,
		private readonly now: () => number = () => performance.now()
	) {
		this.base = new Float64Array(grids.length * 3).fill(Number.NaN);
	}

	/** Cells still to build. */
	get pending(): number {
		return this.queue.length - this.head;
	}

	update(x: number, y: number, z: number, budgetMs: number): void {
		let moved = false;
		const b = this.base;
		for (let l = 0; l < this.grids.length; l++) {
			const g = this.grids[l];
			const bx = Math.floor(x / g.size);
			const by = Math.floor(y / g.size);
			const bz = Math.floor(z / g.size);
			if (b[l * 3] !== bx || b[l * 3 + 1] !== by || b[l * 3 + 2] !== bz) {
				b[l * 3] = bx;
				b[l * 3 + 1] = by;
				b[l * 3 + 2] = bz;
				moved = true;
			}
		}
		if (moved) this.plan(x, y, z);
		const t0 = this.now();
		while (this.head < this.queue.length) {
			if (this.now() - t0 > budgetMs) break;
			const w = this.queue[this.head++];
			if (this.cells.has(w.id)) continue;
			const c = this.make(w.level, w.cx, w.cy, w.cz);
			this.cells.set(w.id, c);
			this.list.push(c);
			this.ids.push(w.id);
			this.onAdd(c);
		}
	}

	private plan(x: number, y: number, z: number) {
		const want = new Map<string, Want>();
		this.grids.forEach((g, level) => {
			const bx = Math.floor(x / g.size);
			const by = Math.floor(y / g.size);
			const bz = Math.floor(z / g.size);
			for (let dx = -g.reach; dx <= g.reach; dx++)
				for (let dy = -g.reach; dy <= g.reach; dy++)
					for (let dz = -g.reach; dz <= g.reach; dz++) {
						const cx = bx + dx;
						const cy = by + dy;
						const cz = bz + dz;
						const d =
							Math.hypot(
								(cx + 0.5) * g.size - x,
								(cy + 0.5) * g.size - y,
								(cz + 0.5) * g.size - z
							) / g.size;
						if (g.sphere && d > g.reach + 0.45) continue;
						const id = `${level}:${cx}:${cy}:${cz}`;
						want.set(id, { id, level, cx, cy, cz, d });
					}
		});
		// keep the cells still wanted, in order, and drop the rest
		let kept = 0;
		for (let j = 0; j < this.list.length; j++) {
			const id = this.ids[j];
			const c = this.list[j];
			if (want.has(id)) {
				this.list[kept] = c;
				this.ids[kept++] = id;
			} else {
				this.cells.delete(id);
				this.onRemove(c);
			}
		}
		this.list.length = kept;
		this.ids.length = kept;
		this.queue = [...want.values()].filter((w) => !this.cells.has(w.id)).sort((a, b) => a.d - b.d);
		this.head = 0;
	}

	/** Removes every cell, e.g. when the engine is disposed. */
	clear(): void {
		for (let j = 0; j < this.list.length; j++) this.onRemove(this.list[j]);
		this.cells.clear();
		this.list.length = 0;
		this.ids.length = 0;
		this.queue = [];
		this.head = 0;
		this.base.fill(Number.NaN);
	}
}
