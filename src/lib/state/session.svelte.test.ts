import { describe, expect, it, vi } from 'vitest';
import type { Me } from '#lib/data/account.ts';
import { DataError } from '#lib/data/errors.ts';
import type { ProfileRow } from '#lib/data/types.ts';
import type { ProfileInput } from '#lib/profile.ts';
import { memoryStorage } from './device.ts';
import { Session, type SessionDeps } from './session.svelte.ts';

const rin: Me = { id: 'u1', name: 'Rin Tan', email: 'rin@example.com' };

const row = (over: Partial<ProfileRow> = {}): ProfileRow =>
	({
		$id: 'u1',
		$sequence: 1,
		$tableId: 'profiles',
		$databaseId: 'main',
		$createdAt: '2026-12-06T00:00:00.000Z',
		$updatedAt: '2026-12-06T00:00:00.000Z',
		$permissions: [],
		handle: 'rin_tan',
		name: 'Rin Tan',
		hue: 220,
		ship: 'default',
		showPath: true,
		...over
	}) as ProfileRow;

/** Stand-in data functions: a guest by default, nothing reaches Appwrite. */
function fakes(over: Partial<SessionDeps> = {}): SessionDeps {
	return {
		currentUser: vi.fn(() => Promise.resolve(null)),
		getProfile: vi.fn(() => Promise.resolve(null)),
		saveProfile: vi.fn((input: ProfileInput) => Promise.resolve(row(input))),
		signOut: vi.fn(() => Promise.resolve()),
		deleteAccount: vi.fn(() => Promise.resolve()),
		sendSignInLink: vi.fn(() => Promise.resolve()),
		startGoogleSignIn: vi.fn(),
		...over
	};
}

describe('Session.check', () => {
	it('is checking until it knows', () => {
		expect(new Session(fakes()).status).toBe('checking');
	});

	it('makes a guest when nobody is signed in, without asking for a profile', async () => {
		const deps = fakes();
		const session = new Session(deps);
		await session.check();
		expect(session.status).toBe('guest');
		expect(session.me).toBeNull();
		expect(deps.getProfile).not.toHaveBeenCalled();
	});

	it('asks who is flying when you are signed in without a profile', async () => {
		const deps = fakes({ currentUser: vi.fn(() => Promise.resolve(rin)) });
		const session = new Session(deps);
		await session.check();
		expect(deps.getProfile).toHaveBeenCalledWith('u1');
		expect(session.status).toBe('naming');
		expect(session.me).toEqual(rin);
		expect(session.profile).toBeNull();
	});

	it('is ready with your profile', async () => {
		const session = new Session(
			fakes({
				currentUser: vi.fn(() => Promise.resolve(rin)),
				getProfile: vi.fn(() => Promise.resolve(row()))
			})
		);
		await session.check();
		expect(session.status).toBe('ready');
		expect(session.profile?.handle).toBe('rin_tan');
	});

	it('falls back to a guest and keeps the reason when the check fails', async () => {
		const session = new Session(
			fakes({ currentUser: vi.fn(() => Promise.reject(new DataError('offline'))) })
		);
		await session.check();
		expect(session.status).toBe('guest');
		expect(session.problem).toBe('offline');
	});
});

describe('Session.saveProfile', () => {
	const signedIn = () => new Session(fakes({ currentUser: vi.fn(() => Promise.resolve(rin)) }));

	it('saves and is ready', async () => {
		const session = signedIn();
		await session.check();
		const result = await session.saveProfile({ name: 'Rin', handle: 'rin', hue: 40 });
		expect(result).toBeNull();
		expect(session.status).toBe('ready');
		expect(session.profile).toMatchObject({ name: 'Rin', handle: 'rin', hue: 40 });
	});

	it('gives back the code when the handle is taken, and stays naming', async () => {
		const session = new Session(
			fakes({
				currentUser: vi.fn(() => Promise.resolve(rin)),
				saveProfile: vi.fn(() => Promise.reject(new DataError('taken')))
			})
		);
		await session.check();
		expect(await session.saveProfile({ name: 'Rin', handle: 'rin', hue: 40 })).toBe('taken');
		expect(session.status).toBe('naming');
		expect(session.profile).toBeNull();
	});

	it('words anything else thrown as unknown', async () => {
		const session = new Session(
			fakes({ saveProfile: vi.fn(() => Promise.reject(new Error('boom'))) })
		);
		expect(await session.saveProfile({ name: 'Rin', handle: 'rin', hue: 40 })).toBe('unknown');
	});
});

describe('Session.deleteAccount', () => {
	async function signedIn(over: Partial<SessionDeps> = {}) {
		const deps = fakes({
			currentUser: vi.fn(() => Promise.resolve(rin)),
			getProfile: vi.fn(() => Promise.resolve(row())),
			...over
		});
		const session = new Session(deps);
		await session.check();
		return { session, deps };
	}

	it('deletes your account, and you fly on as a guest', async () => {
		const { session, deps } = await signedIn();
		expect(await session.deleteAccount()).toBeNull();
		expect(deps.deleteAccount).toHaveBeenCalledOnce();
		expect(session.status).toBe('guest');
		expect(session.me).toBeNull();
		expect(session.profile).toBeNull();
	});

	it('keeps you signed in and gives the code when it did not finish', async () => {
		const { session } = await signedIn({
			deleteAccount: vi.fn(() => Promise.reject(new DataError('unknown')))
		});
		expect(await session.deleteAccount()).toBe('unknown');
		expect(session.status).toBe('ready');
		expect(session.profile?.handle).toBe('rin_tan');
	});

	it('keeps which stations to hand over first when it was refused for them', async () => {
		const { session } = await signedIn({
			deleteAccount: vi.fn(() =>
				Promise.reject(new DataError('hand-over-first', { stationIds: ['roof', 'night'] }))
			)
		});
		expect(await session.deleteAccount()).toBe('hand-over-first');
		expect(session.handOverFirst).toEqual(['roof', 'night']);
		expect(session.status).toBe('ready');
	});
});

