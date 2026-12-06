// The engine's interface colours, read from the design tokens (src/lib/styles/tokens.css).
// The fallbacks below are used only when a token is missing; they are the only colour literals
// in the engine. Star and lighting colours are physics (color.ts), not tokens.
import { Color } from 'three';

export interface Palette {
	/** the page behind the sky */
	sky: Color;
	/** starlight and the one action */
	gold: Color;
	/** you and stations */
	ice: Color;
	/** text */
	ink: Color;
	/** the dark side of the ship's fill light */
	shade: Color;
	/** links between notes and places: the dotted lines in the sky */
	link: Color;
}

const TOKENS: Record<keyof Palette, [token: string, fallback: string]> = {
	sky: ['--sky-000', '#02030a'],
	gold: ['--gold', '#f3c97a'],
	ice: ['--ice', '#8fe3ff'],
	ink: ['--ink', '#e9ecf5'],
	shade: ['--sky-200', '#0c1020'],
	link: ['--link', '#6fcdee']
};

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Reads the palette through `read` (a token name to its value). */
export function paletteFrom(read: (token: string) => string): Palette {
	const out = {} as Palette;
	for (const key of Object.keys(TOKENS) as (keyof Palette)[]) {
		const [token, fallback] = TOKENS[key];
		const value = read(token).trim();
		out[key] = new Color(HEX.test(value) ? value : fallback);
	}
	return out;
}

/** The palette of the page the engine is drawing in. */
export function readPalette(root: HTMLElement = document.documentElement): Palette {
	const style = getComputedStyle(root);
	return paletteFrom((t) => style.getPropertyValue(t));
}
