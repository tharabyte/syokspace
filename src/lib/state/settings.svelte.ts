// Settings (9.1): what Display remembers on this device, and which Controls
// tab opens. Sound lives in sound.svelte.ts and music.svelte.ts, detail in
// sky.svelte.ts.
import { deviceStorage, type DeviceStorage } from './device.ts';

const LINKS_KEY = 'syokspace:links-on-arrive';
const MINE_KEY = 'syokspace:mine-on-arrive';

/**
 * Links on when you arrive and Mine on when you arrive: remembered now, read
 * by the sky's layers when they come. Links start on, yours off.
 */
export class DisplayPrefs {
	linksOnArrive = $state(true);
	mineOnArrive = $state(false);

	#store: DeviceStorage;

	constructor(options: { storage?: DeviceStorage } = {}) {
		this.#store = options.storage ?? deviceStorage;
		this.linksOnArrive = this.#store.get(LINKS_KEY) !== 'off';
		this.mineOnArrive = this.#store.get(MINE_KEY) === 'on';
	}

	setLinks(on: boolean): void {
		this.linksOnArrive = on;
		this.#store.set(LINKS_KEY, on ? 'on' : 'off');
	}

	setMine(on: boolean): void {
		this.mineOnArrive = on;
		this.#store.set(MINE_KEY, on ? 'on' : 'off');
	}
}

export type ControlsTab = 'keys' | 'touch';

/**
 * The Controls tab for the input in use: the last pointer's type, or 'key'
 * after a key; before any, a coarse pointer (a phone, a tablet) is touch.
 */
export function controlsTabFor(last: string | null, coarse: boolean): ControlsTab {
	if (last === null) return coarse ? 'touch' : 'keys';
	return last === 'touch' ? 'touch' : 'keys';
}
