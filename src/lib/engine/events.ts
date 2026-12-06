// A small typed event emitter: the engine reports through it, the UI listens.

export class Emitter<E extends object> {
	private readonly fns = new Map<keyof E, Set<(e: never) => void>>();

	on<K extends keyof E>(event: K, fn: (e: E[K]) => void): () => void {
		let set = this.fns.get(event);
		if (!set) {
			set = new Set();
			this.fns.set(event, set);
		}
		const f = fn as (e: never) => void;
		set.add(f);
		return () => {
			set.delete(f);
		};
	}

	emit<K extends keyof E>(event: K, e: E[K]): void {
		const set = this.fns.get(event);
		if (!set) return;
		for (const fn of set) {
			try {
				(fn as (e: E[K]) => void)(e);
			} catch (err) {
				// one listener failing must not stop the sky or the other listeners
				console.error(err);
			}
		}
	}

	clear(): void {
		this.fns.clear();
	}
}
