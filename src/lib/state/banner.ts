// The line under the top bar: a passing message, else the autopilot with
// Stop, else the link you carry (not while writing). Below desktop a panel
// fills the screen under the top bar, so the autopilot line would cover its
// head and fields: it is left out there (the panel and the flight card already
// say where you are going).

export type Banner<C> =
	{ kind: 'text'; text: string } | { kind: 'autopilot'; name: string } | { kind: 'carry'; text: C };

export function banner<C>(input: {
	/** A passing message of the notes, or of the sky. */
	toast: string | null;
	skyToast: string | null;
	/** Where the autopilot is heading, by name. */
	heading: string | null;
	/** The link you carry, in words. */
	carry: C | null;
	writing: boolean;
	desktop: boolean;
	/** A panel is open over the sky. */
	panelOpen: boolean;
}): Banner<C> | null {
	if (input.toast) return { kind: 'text', text: input.toast };
	if (input.skyToast) return { kind: 'text', text: input.skyToast };
	if (input.heading && (input.desktop || !input.panelOpen))
		return { kind: 'autopilot', name: input.heading };
	if (input.carry && !input.writing) return { kind: 'carry', text: input.carry };
	return null;
}