describe('a delete cut short', () => {
	const KEY = 'syokspace:deleting:u1';

	it('is remembered on the device before it runs, and forgotten once done', async () => {
		const storage = memoryStorage();
		let marked: string | null = null;
		const deps = fakes({
			currentUser: vi.fn(() => Promise.resolve(rin)),
			getProfile: vi.fn(() => Promise.resolve(row())),
			deleteAccount: vi.fn(() => {
				marked = storage.get(KEY);
				return Promise.resolve();
			})
		});
		const session = new Session(deps, storage);
		await session.check();
		expect(await session.deleteAccount()).toBeNull();
		expect(marked).toBe('on');
		expect(storage.get(KEY) || null).toBeNull();
	});

	it('stays remembered when the run did not finish', async () => {
		const storage = memoryStorage();
		const session = new Session(
			fakes({
				currentUser: vi.fn(() => Promise.resolve(rin)),
				getProfile: vi.fn(() => Promise.resolve(row())),
				deleteAccount: vi.fn(() => Promise.reject(new DataError('unknown')))
			}),
			storage
		);
		await session.check();
		expect(await session.deleteAccount()).toBe('unknown');
		expect(storage.get(KEY)).toBe('on');
	});

	it('is a guest when the delete signed you out, keeping the mark to finish next time', async () => {
		const storage = memoryStorage();
		const session = new Session(
			fakes({
				currentUser: vi.fn(() => Promise.resolve(rin)),
				getProfile: vi.fn(() => Promise.resolve(row())),
				deleteAccount: vi.fn(() => Promise.reject(new DataError('signed-out')))
			}),
			storage
		);
		await session.check();
		expect(await session.deleteAccount()).toBe('signed-out');
		expect(session.status).toBe('guest');
		expect(session.me).toBeNull();
		expect(storage.get(KEY)).toBe('on');
	});

	it('asks to finish deleting, not who is flying, when you come back with no profile', async () => {
		const deps = fakes({ currentUser: vi.fn(() => Promise.resolve(rin)) });
		const session = new Session(deps, memoryStorage({ [KEY]: 'on' }));
		await session.check();
		expect(session.status).toBe('naming');
		expect(session.unfinishedDelete).toBe(true);
		expect(await session.deleteAccount()).toBeNull();
		expect(session.unfinishedDelete).toBe(false);
		expect(session.status).toBe('guest');
	});

	it("asks who is flying as ever when no delete was cut short, or the mark is someone else's", async () => {
		const deps = fakes({ currentUser: vi.fn(() => Promise.resolve(rin)) });
		const session = new Session(deps, memoryStorage({ 'syokspace:deleting:u2': 'on' }));
		await session.check();
		expect(session.status).toBe('naming');
		expect(session.unfinishedDelete).toBe(false);
	});

	it('does not ask to finish while you still have a profile', async () => {
		const deps = fakes({
			currentUser: vi.fn(() => Promise.resolve(rin)),
			getProfile: vi.fn(() => Promise.resolve(row()))
		});
		const session = new Session(deps, memoryStorage({ [KEY]: 'on' }));
		await session.check();
		expect(session.unfinishedDelete).toBe(false);
	});
});

describe('Session.signOut', () => {
	it('is a guest again', async () => {
		const deps = fakes({
			currentUser: vi.fn(() => Promise.resolve(rin)),
			getProfile: vi.fn(() => Promise.resolve(row()))
		});
		const session = new Session(deps);
		await session.check();
		expect(await session.signOut()).toBeNull();
		expect(deps.signOut).toHaveBeenCalledOnce();
		expect(session.status).toBe('guest');
		expect(session.me).toBeNull();
		expect(session.profile).toBeNull();
	});

	it('stays signed in when signing out fails', async () => {
		const session = new Session(
			fakes({
				currentUser: vi.fn(() => Promise.resolve(rin)),
				getProfile: vi.fn(() => Promise.resolve(row())),
				signOut: vi.fn(() => Promise.reject(new DataError('offline')))
			})
		);
		await session.check();
		expect(await session.signOut()).toBe('offline');
		expect(session.status).toBe('ready');
	});
});

describe('Session sign-in', () => {
	it('sends the link back to this site', async () => {
		const deps = fakes();
		const session = new Session(deps);
		expect(await session.sendLink('rin@example.com', 'https://syok.space')).toBeNull();
		expect(deps.sendSignInLink).toHaveBeenCalledWith('rin@example.com', 'https://syok.space');
	});

	it('gives back the code when the link is not sent', async () => {
		const session = new Session(
			fakes({ sendSignInLink: vi.fn(() => Promise.reject(new DataError('too-many'))) })
		);
		expect(await session.sendLink('rin@example.com', 'https://syok.space')).toBe('too-many');
	});

	it('leaves for Google from this site', async () => {
		const deps = fakes();
		expect(await new Session(deps).continueWithGoogle('https://syok.space')).toBeNull();
		expect(deps.startGoogleSignIn).toHaveBeenCalledWith('https://syok.space');
	});

	it('gives back the code when Google does not open', async () => {
		const session = new Session(
			fakes({
				startGoogleSignIn: vi.fn(() => {
					throw new DataError('unknown');
				})
			})
		);
		expect(await session.continueWithGoogle('https://syok.space')).toBe('unknown');
	});
});
