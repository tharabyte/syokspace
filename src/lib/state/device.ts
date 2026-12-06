// What this device remembers between visits (music, sound, mute, detail): localStorage,
// quietly forgetting when the browser refuses (private browsing), so a choice then lasts the visit.

export interface DeviceStorage {
	get(key: string): string | null;
	set(key: string, value: string): void;
}

export const deviceStorage: DeviceStorage = {
	get: (key) => {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	},
	set: (key, value) => {
		try {
			localStorage.setItem(key, value);
		} catch {
			// private browsing may refuse; the choice then lasts this visit
		}
	}
};

/** A storage that remembers only while it lives, for tests. */
export function memoryStorage(initial: Record<string, string> = {}): DeviceStorage & {
	kept: Record<string, string>;
} {
	const kept = { ...initial };
	return {
		kept,
		get: (key) => (Object.hasOwn(kept, key) ? kept[key] : null),
		set: (key, value) => {
			kept[key] = value;
		}
	};
}
