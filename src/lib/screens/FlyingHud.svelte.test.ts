import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FlyingHud from './FlyingHud.svelte';
import '#lib/styles/app.css';

const props = () => ({
	where: { near: 'Near Vega', sub: '25 ly from the Sun' },
	flight: { mode: 'cruising' as const, reading: '0.6 ly a second', throttle: 0.6 },
	onSteer: vi.fn(),
	onThrottle: vi.fn(),
	onStop: vi.fn(),
	onSomewhere: vi.fn(),
	onNotes: vi.fn(),
	onWrite: vi.fn(),
	onSound: vi.fn(),
	onSettings: vi.fn(),
	onYou: vi.fn()
});

/** A phone-sized box for the screen to fill, as the route's 100dvh would. */
function frame() {
	const box = document.createElement('div');
	box.style.cssText = 'width: 390px; height: 844px';
	document.body.append(box);
	return box;
}

describe('FlyingHud', () => {
	it('puts where you are, the flight pad and the stick on screen', async () => {
		const screen = await render(FlyingHud, { target: frame(), props: props() });
		await expect.element(screen.getByRole('group', { name: 'Where you are' })).toBeVisible();
		await expect.element(screen.getByRole('slider', { name: 'Throttle' })).toBeVisible();
		await expect.element(screen.getByRole('img', { name: 'Thumb stick to steer' })).toBeVisible();
	});

	it('wires the dock and the flight pad on a phone', async () => {
		const p = props();
		const screen = await render(FlyingHud, { target: frame(), props: p });
		await screen.getByRole('navigation').getByRole('button', { name: 'Somewhere' }).click();
		await screen.getByRole('navigation').getByRole('button', { name: 'Write' }).click();
		await screen.getByRole('button', { name: 'Stop' }).click();
		expect(p.onSomewhere).toHaveBeenCalledOnce();
		expect(p.onWrite).toHaveBeenCalledOnce();
		expect(p.onStop).toHaveBeenCalledOnce();
	});

	it('opens Settings from the gear and flies home from the brand', async () => {
		const onSettings = vi.fn();
		const onHome = vi.fn();
		const screen = await render(FlyingHud, {
			target: frame(),
			props: { ...props(), onSettings, onHome }
		});
		await screen.getByRole('button', { name: 'Settings' }).click();
		expect(onSettings).toHaveBeenCalledOnce();
		await screen.getByRole('link', { name: 'syokspace, fly home' }).click();
		expect(onHome).toHaveBeenCalledOnce();
	});

	it('shows sound muted in the top bar, and the button unmutes', async () => {
		const onSound = vi.fn();
		const screen = await render(FlyingHud, {
			target: frame(),
			props: { ...props(), onSound, muted: true }
		});
		// the sound button shows from tablet up; the frame is a phone, so look past layout
		const unmute = screen.getByRole('button', { name: 'Sound muted, unmute', includeHidden: true });
		await expect.element(unmute).toBeInTheDocument();
		(unmute.element() as HTMLElement).click();
		expect(onSound).toHaveBeenCalledOnce();
	});

	it('shows a toast only when given one', async () => {
		const p = props();
		const screen = await render(FlyingHud, { target: frame(), props: p });
		await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
		const onToastAction = vi.fn();
		await screen.rerender({
			toast: { text: 'Autopilot engaged. Heading to Altair.', action: 'Stop' },
			onToastAction
		});
		await expect
			.element(screen.getByRole('status').getByText('Autopilot engaged. Heading to Altair.'))
			.toBeVisible();
		await screen.getByRole('status').getByRole('button', { name: 'Stop' }).click();
		expect(onToastAction).toHaveBeenCalledOnce();
	});

	it('shows a link you carry in the links colour, its target in bold', async () => {
		const screen = await render(FlyingHud, {
			target: frame(),
			props: {
				...props(),
				toast: {
					text: { before: 'Your next note links to ', strong: "Aina's note on Vega", after: '' },
					action: 'Drop',
					variant: 'link'
				}
			}
		});
		await expect.element(screen.getByRole('status')).toHaveClass('sk-toast--link');
		expect(screen.container.querySelector('.sk-toast b')?.textContent).toBe("Aina's note on Vega");
	});

	it('makes room for an open panel: on a phone the sheet covers the HUD', async () => {
		const panel = createRawSnippet(() => ({
			render: () => `<section class="sk-panel" aria-label="You"><button>Sign out</button></section>`
		}));
		const screen = await render(FlyingHud, { target: frame(), props: { ...props(), panel } });
		await expect.element(screen.getByRole('region', { name: 'You' })).toBeVisible();
		await screen.getByRole('button', { name: 'Sign out' }).click();
		await expect
			.element(screen.getByRole('slider', { name: 'Throttle', includeHidden: true }))
			.not.toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'You', exact: true })).toBeVisible();
	});

	it('puts the live search in the top bar, and shows the feed open in the dock', async () => {
		const search = createRawSnippet(() => ({
			render: () => '<input role="combobox" aria-label="Search" />'
		}));
		const screen = await render(FlyingHud, {
			target: frame(),
			props: { ...props(), search, active: 'notes' as const }
		});
		await expect.element(screen.getByRole('combobox', { name: 'Search' })).toBeVisible();
		await expect
			.element(screen.getByRole('navigation').getByRole('button', { name: 'Notes' }))
			.toHaveAttribute('aria-pressed', 'true');
	});
});
