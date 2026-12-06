// Prop types shared by components and the screens that compose them.

/** Icons Icon.svelte draws: the filled spark and Lucide line icons. */
export type IconName =
	| 'spark'
	| 'ship'
	| 'notes'
	| 'sound'
	| 'user'
	| 'pause'
	| 'pen'
	| 'check'
	| 'search'
	| 'alert'
	| 'close'
	| 'link'
	| 'reply'
	| 'back'
	| 'image'
	| 'place'
	| 'bell'
	| 'station'
	| 'letter'
	| 'letterOpen'
	| 'lock'
	| 'plus'
	| 'next'
	| 'down'
	| 'calendar';

/** What the ship is doing, as the FlightPad words it. */
export type FlightMode = 'cruising' | 'still' | 'autopilot' | 'following';
