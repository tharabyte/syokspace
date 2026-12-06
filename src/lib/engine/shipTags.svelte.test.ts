import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShipNow } from './ships.ts';
import { ShipTags } from './shipTags.ts';

let root: HTMLDivElement;
let picked: string[];
let tags: ShipTags;

const ship = (id: string, name: string, hue = 200): ShipNow => ({
	id,
	name,
	hue,
	now: new Vector3()
});

beforeEach(() => {
	root = document.createElement('div');
	document.body.appendChild(root);
	picked = [];
	tags = new ShipTags(root, (id) => picked.push(id));
});

afterEach(() => {
	tags.dispose();
	root.remove();
});

const shown = () =>
	[...root.querySelectorAll<HTMLButtonElement>('.sk-shiptag')].filter(
		(el) => el.style.display !== 'none'
	);

describe('ShipTags', () => {
	it('puts a tag on each ship placed, in its colour, named for it', () => {
		tags.begin();
		tags.place(ship('aina', 'Aina', 200), 100, 50, false);
		tags.place(ship('dan', 'Daniel', 330), 300, 80, false);
		tags.commit();
		const [a, d] = shown();
		expect(a.textContent).toBe('Aina');
		expect(a.getAttribute('aria-label')).toBe('Follow Aina');
		expect(a.style.getPropertyValue('--h')).toBe('200');
		expect(d.style.getPropertyValue('--h')).toBe('330');
		expect(a.style.transform).toContain('translate3d(100px, 50px, 0px)');
	});

	it('marks the ship you follow, and says so', () => {
		tags.begin();
		tags.place(ship('aina', 'Aina'), 0, 0, true);
		tags.commit();
		const [a] = shown();
		expect(a.classList.contains('sk-shiptag--following')).toBe(true);
		expect(a.getAttribute('aria-pressed')).toBe('true');
	});

	it('hides tags no longer placed, and reuses them', () => {
		tags.begin();
		tags.place(ship('aina', 'Aina'), 0, 0, false);
		tags.place(ship('dan', 'Daniel'), 0, 0, false);
		tags.commit();
		tags.begin();
		tags.place(ship('cy', 'Cyra'), 0, 0, false);
		tags.commit();
		expect(shown().map((el) => el.textContent)).toEqual(['Cyra']);
		expect(root.querySelectorAll('.sk-shiptag')).toHaveLength(2);
	});

	it('says which ship was tapped', () => {
		tags.begin();
		tags.place(ship('aina', 'Aina'), 0, 0, false);
		tags.commit();
		const click = vi.fn();
		root.addEventListener('click', click);
		shown()[0].click();
		expect(picked).toEqual(['aina']);
	});

	// Fails if a tag handed to another ship between press and release follows the wrong one.
	it('follows the ship that was under the finger when it pressed', () => {
		tags.begin();
		tags.place(ship('aina', 'Aina'), 0, 0, false);
		tags.place(ship('dan', 'Daniel'), 0, 0, false);
		tags.commit();
		const first = shown()[0];
		first.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		tags.begin();
		tags.place(ship('dan', 'Daniel'), 0, 0, false);
		tags.place(ship('aina', 'Aina'), 0, 0, false);
		tags.commit();
		first.click();
		expect(picked).toEqual(['aina']);
	});
});
