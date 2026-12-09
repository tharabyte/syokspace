import { describe, expect, it, vi } from 'vitest';
import type { DataErrorCode } from '#lib/data/errors.ts';
import { DeleteAccount } from './deleting.svelte.ts';

const setup = (answer: DataErrorCode | null = null) => {
	const run = vi.fn(() => Promise.resolve(answer));
	return { flow: new DeleteAccount('rin', run), run };
};

describe('DeleteAccount', () => {
	it('starts at step 1 and goes on to step 2 on Continue', () => {
		const { flow } = setup();
		expect(flow.step).toBe(1);
		flow.next();
		expect(flow.step).toBe(2);
	});

	it('deletes only once your handle is typed, with or without the @', async () => {
		const { flow, run } = setup();
		flow.next();
		flow.typed = '@ri';
		expect(flow.matches).toBe(false);
		expect(await flow.confirm()).toBe(false);
		expect(run).not.toHaveBeenCalled();
		flow.typed = 'rin';
		expect(flow.matches).toBe(true);
		flow.typed = ' @RIN ';
		expect(flow.matches).toBe(true);
		expect(await flow.confirm()).toBe(true);
		expect(run).toHaveBeenCalledOnce();
	});

	it('never deletes from step 1', async () => {
		const { flow, run } = setup();
		flow.typed = '@rin';
		expect(await flow.confirm()).toBe(false);
		expect(run).not.toHaveBeenCalled();
	});

	it('says it may have gone when the run was cut short, and tries again', async () => {
		const { flow, run } = setup('unknown');
		flow.next();
		flow.typed = '@rin';
		expect(await flow.confirm()).toBe(false);
		expect(flow.error).toBe('We could not tell if your account was deleted. Try again.');
		expect(flow.busy).toBe(false);
		run.mockResolvedValueOnce(null);
		expect(await flow.confirm()).toBe(true);
		expect(flow.error).toBeNull();
	});

	it('words a definite refusal, and a second press while it runs does nothing', async () => {
		let finish: (code: DataErrorCode | null) => void = () => {};
		const run = vi.fn(() => new Promise<DataErrorCode | null>((r) => (finish = r)));
		const flow = new DeleteAccount('rin', run);
		flow.next();
		flow.typed = '@rin';
		const first = flow.confirm();
		expect(flow.busy).toBe(true);
		expect(await flow.confirm()).toBe(false);
		finish('not-allowed');
		expect(await first).toBe(false);
		expect(run).toHaveBeenCalledOnce();
		expect(flow.error).toBe('Your account was not deleted. Try again.');
	});

	it('finishes a delete cut short with no handle to type', async () => {
		const run = vi.fn(() => Promise.resolve(null));
		const flow = new DeleteAccount('', run, { finish: true });
		expect(flow.finish).toBe(true);
		expect(flow.step).toBe(2);
		expect(flow.matches).toBe(true);
		expect(await flow.confirm()).toBe(true);
		expect(run).toHaveBeenCalledOnce();
	});

	it('says you were signed out, to sign in again and finish', async () => {
		const { flow } = setup('signed-out');
		flow.next();
		flow.typed = 'rin';
		expect(await flow.confirm()).toBe(false);
		expect(flow.error).toBe('You were signed out. Sign in again to finish.');
	});
});

describe('DeleteAccount with stations to hand over first (9.5)', () => {
	it('waits on Continue while any station of yours others are in is not handed over', () => {
		let blocked: readonly string[] | null = null;
		const flow = new DeleteAccount('rin', vi.fn(), { blocked: () => blocked });
		// still reading who is in them
		expect(flow.canContinue).toBe(false);
		flow.next();
		expect(flow.step).toBe(1);
		blocked = ['roof'];
		expect(flow.canContinue).toBe(false);
		flow.next();
		expect(flow.step).toBe(1);
		blocked = [];
		expect(flow.canContinue).toBe(true);
		flow.next();
		expect(flow.step).toBe(2);
	});

	it('goes back to step 1 when the server says to hand over first', async () => {
		const run = vi.fn(() => Promise.resolve<DataErrorCode | null>('hand-over-first'));
		const flow = new DeleteAccount('rin', run, { blocked: () => [] });
		flow.next();
		flow.typed = 'rin';
		expect(await flow.confirm()).toBe(false);
		expect(flow.step).toBe(1);
		expect(flow.error).toBeNull();
		expect(flow.typed).toBe('');
	});
});
