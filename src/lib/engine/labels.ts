// Star labels: DOM elements in one layer, positioned by the engine, styled by the design
// system's sk-starlabel classes. Each frame the engine offers candidates; the brightest that do
// not overlap are shown. Elements are pooled and only touched when something changed.
// Station labels are the same, with sk-starlabel--station, and take taps (star labels let them
// through to the sky).

const CAPACITY = 512;
/** most labels on screen at once */
export const MAX_SHOWN = 26;
/** a label this close to another one already placed is skipped, px */
const GAP_X = 90;
const GAP_Y = 22;

interface Slot {
	el: HTMLElement;
	text: Text;
	key: string;
	name: string;
	strong: boolean;
	station: boolean;
	/** the station under it when pressed: labels are reordered each frame, so a tap keeps it */
	pressed: string;
	tx: number;
	ty: number;
}

export class LabelLayer {
	private readonly keys: string[] = new Array<string>(CAPACITY).fill('');
	private readonly names: string[] = new Array<string>(CAPACITY).fill('');
	private readonly xs = new Float32Array(CAPACITY);
	private readonly ys = new Float32Array(CAPACITY);
	private readonly scores = new Float32Array(CAPACITY);
	private readonly strong = new Uint8Array(CAPACITY);
	private readonly station = new Uint8Array(CAPACITY);
	/** candidate indices, kept sorted: strong first, then brightest */
	private readonly order = new Int32Array(CAPACITY);
	private n = 0;
	private readonly placed = new Int32Array(MAX_SHOWN);
	private readonly pool: Slot[] = [];

	constructor(
		private readonly root: HTMLElement,
		/** a station label was tapped */
		private readonly onPick: (key: string) => void = () => {}
	) {}

	begin(): void {
		this.n = 0;
	}

	/**
	 * Offers a label at screen point (x, y). Lower `score` is brighter; only strong labels
	 * (selected, flying to) or scores under the threshold are kept. A `station` label takes taps.
	 */
	offer(
		key: string,
		name: string,
		x: number,
		y: number,
		score: number,
		strong: boolean,
		station = false
	): void {
		if (!strong && !(score < 1.9)) return;
		if (this.n >= CAPACITY) return;
		for (let k = 0; k < this.n; k++) if (this.keys[this.order[k]] === key) return;
		const i = this.n++;
		this.keys[i] = key;
		this.names[i] = name;
		this.xs[i] = x;
		this.ys[i] = y;
		this.scores[i] = score;
		this.strong[i] = strong ? 1 : 0;
		this.station[i] = station ? 1 : 0;
		// insertion into the sorted order
		let k = i;
		while (k > 0 && this.before(i, this.order[k - 1])) {
			this.order[k] = this.order[k - 1];
			k--;
		}
		this.order[k] = i;
	}

	private before(a: number, b: number): boolean {
		if (this.strong[a] !== this.strong[b]) return this.strong[a] > this.strong[b];
		return this.scores[a] < this.scores[b];
	}

	/** Shows the chosen labels. Labels inside `avoid` (the ship on screen) are left out unless strong. */
	commit(avoidX: number, avoidY: number, avoidW: number, avoidH: number): void {
		let shown = 0;
		for (let k = 0; k < this.n && shown < MAX_SHOWN; k++) {
			const i = this.order[k];
			const x = this.xs[i];
			const y = this.ys[i];
			if (!this.strong[i]) {
				if (Math.abs(x + 40 - avoidX) < avoidW + 40 && Math.abs(y - avoidY) < avoidH) continue;
				let clash = false;
				for (let q = 0; q < shown && !clash; q++) {
					const j = this.placed[q];
					clash = Math.abs(this.xs[j] - x) < GAP_X && Math.abs(this.ys[j] - y) < GAP_Y;
				}
				if (clash) continue;
			}
			this.placed[shown++] = i;
		}
		while (this.pool.length < shown) this.pool.push(this.slot());
		for (let s = 0; s < this.pool.length; s++) {
			const slot = this.pool[s];
			if (s >= shown) {
				if (slot.key !== '') {
					slot.key = '';
					// the class sets display, so the hidden attribute would not hide it
					slot.el.style.display = 'none';
				}
				continue;
			}
			const i = this.placed[s];
			if (slot.key === '') slot.el.style.display = '';
			slot.key = this.keys[i];
			if (slot.name !== this.names[i]) {
				slot.name = this.names[i];
				slot.text.data = slot.name;
			}
			const strong = this.strong[i] === 1;
			if (slot.strong !== strong) {
				slot.strong = strong;
				slot.el.classList.toggle('sk-starlabel--selected', strong);
				slot.tx = Number.NaN;
			}
			const station = this.station[i] === 1;
			if (slot.station !== station) {
				slot.station = station;
				const el = slot.el;
				el.classList.toggle('sk-starlabel--station', station);
				// the class lets pointers through to the sky; a station label takes them
				el.style.pointerEvents = station ? 'auto' : '';
				if (station) {
					el.setAttribute('role', 'button');
					el.tabIndex = 0;
				} else {
					el.removeAttribute('role');
					el.removeAttribute('tabindex');
				}
			}
			const tx = Math.round(this.xs[i]);
			const ty = Math.round(this.ys[i]);
			if (tx !== slot.tx || ty !== slot.ty) {
				slot.tx = tx;
				slot.ty = ty;
				// the dot sits on the star: shift left by half the dot, up by half the label
				slot.el.style.transform = `translate3d(${tx}px, ${ty}px, 0) translate(${strong ? -5 : -3}px, -50%)`;
			}
		}
	}

	private slot(): Slot {
		const el = document.createElement('span');
		el.className = 'sk-starlabel';
		el.style.left = '0';
		el.style.top = '0';
		el.style.display = 'none';
		const dot = document.createElement('i');
		dot.className = 'sk-starlabel__dot';
		const text = document.createTextNode('');
		el.append(dot, text);
		this.root.appendChild(el);
		const slot: Slot = {
			el,
			text,
			key: '',
			name: '',
			strong: false,
			station: false,
			pressed: '',
			tx: Number.NaN,
			ty: Number.NaN
		};
		const pick = () => {
			// a keyboard press has no pointerdown: it takes the station shown now
			const key = slot.pressed || (slot.station ? slot.key : '');
			slot.pressed = '';
			if (key) this.onPick(key);
		};
		el.addEventListener('pointerdown', () => (slot.pressed = slot.station ? slot.key : ''));
		el.addEventListener('click', (e) => {
			e.stopPropagation();
			pick();
		});
		el.addEventListener('keydown', (e) => {
			if (e.key !== 'Enter' && e.key !== ' ') return;
			e.preventDefault();
			pick();
		});
		return slot;
	}

	dispose(): void {
		for (const s of this.pool) s.el.remove();
		this.pool.length = 0;
	}
}
