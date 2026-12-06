import { describe, expect, it, vi } from 'vitest';
import type { ShipMark } from '#lib/engine/api.ts';
import type { Flyer, ShipState } from '#lib/data/presence.ts';
import type { ProfileRow } from '#lib/data/types.ts';
import {
	PUBLISH_MS,
	STILL_EVERY_MS,
	Travellers,
	type TravellersDeps
} from './travellers.svelte.ts';

const flyer = (userId: string, p: Flyer['p'] = [1, 2, 3], v: Flyer['v'] = [0, 0, 0]): Flyer => ({
	userId,
	p,
	v,
	at: 0
});

const profile = (id: string, name: string, hue: number) =>
	({
		$id: id,
		name,
		hue,
		handle: name.toLowerCase(),
		ship: 'kestrel',
		showPath: false
	}) as ProfileRow;

function setup(listed: Flyer[] | 'later' = []) {
	let onFlyer: (f: Flyer) => void = () => {};
	let onGone: (id: string) => void = () => {};
	const stopWatching = vi.fn();
	const deps = {
		listFlying: vi.fn(() => Promise.resolve(listed === 'later' ? [] : listed)),
		watchFlying: vi.fn((a: (f: Flyer) => void, b: (id: string) => void) => {
			onFlyer = a;
			onGone = b;
			return stopWatching;
		}),
		fly: vi.fn<(me: string, state: ShipState) => Promise<void>>(() => Promise.resolve()),
		land: vi.fn<(me: string) => Promise<void>>(() => Promise.resolve()),
		getProfiles: vi.fn((ids: readonly string[]) =>
			Promise.resolve(
				new Map(
					ids
						.filter((id) => id !== 'nobody')
						.map((id) => [id, profile(id, id[0].toUpperCase() + id.slice(1), 200)])
				)
			)
		)
	} satisfies TravellersDeps;
	let state: ShipState | null = { p: [0, 0, 0], v: [0, 0, -1] };
	let clock = 1_000_000;
	let tick: () => void = () => {};
	const stopTicking = vi.fn();
	const shown: ShipMark[][] = [];
	let visible = true;
	let answerList: (list: Flyer[]) => void = () => {};
	if (listed === 'later')
		deps.listFlying.mockImplementation(() => new Promise<Flyer[]>((r) => (answerList = r)));
	const travellers = new Travellers({
		visible: () => visible,
		deps,
		me: () => 'rin',
		sky: { showShips: (s) => shown.push(s), shipState: () => state },
		now: () => clock,
		every: (fn, ms) => {
			expect(ms).toBe(PUBLISH_MS);
			tick = fn;
			return stopTicking;
		}
	});
	return {
		travellers,
		deps,
		shown,
		stopWatching,
		stopTicking,
		move: (f: Flyer) => onFlyer(f),
		gone: (id: string) => onGone(id),
		tick: () => tick(),
		setState: (s: ShipState | null) => (state = s),
		later: (ms: number) => (clock += ms),
		hide: (hidden: boolean) => (visible = !hidden),
		answerList: (list: Flyer[]) => answerList(list)
	};
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('Travellers', () => {
	it('shows who is flying, named and in their colour, but never you', async () => {
		const t = setup([flyer('aina', [5, 0, 0]), flyer('rin')]);
		t.travellers.start();
		await settle();
		expect(t.travellers.flying).toEqual(['aina']);
		expect(t.shown.at(-1)).toEqual([
			{ id: 'aina', name: 'Aina', hue: 200, p: [5, 0, 0], v: [0, 0, 0], at: 1_000_000 }
		]);
	});

	it('moves ships as they report, adds those who start, and drops those who land', async () => {
		const t = setup([flyer('aina')]);
		t.travellers.start();
		await settle();
		t.later(500);
		t.move(flyer('aina', [9, 9, 9], [1, 0, 0]));
		t.move(flyer('bo'));
		await settle();
		expect(t.shown.at(-1)?.find((s) => s.id === 'aina')).toMatchObject({
			p: [9, 9, 9],
			v: [1, 0, 0],
			at: 1_000_500
		});
		expect(t.travellers.flying).toEqual(['aina', 'bo']);
		t.gone('aina');
		expect(t.travellers.flying).toEqual(['bo']);
		expect(t.travellers.isFlying('aina')).toBe(false);
	});

	it('names someone whose profile cannot be read as Someone', async () => {
		const t = setup([flyer('nobody')]);
		t.travellers.start();
		await settle();
		expect(t.shown.at(-1)?.[0].name).toBe('Someone');
	});

	it('tells others where you are while you move, and now and then while you are still', async () => {
		const t = setup();
		t.travellers.start();
		await settle();
		t.tick();
		expect(t.deps.fly).toHaveBeenLastCalledWith('rin', { p: [0, 0, 0], v: [0, 0, -1] });
		t.setState({ p: [0, 0, -2], v: [0, 0, 0] });
		t.later(PUBLISH_MS);
		t.tick(); // the stop is told at once
		expect(t.deps.fly).toHaveBeenCalledTimes(2);
		t.later(PUBLISH_MS);
		t.tick();
		expect(t.deps.fly).toHaveBeenCalledTimes(2);
		t.later(STILL_EVERY_MS);
		t.tick();
		expect(t.deps.fly).toHaveBeenCalledTimes(3);
	});

	it('forgets a ship that has not reported for a long while', async () => {
		const t = setup([flyer('aina')]);
		t.travellers.start();
		await settle();
		t.later(60_000);
		t.tick();
		expect(t.travellers.flying).toEqual([]);
	});

	it('lands you and clears the sky when stopped', async () => {
		const t = setup([flyer('aina')]);
		t.travellers.start();
		await settle();
		t.tick();
		await t.travellers.stop();
		expect(t.stopWatching).toHaveBeenCalled();
		expect(t.stopTicking).toHaveBeenCalled();
		expect(t.deps.land).toHaveBeenCalledWith('rin');
		expect(t.travellers.flying).toEqual([]);
		expect(t.shown.at(-1)).toEqual([]);
	});

	// Fails if a list that answers after stop() puts ships back in the sky.
	it('ignores answers that arrive after it stopped', async () => {
		const t = setup([flyer('aina')]);
		t.travellers.start();
		await t.travellers.stop();
		await settle();
		expect(t.travellers.flying).toEqual([]);
	});

	it('keeps quiet when telling others fails, and tries again next time', async () => {
		const t = setup();
		t.deps.fly.mockRejectedValueOnce(new Error('offline'));
		t.travellers.start();
		await settle();
		t.tick();
		await settle();
		t.later(PUBLISH_MS);
		t.tick();
		expect(t.deps.fly).toHaveBeenCalledTimes(2);
	});

	// Fails if someone heard while names are being read is never named.
	it('names someone who starts flying while others are still being looked up', async () => {
		const t = setup([flyer('aina')]);
		let answer: () => void = () => {};
		const first = new Promise<void>((r) => (answer = r));
		const real = t.deps.getProfiles.getMockImplementation()!;
		t.deps.getProfiles.mockImplementationOnce(async (ids) => {
			const asked = [...ids]; // the real read sends the ids at once
			await first;
			return real(asked);
		});
		t.travellers.start();
		await settle();
		t.move(flyer('bo'));
		answer();
		await settle();
		await settle();
		expect(t.shown.at(-1)?.map((s) => s.name)).toEqual(['Aina', 'Bo']);
	});

	// Fails if a hidden tab, whose frames stop, keeps telling a speed it no longer flies at.
	it('tells others you hold still while the tab is hidden', async () => {
		const t = setup();
		t.travellers.start();
		await settle();
		t.hide(true);
		t.tick();
		expect(t.deps.fly).toHaveBeenLastCalledWith('rin', { p: [0, 0, 0], v: [0, 0, 0] });
	});

	// Fails if the first list, answering late, undoes what was heard live meanwhile.
	it('keeps what was heard live over a list that answers later', async () => {
		const t = setup('later');
		t.travellers.start();
		await settle();
		t.move(flyer('aina', [9, 9, 9]));
		t.move(flyer('bo'));
		t.gone('bo');
		t.answerList([flyer('aina', [1, 1, 1]), flyer('bo'), flyer('cy')]);
		await settle();
		expect(t.travellers.flying).toEqual(['aina', 'cy']);
		expect(t.shown.at(-1)?.find((s) => s.id === 'aina')?.p).toEqual([9, 9, 9]);
	});
});
