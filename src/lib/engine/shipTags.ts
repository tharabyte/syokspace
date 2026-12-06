// Ship tags: a traveller's name over their ship, as DOM buttons in the label layer, styled by
// the design system's sk-shiptag classes. Each frame the engine places the ships it picked;
// buttons are pooled and only touched when something changed. Tapping one follows that ship.
import { messages } from '#lib/i18n/messages.ts';
import type { ShipNow } from './ships.ts';

interface Slot {
	el: HTMLButtonElement;
	name: Text;
	/** '' while hidden */
	id: string;
	/** the ship under it when pressed: tags are reordered each frame, so a tap keeps its ship */
	pressed: string;
	label: string;
	hue: number;
	following: boolean;
	tx: number;
	ty: number;
}

export class ShipTags {
	private readonly pool: Slot[] = [];
	private n = 0;

	constructor(
		private readonly root: HTMLElement,
		private readonly onPick: (id: string) => void
	) {}

	begin(): void {
		this.n = 0;
	}

	/** A tag for `ship`, centred above screen point (x, y). */
	place(ship: ShipNow, x: number, y: number, following: boolean): void {
		if (this.n === this.pool.length) this.pool.push(this.slot());
		const s = this.pool[this.n++];
		if (s.id === '') s.el.style.display = '';
		s.id = ship.id;
		if (s.label !== ship.name) {
			s.label = ship.name;
			s.name.data = ship.name;
			s.el.setAttribute('aria-label', messages.followName(ship.name));
		}
		if (s.hue !== ship.hue) {
			s.hue = ship.hue;
			s.el.style.setProperty('--h', String(ship.hue));
		}
		if (s.following !== following) {
			s.following = following;
			s.el.classList.toggle('sk-shiptag--following', following);
			s.el.setAttribute('aria-pressed', String(following));
		}
		const tx = Math.round(x);
		const ty = Math.round(y);
		if (tx !== s.tx || ty !== s.ty) {
			s.tx = tx;
			s.ty = ty;
			s.el.style.transform = `translate3d(${tx}px, ${ty}px, 0) translate(-50%, -130%)`;
		}
	}

	/** Hides the tags not placed since begin(). */
	commit(): void {
		for (let i = this.n; i < this.pool.length; i++) {
			const s = this.pool[i];
			if (s.id === '') continue;
			s.id = '';
			// the class sets display, so the hidden attribute would not hide it
			s.el.style.display = 'none';
		}
	}

	private slot(): Slot {
		const el = document.createElement('button');
		el.type = 'button';
		el.className = 'sk-shiptag';
		el.style.left = '0';
		el.style.top = '0';
		el.style.display = 'none';
		// the label layer lets pointers through to the sky; a tag takes them
		el.style.pointerEvents = 'auto';
		el.setAttribute('aria-pressed', 'false');
		const dot = document.createElement('i');
		const b = document.createElement('b');
		const name = document.createTextNode('');
		b.append(name);
		el.append(dot, b);
		const slot: Slot = {
			el,
			name,
			id: '',
			pressed: '',
			label: '',
			hue: Number.NaN,
			following: false,
			tx: Number.NaN,
			ty: Number.NaN
		};
		el.addEventListener('pointerdown', () => (slot.pressed = slot.id));
		el.addEventListener('click', (e) => {
			e.stopPropagation();
			// a keyboard press has no pointerdown: it takes the ship shown now
			const id = slot.pressed || slot.id;
			slot.pressed = '';
			if (id) this.onPick(id);
		});
		this.root.appendChild(el);
		return slot;
	}

	dispose(): void {
		for (const s of this.pool) s.el.remove();
		this.pool.length = 0;
	}
}
