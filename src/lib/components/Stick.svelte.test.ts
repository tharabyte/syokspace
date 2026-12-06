import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Stick from './Stick.svelte';
import '#lib/styles/app.css';

type Steer = (x: number, y: number) => void;
const last = (fn: ReturnType<typeof vi.fn<Steer>>) => fn.mock.lastCall as Parameters<Steer>;

/** Fire a pointer event at a point relative to the stick's centre. */
function pointer(el: Element, type: string, dx = 0, dy = 0) {
	const r = el.getBoundingClientRect();
	el.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			pointerId: 7,
			isPrimary: true,
			clientX: r.left + r.width / 2 + dx,
			clientY: r.top + r.height / 2 + dy
		})
	);
}

describe('Stick', () => {
	it('is named for what it does', async () => {
		const screen = await render(Stick, { onSteer: () => {} });
		await expect.element(screen.getByRole('img', { name: 'Thumb stick to steer' })).toBeVisible();
	});

	it('reports right and up as positive while dragged', async () => {
		const onSteer = vi.fn<Steer>();
		const screen = await render(Stick, { onSteer });
		const el = screen.getByRole('img').element();
		const half = el.getBoundingClientRect().width / 2;
		pointer(el, 'pointerdown', half / 2, 0);
		const [x, y] = last(onSteer);
		expect(x).toBeCloseTo(0.5, 1);
		expect(y).toBeCloseTo(0, 5);
		pointer(el, 'pointermove', 0, -half / 2);
		const [x2, y2] = last(onSteer);
		expect(x2).toBeCloseTo(0, 5);
		expect(y2).toBeCloseTo(0.5, 1);
	});

	it('clamps a drag past the rim to a length of 1', async () => {
		const onSteer = vi.fn<Steer>();
		const screen = await render(Stick, { onSteer });
		const el = screen.getByRole('img').element();
		pointer(el, 'pointerdown');
		pointer(el, 'pointermove', 500, 500);
		const [x, y] = last(onSteer);
		expect(Math.hypot(x, y)).toBeCloseTo(1, 5);
		expect(x).toBeCloseTo(Math.SQRT1_2, 5);
		expect(y).toBeCloseTo(-Math.SQRT1_2, 5);
	});

	it('ignores moves when not held', async () => {
		const onSteer = vi.fn<Steer>();
		const screen = await render(Stick, { onSteer });
		pointer(screen.getByRole('img').element(), 'pointermove', 20, 20);
		expect(onSteer).not.toHaveBeenCalled();
	});

	it('returns to 0,0 on release', async () => {
		const onSteer = vi.fn<Steer>();
		const screen = await render(Stick, { onSteer });
		const el = screen.getByRole('img').element();
		pointer(el, 'pointerdown', 30, 30);
		pointer(el, 'pointerup', 30, 30);
		expect(onSteer).toHaveBeenLastCalledWith(0, 0);
		onSteer.mockClear();
		pointer(el, 'pointermove', 10, 10);
		expect(onSteer).not.toHaveBeenCalled();
	});

	it('returns to 0,0 when the touch is cancelled', async () => {
		const onSteer = vi.fn<Steer>();
		const screen = await render(Stick, { onSteer });
		const el = screen.getByRole('img').element();
		pointer(el, 'pointerdown', 30, 0);
		pointer(el, 'pointercancel');
		expect(onSteer).toHaveBeenLastCalledWith(0, 0);
	});
});
