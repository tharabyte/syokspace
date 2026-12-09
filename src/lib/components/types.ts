// Prop types shared by components and the screens that compose them.

/** Icons Icon.svelte draws: the filled spark and Lucide line icons. */
export type IconName =
	| 'spark'
	| 'ship'
	| 'notes'
	| 'sound'
	| 'muted'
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
	| 'calendar'
	| 'settings'
	| 'keyboard'
	| 'book'
	| 'signIn'
	| 'signOut'
	| 'music'
	| 'skip'
	| 'more'
	| 'handOver';

/** What the ship is doing, as the FlightPad words it. */
export type FlightMode = 'cruising' | 'still' | 'autopilot' | 'following';

/** One part of how a thing is done (KeyList): a key cap, a joining word ("or", "+"), or a gesture. */
export type KeyPart = { key: string } | { word: string } | { gesture: string };
