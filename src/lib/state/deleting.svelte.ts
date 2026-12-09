// Delete my account (9.5), two steps: what goes and what stays, then your
// handle typed to go on. `run` deletes (Session.deleteAccount) and gives a
// code when it did not finish; a run cut short may have gone, so it says so
// and Delete tries again, which finishes it. `finish` is a delete cut short
// after your profile went (Session.unfinishedDelete): one step, no handle.
// A station you keep that others are in is handed over first (D-045):
// `blocked` lists those not yet handed over, and Continue waits for none.
import type { DataErrorCode } from '#lib/data/errors.ts';
import { messages } from '#lib/i18n/messages.ts';
import { normaliseHandle } from '#lib/profile.ts';

/** What a delete that did not finish says, by its code; any other is "not deleted". */
const DELETE_WORDS: Partial<Record<DataErrorCode, string>> = {
	// it may have gone: Delete again finishes it
	offline: messages.accountMaybeDeleted,
	unknown: messages.accountMaybeDeleted,
	'too-many': messages.tooManyTries,
	// the run ended your session first: sign in again to finish
	'signed-out': messages.deleteSignedOut
};

export class DeleteAccount {
	readonly handle: string;
	readonly finish: boolean;
	step = $state<1 | 2>(1);
	/** The handle typed at step 2. */
	typed = $state('');
	busy = $state(false);
	error = $state<string | null>(null);
	/** The typed handle is yours: Delete may go. */
	get matches(): boolean {
		return this.finish || normaliseHandle(this.typed) === this.handle;
	}

	#run: () => Promise<DataErrorCode | null>;
	#blocked: () => readonly string[] | null;

	/** Continue may go on: no station waits to be handed over, and that is known. */
	get canContinue(): boolean {
		const blocked = this.#blocked();
		return blocked !== null && blocked.length === 0;
	}

	/** `handle` as stored, without the @. */
	constructor(
		handle: string,
		run: () => Promise<DataErrorCode | null>,
		options: {
			finish?: boolean;
			/** Stations you keep that others are in, by id; null while that is being read. */
			blocked?: () => readonly string[] | null;
		} = {}
	) {
		this.handle = handle;
		this.#run = run;
		this.#blocked = options.blocked ?? (() => []);
		this.finish = options.finish ?? false;
		if (this.finish) this.step = 2;
	}

	/** Continue: on to typing your handle. */
	next(): void {
		if (this.canContinue) this.step = 2;
	}

	/** Deletes, from step 2 with your handle typed. True once the account is gone. */
	async confirm(): Promise<boolean> {
		if (this.step !== 2 || !this.matches || this.busy) return false;
		this.busy = true;
		this.error = null;
		const code = await this.#run();
		this.busy = false;
		if (!code) return true;
		if (code === 'hand-over-first') {
			// nothing went: step 1 lists the stations to hand over
			this.step = 1;
			this.typed = '';
			return false;
		}
		this.error = DELETE_WORDS[code] ?? messages.accountNotDeleted;
		return false;
	}
}
