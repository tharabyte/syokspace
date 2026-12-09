import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import TopBar from './TopBar.svelte';

describe('TopBar while flying', () => {
	const handlers = () => ({
		onNotes: vi.fn(),
		onSomewhere: vi.fn(),
		onSound: vi.fn(),
		onSettings: vi.fn(),
		onYou: vi.fn()
	});

	it('links the brand home', async () => {
		const screen = await render(TopBar, handlers());
		await expect
			.element(screen.getByRole('link', { name: 'syokspace, fly home' }))
			.toHaveAttribute('href', '/');
	});

	it('shows the search field, inert for now', async () => {
		const screen = await render(TopBar, handlers());
		const search = screen.getByRole('searchbox', { name: 'Search' });
		await expect.element(search).toHaveAttribute('placeholder', 'Stars, stations, @people');
		await expect.element(search).toHaveAttribute('readonly');
	});

	it('takes the live search in place of the inert field', async () => {
		const search = createRawSnippet(() => ({
			render: () => '<input role="combobox" aria-label="Search" />'
		}));
		const screen = await render(TopBar, { ...handlers(), search });
		await expect.element(screen.getByRole('combobox', { name: 'Search' })).toBeVisible();
		await expect.element(screen.getByRole('searchbox')).not.toBeInTheDocument();
	});

	it('shows Notes pressed while the feed is open', async () => {
		const screen = await render(TopBar, { ...handlers(), notesOn: true });
		await expect
			.element(screen.getByRole('button', { name: 'Notes' }))
			.toHaveAttribute('aria-pressed', 'true');
	});

	it('shows Sound pressed while music plays, and not pressed otherwise', async () => {
		const screen = await render(TopBar, { ...handlers(), soundOn: true });
		await expect
			.element(screen.getByRole('button', { name: 'Sound' }))
			.toHaveAttribute('aria-pressed', 'true');
		const off = await render(TopBar, handlers());
		await expect
			.element(off.getByRole('button', { name: 'Sound' }).last())
			.toHaveAttribute('aria-pressed', 'false');
	});

	it('says when all sound is muted, and the same button unmutes', async () => {
		const h = handlers();
		const screen = await render(TopBar, { ...h, soundOn: true, muted: true });
		await expect
			.element(screen.getByRole('button', { name: 'Sound', exact: true }))
			.not.toBeInTheDocument();
		const unmute = screen.getByRole('button', { name: 'Sound muted, unmute' });
		// not a music switch while muted: an action
		await expect.element(unmute).not.toHaveAttribute('aria-pressed');
		expect(unmute.element().querySelector('.lucide-volume-x')).not.toBeNull();
		await unmute.click();
		expect(h.onSound).toHaveBeenCalledOnce();
	});

	it('calls back for Notes, Take me somewhere, Sound and You', async () => {
		const h = handlers();
		const screen = await render(TopBar, h);
		await screen.getByRole('button', { name: 'Notes' }).click();
		await screen.getByRole('button', { name: 'Take me somewhere' }).click();
		await screen.getByRole('button', { name: 'Sound' }).click();
		await screen.getByRole('button', { name: 'You', exact: true }).click();
		expect(h.onNotes).toHaveBeenCalledOnce();
		expect(h.onSomewhere).toHaveBeenCalledOnce();
		expect(h.onSound).toHaveBeenCalledOnce();
		expect(h.onYou).toHaveBeenCalledOnce();
	});

	it('has Settings just before You, and calls back for it', async () => {
		const h = handlers();
		const screen = await render(TopBar, h);
		const gear = screen.getByRole('button', { name: 'Settings' });
		await expect.element(gear).toHaveClass('sk-iconbtn', 'sk-iconbtn--glass');
		const you = screen.getByRole('button', { name: 'You', exact: true }).element();
		expect(gear.element().nextElementSibling).toBe(you);
		await gear.click();
		expect(h.onSettings).toHaveBeenCalledOnce();
	});

	it('flies home on the brand, which stays a link for no script', async () => {
		const onHome = vi.fn();
		const screen = await render(TopBar, { ...handlers(), onHome });
		const brand = screen.getByRole('link', { name: 'syokspace, fly home' });
		await expect.element(brand).toHaveAttribute('href', '/');
		const before = location.href;
		await brand.click();
		expect(onHome).toHaveBeenCalledOnce();
		expect(location.href).toBe(before);
	});

	it('names the dot on You when something is new', async () => {
		const screen = await render(TopBar, { ...handlers(), youNew: true });
		await expect
			.element(screen.getByRole('button', { name: 'You, something new' }))
			.toBeInTheDocument();
	});
});

describe('TopBar on arrival', () => {
	it('shows only Sign in', async () => {
		const onSignIn = vi.fn();
		const screen = await render(TopBar, { variant: 'arrive', onSignIn });
		await expect.element(screen.getByRole('searchbox')).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Notes' })).not.toBeInTheDocument();
		await screen.getByRole('button', { name: 'Sign in' }).click();
		expect(onSignIn).toHaveBeenCalledOnce();
	});
});

describe('TopBar with the brand alone', () => {
	it('has no Sign in when nothing listens for it', async () => {
		const screen = await render(TopBar, { variant: 'arrive' });
		await expect
			.element(screen.getByRole('link', { name: 'syokspace, fly home' }))
			.toBeInTheDocument();
		await expect.element(screen.getByRole('button')).not.toBeInTheDocument();
	});
});
